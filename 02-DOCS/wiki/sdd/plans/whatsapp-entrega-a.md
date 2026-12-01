---
type: plan
title: Plan — Canal WhatsApp, Entrega A
description: Plan de implementación a nivel de estructura de la Entrega A del canal WhatsApp — firma, identidad, archivos y mensajes interactivos.
tags: [sdd, plan, whatsapp]
timestamp: 2026-12-01T23:00:00Z
topic: sdd
slug: whatsapp-entrega-a
status: draft
---

# Plan — Canal WhatsApp, Entrega A

> Spec: [../specs/whatsapp-entrega-a.md](../specs/whatsapp-entrega-a.md) · Constitution: [../constitution.md](../constitution.md) · Status: draft
> Last updated: 2026-12-01

## 0. Global Constraints

- **Stack (regla 1):** NestJS 12, Prisma 7, PostgreSQL 16, Redis/BullMQ, Socket.IO, Next.js 16, React 19, Tailwind 4, TanStack Query, TypeScript, zod, pnpm, Vitest. No se añade otra base técnica. Dependencias nuevas permitidas: el SDK de Cloudinary (backend) y Playwright (frontend, solo desarrollo).
- **Pruebas (regla 2):** todo comportamiento nuevo trae su prueba (Vitest). Antes de cada PR pasan limpios `pnpm lint`, `pnpm test`, `pnpm build` en `backend/` y `pnpm lint`, `pnpm build` en `frontend/`.
- **Convenciones (regla 3):** validación con zod (`@Body({ schema })`), imports relativos del backend terminan en `.js`, textos de interfaz en español, commits con gitmoji.
- **Módulos (regla 4):** un módulo no toca tablas de otro; usa el servicio que ese módulo exporta. Dependencias sin ciclos.
- **Ramas y autoría (reglas 5 y 6):** rama nueva desde `desarrollo`, PR hacia `desarrollo`; sin pie ni firma de IA en commits o PR. Cambios en auth, cifrado, migraciones y verificación de webhooks son nivel 2: aprobación humana.
- **Aislamiento (regla 7):** toda tabla nueva lleva `accountId`; toda consulta lo filtra; cada endpoint nuevo trae prueba de acceso cruzado negado.
- **Identidad (regla 8):** la llave es `person_id`; el BSUID y los demás identificadores se guardan siempre; ningún identificador se descarta al cambiar.
- **Firma (regla 9):** webhook sin firma válida → rechazo; producción sin `META_APP_SECRET` → el sistema no arranca. Única excepción (A5): `NODE_ENV` distinto de `production`, sin secreto y con `ALLOW_UNSIGNED_WEBHOOKS=true` explícito; un secreto de solo espacios cuenta como vacío; en producción activar `ALLOW_UNSIGNED_WEBHOOKS` impide arrancar.
- **Secretos (regla 10):** credenciales de Cloudinary y tokens solo por entorno (`.env`, fuera de git); nunca en registros ni respuestas de error.
- **Idempotencia (regla 11):** un webhook se procesa una sola vez; reenvíos no duplican mensajes, archivos ni cambios de identidad.
- **Solo API oficial (regla 12):** WhatsApp Cloud API; nunca Baileys ni WhatsApp Web.
- **Límites de Meta:** imagen 5 MB; audio y video 16 MB; documento 100 MB; máximo 3 botones (título ≤ 20 caracteres); lista ≤ 10 opciones; interactivos y archivos solo con ventana de 24 h abierta.
- **Tipos de archivo permitidos:** imagen JPEG y PNG; audio AAC, MP4, MPEG, AMR, OGG; video MP4 y 3GP; documento PDF, Word, Excel, PowerPoint, texto plano.
- **Reintento de descarga (A12):** hasta 3 reintentos durante 4 minutos; luego aviso definitivo.
- **Privacidad de archivos:** privados; solo miembros autorizados con sesión; si el plan de Cloudinary no lo permite, se detiene (entrada `blocking` Q3).

## 1. Context & constraints

- Criterios que dan forma al diseño: spec A1–A5 y A30 (firma), A6–A9 (identidad), A10–A14 y A31 (archivos entrantes), A15–A18 (archivos salientes), A19–A23 (otros tipos), A24–A28 (interactivos), A29 (no regresión), A32 (aislamiento).
- Lo que ya existe y se reutiliza: cola `inbound-messages` con `jobId` = id externo; `ingestInbound` ya deduplica por `(accountId, externalId)`; `IdentityService` (unión exacta y sugerencias); `conversation.window.isOpen`; `addSystemNote`; sala de tiempo real por cuenta; `agentTurnSchema` del agente.
- Fuera de alcance (de la spec): Embedded Signup, multi-número, plantillas, salud del número, transcripción, galería, productos/catálogo/flujos, borrado por solicitud, reacciones enviadas.
- Restricción técnica de interfaz: el token de acceso vive solo en memoria, así que una etiqueta de imagen no puede pedir un archivo protegido por sí sola.

## 2. Architecture

```text
Meta ──webhook firmado──► [WebhooksController]
                              │ 1 verifica firma (falla cerrado)
                              ▼
                       [WhatsAppCloudAdapter.parse]  → mensajes normalizados
                              │ (texto · media · ubicación · reacción · interactivo
                              │  · cambio de identidad · no soportado)
                              ▼
                     cola inbound-messages ──► [InboundProcessor]
                                                  │          │            │
                                   identity.apply │  inbox.ingest   inbox.applyReaction
                                  IdentityChange  │      │
                                                  │      └─(si hay archivo)─► cola media-fetch
                                                  ▼                                │
                                          [IdentityService]            [MediaFetchProcessor]
                                                                       Meta Graph ─► bytes
                                                                                │
                                                                                ▼
                                                                       [FileStorage (puerto)]
                                                                       ├ CloudinaryStorage (privado)
                                                                       └ MemoryStorage (pruebas/dev sin credenciales)

Asesor / IA ─► [InboxController] ─► [InboxService.sendFromUser | sendAsAi]
                     │                         │ valida ventana + reglas (puras)
        POST /attachments (subir)              ▼
                     │                  [ChannelsService.send] ─► [WhatsAppCloudAdapter.send]
                     ▼                                             (media por id, interactivo)
              [FileStorage]
GET /attachments/:id/link ─► [AttachmentsService] ─(permiso y cuenta)─► enlace firmado de vida corta
```

- **WebhooksController + firma** (interno) — rechaza antes de procesar; registra el rechazo sin contenido.
- **Parser de WhatsApp** (interno) — traduce cada tipo del aviso de Meta a un mensaje normalizado o a un evento de identidad; no toca la base.
- **InboundProcessor** (interno) — orquesta: identidad → mensaje → reacción o archivo.
- **FileStorage** (puerto, módulo nuevo `storage`) — guardar, dar enlace de acceso temporal y borrar; una implementación por proveedor. *Externo:* Cloudinary.
- **MediaFetchProcessor** (interno) — descarga de Meta, valida tipo y tamaño, sube a `FileStorage`, actualiza el mensaje.
- **AttachmentsService** (interno, dentro de `inbox`) — subida del asesor, permisos y enlaces de lectura.
- **Reglas interactivas** (funciones puras) — valida botones y listas; las usan asesor y agente.
- **Interfaz** — renderiza por tipo, adjunta, compone interactivos.

**Decisión arquitectónica principal:** el archivo se descarga y se guarda **en segundo plano** (cola propia), no dentro del procesamiento del mensaje. El mensaje aparece de inmediato con «archivo cargando» y se completa por tiempo real. Motivo: Meta caduca el enlace en minutos y la descarga puede fallar o tardar; mezclarla con el guardado del mensaje bloquearía la bandeja (A12, A31, regla 14). Alternativa descartada: descargar dentro del mismo trabajo; es más simple pero un fallo de Cloudinary perdería el mensaje del cliente.

**Segunda decisión:** los archivos salientes se suben a Meta **por contenido** y no por enlace público, para no exponer ninguna URL pública del cliente y cumplir la privacidad.

## 3. Interfaces & contracts

```text
verifySignature(rawBody: bytes, header: string|undefined, secret: string|undefined, env) -> Ok | Rejected(reason)
  - production && !secret -> el arranque falla (no se llega a verificar)
  - !production && !secret -> Ok con aviso
  - comparación en tiempo constante; sin cabecera o formato malo -> Rejected
  - Rejected: HTTP 401, nada encolado, registro de seguridad sin contenido

parseWebhook(body) -> { messages: InboundMessage[], statuses: Status[], identityChanges: IdentityChange[], reactions: Reaction[] }
  InboundMessage adds:
    attachment?: { providerMediaId, mimeType, fileName?, caption?, declaredSize? }
    payload?: Location{lat,lng,name?,address?} | InteractiveReply{kind,id,title}
    type: TEXT|IMAGE|AUDIO|VIDEO|DOCUMENT|LOCATION|INTERACTIVE|UNSUPPORTED
  IdentityChange: { kind: number|userId, externalEventId, oldValue, newValue, scope? }
  Reaction: { targetExternalId, emoji|null, actorIdentifiers }

IdentityService.applyChange(accountId, change) -> Applied | Suggested | NoOp
  - idempotente por externalEventId
  - number: añade el teléfono nuevo; el viejo queda retirado (sigue reconociendo a la persona, no se usa para enviar)
  - userId: añade el BSUID nuevo; el viejo queda retirado
  - el identificador nuevo ya pertenece a otra persona -> Suggested (crea sugerencia; no une)
  - si aplica deja una nota del sistema en la conversación

FileStorage.store(accountId, bytes, mimeType, fileName) -> StoredRef | StorageUnavailable | TooLarge
FileStorage.accessLink(ref, ttlSeconds) -> { url, expiresAt }      (privado, vida corta)
FileStorage.remove(ref) -> void                                    (debe existir, aunque no se use aún)

MediaFetch.run(messageId) -> Ready | Unavailable
  - reintento: 3 veces en 4 minutos; después Unavailable definitivo
  - valida tipo permitido y tamaño por categoría antes de guardar
  - idempotente por messageId

AttachmentsService.upload(conversationId, file) -> AttachmentId | Rejected(tipo|tamaño|rol|ventana)
AttachmentsService.link(attachmentId) -> { url, expiresAt } | Denied      (cuenta + alcance del asesor)

InteractiveRules.validate(msg) -> Ok | Invalid(motivo)     (≤3 botones, título ≤20; ≤10 filas; ids únicos; texto no vacío)
InboxService.send(...) acepta además: MEDIA(attachmentId, caption?) | INTERACTIVE(kind, body, options)
  - requiere ventana abierta y rol permitido (propietario, admin, gerente, asesor)
AgentTurn adds: interactive?: { kind, body, options } | null
  - inválido -> se envía como texto con las opciones escritas (A27)
```

## 4. Data model & flow

**Cambios de datos (una sola migración, nivel 2):**
- **Archivo adjunto** (tabla nueva): cuenta, mensaje, categoría, tipo, nombre, tamaño, referencia de almacenamiento, id de Meta, estado (`PENDING`, `READY`, `UNAVAILABLE`), reintentos. Un archivo por mensaje en esta entrega.
- **Reacción** (tabla nueva): cuenta, mensaje, quién reacciona, emoji; única por mensaje y quien reacciona.
- **Mensaje:** tipos nuevos `LOCATION`, `INTERACTIVE`, `UNSUPPORTED`; un campo de datos estructurados (ubicación, opciones de botones o lista, opción elegida).
- **Identificador de persona:** marca de «retirado» con fecha; todo lo que hoy elige un identificador para enviar ignora los retirados.
- Todas las filas nuevas con `accountId` e índices por cuenta.

**Flujos:**
1. *Mensaje con archivo:* webhook → parse → cola → persona resuelta → mensaje guardado (`PENDING`, tiempo real «cargando») → trabajo de descarga → bytes a almacenamiento → adjunto `READY` → aviso de mensaje actualizado.
2. *Cambio de número/usuario:* webhook → cola con id de evento → `applyChange` → identificador nuevo añadido y viejo retirado → nota en conversación → evento de identidad.
3. *Reacción:* webhook → cola → buscar mensaje por id externo → crear o quitar reacción → aviso de mensaje actualizado; no cambia no leídos ni SLA.
4. *Archivo saliente:* asesor sube archivo → validación → almacenamiento → `attachmentId` → envía mensaje referenciándolo → adaptador sube a Meta por contenido y envía → estados.
5. *Interactivo saliente:* validación pura → adaptador envía → el toque del cliente vuelve como mensaje `INTERACTIVE` entrante con el texto elegido.
6. *Lectura de archivo:* la interfaz pide el enlace → comprueba cuenta y alcance → enlace firmado de vida corta → la interfaz lo usa en la vista previa o descarga.

## 5. Testing strategy

| Criterio | Nivel | Qué afirma | Qué simula |
| --- | --- | --- | --- |
| A1–A3, A30 | integración (HTTP) | firma buena pasa; mala/ausente da 401; nada encolado; registro sin contenido. Pruebas que **fallan con mala y pasan con buena** | cola en memoria |
| A4, A5 | unitaria (entorno) | producción sin secreto no arranca; desarrollo sin secreto acepta con aviso | `process.env` |
| A6–A9 | integración (base) | número y usuario nuevos se unen a la misma persona, el viejo retirado; ya existente → sugerencia; reenvío igual | nada |
| A10, A11 | integración | mensaje con archivo queda `PENDING` y pasa a `READY`; el pie se conserva | descarga de Meta y `MemoryStorage` |
| A12 | integración | falla de descarga → aviso, 3 reintentos, definitivo a los 4 min | reloj controlado |
| A13, A14, A32 | e2e (base real) | otra cuenta y asesor sin acceso reciben denegado en cada endpoint nuevo | `MemoryStorage` |
| A15–A18 | integración | envía con ventana abierta; rechaza tipo/tamaño; ventana cerrada; observador denegado | Meta Graph |
| A19–A23 | unitaria (parser) + integración | cada tipo de aviso produce lo esperado; reacción vacía quita; tipo no soportado no rompe | avisos de ejemplo |
| A24–A28 | unitaria (reglas) + integración | límites 3/20/10; ventana cerrada; el agente cae a texto si es inválido | proveedor `mock` de IA |
| A29 | existentes | las pruebas actuales siguen en verde | — |
| A31 | integración | reenvío del mismo aviso no duplica mensaje ni archivo | cola |
| Burbujas (captura) | manual vía simulador | capturas de cada tipo, confirmadas por la persona responsable | — |

Los avisos de ejemplo de Meta se guardan como *fixtures* tomados de la documentación vigente de Meta.

## 6. Sequencing & dependencies

1. **T1 Firma** (sin dependencias; cambio de seguridad que sale primero y por separado).
2. **T2 Migración y modelos** (nivel 2; desbloquea todo lo demás).
3. **T3 Cambios de identidad** (usa T2).
4. **T4 Puerto de almacenamiento + Cloudinary + Memory** (independiente; bloqueado por Q3 solo para la prueba real).
5. **T5 Parser ampliado** (tipos de aviso; usa T2).
6. **T6 Archivos entrantes** (T4 + T5).
7. **T7 Otros entrantes: ubicación, reacción, interactivo, no soportado** (T5).
8. **T8 Archivos salientes** (T4 + T6).
9. **T9 Interactivos salientes + agente de IA** (T5).
10. **T10 Interfaz** (T6–T9).
11. **T11 Verificación y capturas.**

Paralelizable tras T2: T3, T4, T5 son independientes entre sí.

## 7. Risks & open decisions

1. **Formato de los avisos de cambio de número y usuario (alto).** No está verificado contra la documentación vigente de Meta. *Disparador:* la forma real difiere de la supuesta. *Mitigación:* tarea previa de verificación con fuentes oficiales y *fixtures* de la documentación antes de escribir el parser (skill `source-grounded-development`).
2. **Plan de Cloudinary sin entrega privada o con límites bajos (alto, `blocking` Q3).** *Mitigación:* confirmar con la persona responsable antes de T4 real; `MemoryStorage` permite avanzar con pruebas.
3. **El enlace de Meta caduca antes de descargar (medio).** *Mitigación:* cola dedicada con reintentos a 30 s, 60 s y 120 s; aviso definitivo claro.
4. **Archivos huérfanos (medio):** subidos por el asesor y nunca enviados. *Mitigación:* estado del adjunto sin mensaje; limpieza diferida (queda como decisión diferida, anotada).
5. **Reacción que llega antes que su mensaje (bajo).** *Mitigación:* reintento corto; si no aparece, se descarta con registro.
6. **El agente propone botones inválidos (medio).** *Mitigación:* validación única y caída a texto (A27).
7. **Subida de hasta 100 MB por la API (medio).** *Mitigación:* límite por categoría en el borde, antes de leer el cuerpo completo.
8. **Retirar identificadores cambia a quién se responde (medio).** *Mitigación:* prueba de envío que ignora retirados y de reconocimiento que los usa.
9. **Migración nivel 2.** *Mitigación:* aditiva y reversible (solo columnas nuevas nulas y tablas nuevas); aprobación humana en la PR.

**Decisiones abiertas:** ninguna que bloquee el plan. Q3 bloquea solo la prueba real con Cloudinary.

## 8. Rollback

Todo el trabajo va tras una PR por entrega; las tablas y columnas son aditivas, así que revertir la PR deja las tablas sin uso sin romper datos previos. La firma se puede revertir sola (T1 va aparte).

## Tasks
<!-- generated by tasks on 2026-12-01; los IDs son estables, no renumerar -->

Comandos: se ejecutan desde `backend/` (o `frontend/` donde se indica). «Riesgo» es la previsión por rutas de `rsc risk`; `implement` lo recalcula con el diff real. Las tareas marcadas con ⚑ cambian seguridad, esquema o permisos, que por constitución (regla 5) exigen aprobación humana aunque la ruta diga 1.

| ID | [P] | Tarea | Done-check | Depende de | Traza | Riesgo |
| --- | --- | --- | --- | --- | --- | --- |
| T001 |  | Escribir pruebas rojas de firma del webhook (válida, errónea, ausente, producción sin secreto, desarrollo sin secreto, registro sin contenido, nada encolado) | `pnpm vitest run src/modules/webhooks` falla porque no existe la verificación obligatoria | — | A1 A2 A3 A4 A5 A30 | 1 ⚑ |
| T002 |  | Implementar verificación de firma que falla cerrado y exigir `META_APP_SECRET` en producción al arrancar | las pruebas de T001 pasan; `pnpm lint` y `pnpm build` limpios; la prueba de firma errónea queda en verde (falla con mala, pasa con buena) | T001 | A1–A5 A30 | 1 ⚑ |
| T003 |  | Verificar con la documentación oficial de Meta el formato real de los avisos (imagen, audio, video, documento, ubicación, reacción, botón, lista, sticker, `user_changed_number`, `user_changed_user_id`) y guardarlos como *fixtures* citando la fuente | existe `backend/test/fixtures/whatsapp/*.json` y una nota en `decisions.md` con cada URL de la fuente y la fecha consultada; cada fixture lleva su origen | — | A6 A7 A10 A19–A23 | 0 |
| T004 |  | Añadir modelos: adjunto, reacción, tipos de mensaje nuevos, datos estructurados del mensaje e identificador retirado (migración aditiva) | `pnpm db:migrate` aplica limpia sobre la base de desarrollo y `pnpm db:generate` compila; `pnpm build` verde; existe prueba de que una cuenta no lee filas de otra en las tablas nuevas | — | A13 A14 A32 (base) | 1 ⚑ |
| T005 |  | Escribir pruebas rojas de cambio de número y de usuario (misma persona, histórico, número ya de otra persona → sugerencia, reenvío igual, nota en conversación, envío ignora retirados) | `pnpm vitest run src/modules/identity` falla por falta de `applyChange` | T003 T004 | A6 A7 A8 A9 | 1 |
| T006 |  | Implementar `IdentityService.applyChange`, retirar identificadores y hacer que el envío ignore los retirados | pruebas de T005 verdes; el reconocimiento por identificador retirado sigue funcionando | T005 | A6 A7 A8 A9 | 1 ⚑ |
| T007 | [P] | Crear el módulo `storage`: puerto `FileStorage` y `MemoryStorage`, con prueba de contrato (guardar, enlace temporal, borrar) | `pnpm vitest run src/modules/storage` verde con `MemoryStorage` | T004 | A10 A13 | 1 |
| T008 |  | Implementar `CloudinaryStorage` con entrega privada y enlaces firmados de vida corta; credenciales solo por entorno | la prueba de contrato de T007 pasa contra un doble de Cloudinary; la prueba real con credenciales queda **bloqueada por Q3** y marcada omitida con motivo | T007 | A10 A13 | 1 |
| T009 | [P] | Ampliar el parser de WhatsApp a todos los tipos y producir mensaje normalizado, reacción o cambio de identidad | `pnpm vitest run src/modules/channels` pasa con los fixtures de T003: cada tipo da lo esperado y un tipo desconocido da `UNSUPPORTED` sin romper | T003 T004 | A19 A20 A21 A22 A23 | 1 |
| T010 |  | Conectar el procesador de entrada: cambios de identidad, reacciones (sin tocar no leídos ni SLA), ubicación, interactivos entrantes y no soportados | pruebas de integración verdes: la reacción no cambia `unreadCount` ni `awaitingSince`; la respuesta a botón llega al agente como texto; la lectura de mensajes devuelve reacciones y datos de ubicación o interactivo | T006 T009 | A19–A23 A29 | 1 |
| T011 |  | Guardar mensajes con archivo como pendientes y crear la cola de descarga: reintentos a 30 s, 60 s y 120 s, validación de tipo y tamaño, subida al almacenamiento, aviso en tiempo real | pruebas verdes: pasa a `READY` y el pie del archivo se conserva; si falla pasa a `UNAVAILABLE` tras 3 reintentos en 4 min con reloj controlado; el reenvío no duplica; la lectura de mensajes devuelve el adjunto con su estado | T007 T009 T010 | A10 A11 A12 A31 | 1 |
| T012 |  | Crear `GET /attachments/:id/link` con permiso por cuenta y alcance del asesor | e2e (`pnpm test:e2e`): otra cuenta → 403/404; asesor sin acceso → denegado; con acceso → enlace con expiración | T011 | A13 A14 A32 | 1 ⚑ |
| T013 |  | Subir archivo del asesor y enviarlo por WhatsApp subiéndolo a Meta por contenido; validar ventana, rol, tipo y tamaño | pruebas verdes: envía con ventana abierta y su estado avanza; rechaza tipo y tamaño; ventana cerrada → `WINDOW_CLOSED`; observador y otra cuenta denegados; si el almacenamiento no responde, el envío falla con mensaje claro y sin filtrar datos internos | T008 T011 T012 | A15 A16 A17 A18 A32 | 1 |
| T014 |  | Escribir reglas puras de interactivos y enviarlos (botones y lista) por asesor | `pnpm vitest run src/modules/inbox` verde: 3 botones sí, 4 no; título de 20 sí, 21 no; 10 filas sí, 11 no; ventana cerrada rechaza | T004 | A24 A25 A26 A28 A32 | 1 |
| T015 |  | Permitir que el agente de IA proponga interactivos y caer a texto si no cumplen | prueba con proveedor `mock`: salida válida → botones; inválida → texto con las opciones escritas | T014 | A27 | 1 |
| T016 |  | Frontend: tipos y burbujas por tipo (imagen, audio, video, documento, ubicación, reacción, botones/lista, no soportado, «archivo cargando» y «no disponible») con enlace temporal | `pnpm lint`, `pnpm build` y `pnpm test:e2e` verdes en `frontend/` con una prueba de Playwright por tipo de burbuja; capturas del simulador de cada burbuja; contraste AA comprobado en las burbujas nuevas y apertura de una conversación con adjuntos medida por debajo de 400 ms con las herramientas del navegador | T010 T011 T012 T020 | A10 A19–A23 | 1 |
| T017 |  | Frontend: adjuntar archivo, validación visible y compositor de botones y listas | `pnpm lint`, `pnpm build` y `pnpm test:e2e` verdes con pruebas de Playwright del adjuntar y del compositor; capturas del flujo; los controles se desactivan con ventana cerrada | T013 T014 T016 T020 | A15 A16 A17 A24 A25 A26 A28 | 1 |
| T018 |  | Extender el simulador de desarrollo para inyectar cada tipo de mensaje (para las capturas) | cada tipo inyectado por el simulador aparece en la bandeja; el simulador sigue sin pasar por firma | T010 | A10 A19–A23 | 0 |
| T020 |  | Montar Playwright en `frontend/` (script `test:e2e`, configuración y primera prueba de humo) y añadirlo a la constitución v1.1.0 | `pnpm test:e2e` en `frontend/` ejecuta la prueba de humo en verde; `pnpm lint` y `pnpm build` siguen limpios | — | regla 2 (constitución) | 1 |
| T019 |  | Cierre: `pnpm lint`, `pnpm test`, `pnpm test:e2e`, `pnpm build` (backend) y `pnpm lint`, `pnpm build` (frontend) en verde; archivo de verificación y capturas | los seis comandos terminan en 0; existe `02-DOCS/wiki/sdd/verifications/whatsapp-entrega-a-<fecha>.md`; las pruebas existentes (A29) siguen en verde | todo | todos los A | — |

**T002 — Interfaces**
- Consumes: cabecera `x-hub-signature-256: sha256=<hex>`, cuerpo crudo de la petición, `META_APP_SECRET`, `NODE_ENV`.
- Produces: HTTP 401 si falla; nada encolado; registro de seguridad sin contenido del mensaje; el arranque falla si `NODE_ENV=production` y no hay secreto.

**T006 — Interfaces**
- Consumes: `IdentityChange { kind: 'number' | 'userId'; externalEventId: string; previousPhone?: string; newPhone?: string; previousBsuid?: string; newBsuid?: string; scope: string; occurredAt?: Date }`. `scope` es obligatorio; `occurredAt` (hora del mensaje de sistema de Meta) descarta avisos viejos reenviados fuera de orden.
- Produces: `Applied | Suggested | NoOp`; añade el identificador nuevo a la misma persona y marca el viejo con fecha de retiro; ante un identificador de otra persona crea `IdentitySuggestion` y no une.

**T011 — Interfaces**
- Consumes: `InboundMessage.attachment { providerMediaId: string; mimeType: string; fileName?: string; caption?: string; declaredSize?: number }`.
- Produces: adjunto en estado `PENDING | READY | UNAVAILABLE`; evento en tiempo real `message.updated` con el adjunto.

**T012 — Interfaces**
- Produces: `GET /attachments/:id/link -> 200 { url: string; expiresAt: string } | 403 | 404`.

**T013 — Interfaces**
- Produces: `POST /conversations/:id/attachments` (multipart, campo `file`) → `201 { attachmentId: string; kind: 'IMAGE'|'AUDIO'|'VIDEO'|'DOCUMENT'; fileName: string; sizeBytes: number }` | `400` (tipo o tamaño) | `403` | `404` | `422 { code: 'WINDOW_CLOSED' }`.
- Produces: `POST /conversations/:id/messages` acepta además `{ type: 'MEDIA', attachmentId: string, caption?: string }`.

**T014 — Interfaces**
- Produces: `POST /conversations/:id/messages` acepta además `{ type: 'INTERACTIVE', kind: 'buttons'|'list', body: string, options: { id: string; title: string }[] }` → mensaje `type: 'INTERACTIVE'` con `payload { kind, body, options, chosenId? }`.
- Produces: `InteractiveRules.validate(msg: { kind: 'buttons' | 'list'; body: string; options: { id: string; title: string }[] }) -> { ok: true } | { ok: false; reason: string }`; botones: 1–3 opciones con título ≤ 20; lista: 1–10 opciones; ids únicos; texto no vacío.

**T016 — Interfaces**
- Consumes: mensaje de la lista de conversación con `type: 'TEXT'|'IMAGE'|'AUDIO'|'VIDEO'|'DOCUMENT'|'LOCATION'|'INTERACTIVE'|'UNSUPPORTED'|'TEMPLATE'|'NOTE'`; `attachment?: { id, kind, mimeType, fileName?, sizeBytes?, status: 'PENDING'|'READY'|'UNAVAILABLE' }`; `reactions: { emoji: string; actor: 'CONTACT' }[]`; `payload?: { lat, lng, name?, address? } | { kind: 'buttons'|'list', body, options, chosenId? }`.
- Consumes: `GET /attachments/:id/link -> { url, expiresAt }` (T012).

## Review Workload Forecast

| Dimensión | Previsión | Por qué |
| --- | --- | --- |
| Líneas cambiadas | 2.200 a 3.000 | 19 tareas con pruebas, migración, procesadores, interfaz y fixtures |
| Archivos / áreas | ~45 en 6 áreas: webhooks, canales, identidad, inbox, módulo nuevo `storage` y frontend (más migración y pruebas) | |
| Riesgo | máximo 1 por rutas; 5 tareas con ⚑ que por constitución exigen aprobación humana | firma, migración, identidad y permisos de archivos |
| Entrega sugerida | `autochain` en 4 PR hacia `desarrollo` | supera con mucho el presupuesto de ~400 líneas |

**Corte propuesto en PR:**
1. **PR 1 — Firma** (T001, T002): seguridad urgente, pequeña y separada.
2. **PR 2 — Datos e identidad** (T003, T004, T005, T006): migración y cambios de número/usuario.
3. **PR 3 — Entrada y archivos** (T007–T012, T018): almacenamiento, parser, procesador y lectura segura.
4. **PR 4 — Salida e interfaz** (T013–T017, T019): envío de archivos e interactivos, agente y pantallas.
