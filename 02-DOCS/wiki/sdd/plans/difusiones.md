---
type: plan
title: Plan — Difusiones por WhatsApp (primera versión)
description: Plan a nivel de estructura para las difusiones — componentes, contratos, datos, pruebas, orden y riesgos.
tags: [sdd, plan, whatsapp, difusiones]
timestamp: 2026-12-04T23:30:00Z
topic: sdd
slug: difusiones
status: draft
---

# Plan — Difusiones por WhatsApp (primera versión)

> Spec: [../specs/difusiones.md](../specs/difusiones.md) · Constitution: [../constitution.md](../constitution.md) · Status: draft (pendiente de aprobación de la persona responsable)
> Last updated: 2026-12-04

## 0. Global Constraints

- **Stack:** NestJS 12, Prisma 7, PostgreSQL 16, Redis/BullMQ, Next.js 16, React 19, Tailwind 4, TanStack Query, zod, pnpm, Vitest (backend), Playwright (frontend). No se cambia.
- **Entradas:** todo cuerpo y consulta se valida con zod (`@Body({ schema })`). Imports relativos del backend terminan en `.js`.
- **Aislamiento:** toda tabla de negocio lleva `accountId` y toda consulta lo filtra. Cada endpoint nuevo trae una prueba e2e de que otra cuenta recibe 404.
- **Módulos:** un módulo no toca las tablas de otro; usa el servicio que ese módulo exporta. Sin ciclos. `broadcasts` va al final de la cadena: puede depender de `identity`, `tags`, `pipeline`, `channels`, `inbox`, `notifications`, `audit`, `users`; ninguno de ellos depende de `broadcasts`.
- **Persona:** la llave es `personId`, nunca el teléfono. Teléfonos normalizados con `normalizePhone(raw, '57')` (E.164 sin «+»).
- **WhatsApp:** solo Cloud API oficial y solo plantillas `APPROVED`.
- **Textos de interfaz:** en español. Contraste AA, áreas táctiles amplias, funciona en móvil. Respuesta percibida < 400 ms.
- **Secretos:** nunca en registros, respuestas ni commits.
- **Git:** rama propia desde `origin/desarrollo`, PR con base `desarrollo`, commits con gitmoji, sin firma ni pie de IA. Migraciones: nivel 2, aprobación humana.
- **Valores exactos de la spec:**
  - Horario legal (hora `America/Bogota`): lunes a viernes 07:00 ≤ t < 19:00; sábado 08:00 ≤ t < 15:00; domingo y festivo cerrado.
  - Descanso entre difusiones: 7 días por defecto, configurable por cuenta. Ventana de respuestas y bajas del informe: 7 días.
  - Tanda de prueba: 50 mensajes. Tandas siguientes: 200. Medición de tanda: todos con resultado final o 15 minutos. Pausa: fallos > 10 %.
  - Cupo: ventana corrida de 24 h; valor por defecto 250 si Meta no lo informa; reserva del 10 % para envíos que no son difusión.
  - 131049: un solo reintento, no antes de 24 h.
  - Archivo: `.xlsx` o `.csv`, ≤ 5 MB, ≤ 5 000 filas, ≤ 10 cargas por cuenta y día.
  - Prueba: ≤ 5 números por prueba, ≤ 20 pruebas por cuenta y día.
  - Palabras de baja (mensaje completo, sin mayúsculas ni tildes): siempre `baja`, `stop`; solo dentro de 7 días tras una difusión: `parar`, `cancelar`, `no mas`.

## 1. Context & constraints

- Criterios que dan forma al diseño: D24–D30, D45, D51, D55 (envío por tandas, horario, cupo, reinicio) piden un envío **reanudable y contable**; D9–D14, D41 piden que bajas y exclusiones se revisen **al enviar cada mensaje**; D3, D4, D40, D48, D50 piden el alcance del asesor en público, carga e informe.
- Constitución en juego: reglas 3, 4, 5, 7, 8, 10, 11, 12, 13, 14, 15.
- Hechos del código (leídos el 2026-12-04, `origin/desarrollo` 7cf673d):
  - El envío a Meta es directo y síncrono; no hay cola de salida ni limitador.
  - `inbox.deliver` solo toca `lastMessageAt` y `lastMessagePreview` de la conversación; no cambia estado, no leídos ni responsable.
  - Una conversación solo nace con un mensaje entrante (`ingestInbound`). No hay forma de crearla para alguien que nunca escribió.
  - El código numérico de error de Meta no se guarda. `updateStatusByExternalId` no publica evento de dominio.
  - `Person.optedOutAt` existe; `optOut` existe; no existe «quitar baja»; nada detecta palabras de baja; `deliver` no mira `optedOutAt`.
  - El asesor ve los contactos con `Person.ownerId` igual a su usuario.
  - No hay notificaciones guardadas dentro de la app; solo avisos push con catálogo de claves.
  - El estado del canal solo cambia a mano. Nada consulta a Meta el cupo ni la calidad.
  - Permiso fino existente: `Membership.canManageTemplates`. El menú solo filtra por rol.
  - Subida de archivos: multipart con tope de 17 MB. No hay librería para leer Excel ni CSV.
- Fuera de alcance que el diseño no debe invadir: secuencias, A/B, costo real, ventas atribuidas, canal de promociones de Meta, API pública, exportar el informe, pantallas de tarifas y festivos.

### Precisiones que este plan fija sobre la spec

Vienen de la segunda ronda de revisión de la spec. No cambian decisiones de la persona responsable; quedan en la cola de decisiones como revisión posterior.

- **P1 — Medida de fallos de una tanda.** Fallos = mensajes con resultado final fallido, sin contar los 131049. Total = mensajes de la tanda menos los 131049. A los 15 minutos, los que no tienen resultado cuentan como no fallidos. Pausa si fallos / total > 0,10.
- **P2 — Cupo.** Una difusión puede enviar un mensaje nuevo solo si se cumplen las dos: (a) destinatarios de difusiones en las últimas 24 h < ⌊cupo × 0,9⌋; (b) destinatarios de plantillas de cualquier origen en las últimas 24 h < cupo. Si el chat ya gastó la reserva, la difusión espera; nunca bloquea al chat.
- **P3 — «Sin confirmar».** Es un estado propio del destinatario. No cuenta como enviado ni como fallido; el informe lo muestra con su propio contador.
- **P4 — Responsable.** Un contacto que ya existía conserva su responsable al entrar por archivo. Solo los nuevos quedan a nombre de quien sube.
- **P5 — Sin fuga por diferencia.** En la carga, una fila de un contacto que el asesor no puede ver se informa igual que una fila con teléfono inválido («no se pudo cargar»). En la prueba, un número de un contacto de baja, bloqueado o no visible se rechaza con el mismo mensaje general.
- **P6 — Archivo.** Además de 5 MB: solo la primera hoja, hasta 10 columnas y 20 MB descomprimido. Se leen valores, nunca fórmulas.
- **P7 — Baja por empresa.** La baja vive en el contacto de la empresa que recibió el mensaje. La misma persona en otra empresa no cambia.
- **P8 — Aviso.** «Notificación dentro de Redzy» se cumple con un aviso push nuevo (clave `difusion`) y con el motivo visible en la lista y en el detalle de la difusión. Redzy no tiene hoy un buzón de notificaciones.
- **P9 — Chat de quien nunca escribió.** El mensaje de difusión necesita un chat donde vivir. Se crea uno «silencioso»: cerrado, sin responsable nuevo y sin no leídos. Si la persona responde dentro de 7 días, ese mismo chat se reabre.

## 2. Architecture

```text
[ pantalla Difusiones ] --HTTP--> [ broadcasts.api ]
                                       |
        +------------------------------+-------------------------------+
        v                              v                               v
[ audience ]                   [ broadcasts.core ]              [ report ]
  filtros, grupos,               borrador, resumen,               contadores,
  carga de archivo               prueba, programar,               lista por destinatario
        |                        pausar, cancelar
        v                              |
[ identity ] [ tags ]                  v
[ pipeline ] [ inbox ]          [ dispatcher ]  <--cada minuto--  [ reloj ]
                                  horario, cupo, tandas,
                                  pausa, reintentos
                                       |
                                       v  cola `broadcasts`
                                 [ sender ] --> [ inbox.sendTemplateForBroadcast ] --> [ channels ] --> Meta (EXTERNO)
                                       ^
                                       |  evento `message.status`
[ webhook Meta ] --> [ inbox.updateStatus ] 
[ mensaje entrante ] --> [ inbox.ingestInbound ] --palabra de baja--> [ identity.optOut ] 
                                |--evento `message.received` (con marca de difusión)--> [ report ]
```

- **broadcasts.api** (interno) — expone las rutas, valida entradas y comprueba el permiso de difusiones.
- **audience** (interno) — convierte filtros, grupos guardados y cargas en una lista de personas, respetando el alcance de quien pregunta.
- **broadcasts.core** (interno) — dueño de la difusión y de sus estados; calcula el resumen y fija el público al empezar.
- **dispatcher** (interno) — decide cada minuto cuántos mensajes pueden salir y de qué difusión; es el único que mide tandas y pausa.
- **sender** (interno) — envía un destinatario: revisa exclusiones de último momento, llama a la bandeja y anota el resultado.
- **report** (interno) — mantiene contadores y la lista por destinatario a partir de eventos.
- **legal-hours**, **quota**, **batch-health**, **opt-out-keywords**, **cost-estimate** (internos, funciones puras) — reglas con números exactos, probadas sin base de datos.
- **inbox, identity, tags, pipeline, channels, notifications, audit, users** (internos, ya existen) — se amplían con operaciones nuevas; siguen siendo dueños de sus tablas.
- **Meta Cloud API** (externo) — envío de plantillas, estados por webhook y cupo del negocio.

**Decisión principal: los destinatarios son filas con estado en la base de datos y un reloj los reclama; la cola solo ejecuta.** Cada destinatario pasa por `PENDING → SENDING → SENT | FAILED | UNCONFIRMED | SKIPPED | CANCELED`. El reloj reclama filas con una actualización condicional (el mismo patrón de los recordatorios) y las pone en la cola. Se elige porque D30, D55, D25, D26 y D51 piden contar, pausar y reanudar con exactitud tras un reinicio, y eso solo es fiable si la verdad está en la base de datos. La alternativa, un trabajo de cola por destinatario con limitador de BullMQ, es más simple de arrancar pero el limitador no entiende horario legal, cupo de 24 h compartido ni tandas medidas, y tras un reinicio no se sabe qué salió. Recomendación: base de datos como verdad, cola como motor.

## 3. Interfaces & contracts

**Permiso**

```text
broadcasts.access() -> { canSend: boolean, canConfigure: boolean }
  - canSend: OWNER y ADMIN siempre; MANAGER y ADVISOR si Membership.canSendBroadcasts; VIEWER nunca
  - canConfigure: solo OWNER y ADMIN
  - toda otra operación de broadcasts falla con 403 si canSend es falso
users.setCanSendBroadcasts(memberId, value) -> Member        (solo OWNER/ADMIN; solo sobre MANAGER/ADVISOR)
```

**Reglas puras**

```text
legalHours.isOpen(instant, holidays) -> boolean
legalHours.nextOpen(instant, holidays) -> instant            (si isOpen, devuelve el mismo instante)
quota.available({limit, broadcastRecipients24h, allTemplateRecipients24h}) -> integer ≥ 0
  = max(0, min(floor(limit*0.9) - broadcastRecipients24h, limit - allTemplateRecipients24h))
batchHealth.verdict({size, failed, rejected131049, unresolved, minutesSinceSent}) -> 'WAIT' | 'OK' | 'PAUSE'
  - WAIT mientras unresolved > 0 y minutesSinceSent < 15
  - PAUSE si failed / (size - rejected131049) > 0.10
optOutKeywords.match(text, {receivedBroadcastWithin7Days}) -> boolean
costEstimate.for(recipients: {countryCode}[], category, rates) -> { total, currency, withoutRate: integer }
```

**Público**

```text
audience.resolve(spec: AudienceSpec, viewer) -> personId[]          (sin repetidos)
  AudienceSpec = { filters?: Filters, savedAudienceId?, importIds?: string[] }
  Filters = { tagIds?, stageIds?, ownerIds?, channelIds?, lastMessage?: {before?, after?} }
  - filtros: Y entre sí; fuentes: O entre sí
  - viewer asesor: solo personas con ownerId = viewer
audience.preview(spec, {templateRef, channelId, settings}, viewer)
  -> { recipients: integer, excluded: { OPTED_OUT, BLOCKED, NO_IDENTIFIER, ATTENDED, RECENT_BROADCAST: integer } }
savedAudiences.create|list|update|remove                            (por cuenta; guardan Filters y nombre)
imports.upload(file, {consent: true}, viewer)
  -> { importId, accepted: integer, rejected: [{row, reason: 'NO_PHONE'|'INVALID'|'DUPLICATE'|'NOT_LOADED'}] }
  | TooLarge | BadType | TooManyRows | DailyLimit | ConsentRequired
  - NOT_LOADED cubre teléfono inválido para Meta y contacto no visible (P5)
```

**Operaciones nuevas en módulos existentes**

```text
identity.findPersonIds(accountId, {tagIds?, ownerIds?, restrictOwnerId?}) -> personId[]
identity.importContacts(accountId, rows: {phone, name?}[], {ownerId, tagId, restrictOwnerId?})
  -> { results: [{row, personId?, created: boolean, reason?}] }
  - nuevos: ownerId = quien sube; existentes: conservan responsable; ambos reciben la etiqueta
identity.sendability(accountId, personIds) -> [{personId, optedOut, blocked, hasIdentifier, countryCode?}]
identity.optOut(accountId, personId, {source: 'KEYWORD'|'MANUAL'})   (audita)
identity.optIn(accountId, personId)                                   (audita quién y cuándo; una persona por llamada)
pipeline.personIdsInStages(accountId, stageIds) -> personId[]
inbox.personIdsByConversation(accountId, {channelIds?, lastMessage?: {before?, after?}}) -> personId[]
inbox.personIdsAttended(accountId, personIds) -> personId[]           (conversación no resuelta con responsable humano)
inbox.countTemplateRecipients(accountId, channelIds, since) -> integer  (personas distintas)
inbox.ensureQuietConversation(accountId, personId, channelId) -> conversationId
  - reutiliza una no resuelta; si no hay, crea una cerrada, sin no leídos y sin publicar eventos
inbox.sendTemplateForBroadcast(accountId, {conversationId, template: {name, language}, variables: string[],
    media?, broadcast: {id, name}, idempotencyKey})
  -> { messageId, externalId } | { failed: true, reason: string, metaCode?: number } | { unconfirmed: true, messageId }
  - idempotente por idempotencyKey: una segunda llamada nunca envía de nuevo
  - marca el mensaje con payload.broadcast = {id, name}
  - no cambia estado, no leídos ni responsable de la conversación
channels.messagingLimit(accountId, channelId) -> { limit: integer, source: 'META'|'DEFAULT' }   (caché de 1 h; DEFAULT = 250)
channels.send(...)  ahora falla con un error que lleva metaCode
templates.syncStatus(accountId, channelId, {name, language}) -> TemplateStatus
```

**Eventos de dominio nuevos**

```text
message.status   { accountId, messageId, status: 'SENT'|'DELIVERED'|'READ'|'FAILED', metaCode?, broadcastId? }
contact.opted_out { accountId, personId, source, conversationId? }
message.received  ya existe; añade broadcastId? cuando el chat tiene un mensaje de difusión de los últimos 7 días
```

**Entrada con palabra de baja** (dentro de `inbox.ingestInbound`, después de guardar el mensaje y antes de publicar eventos)

```text
si optOutKeywords.match(...) -> identity.optOut(source KEYWORD) -> respuesta de confirmación (texto, ventana abierta)
                              -> publica contact.opted_out; NO publica message.received (el agente de IA no responde)
```

**Difusión**

```text
broadcasts.create(draft) -> Broadcast                        draft = {name, channelId, template, variables[], media?, audience}
  variables[i] = { kind: 'FIELD', field: 'firstName'|'name', fallback: string } | { kind: 'TEXT', text: string }
broadcasts.update(id, draft)                                  (solo en DRAFT)
broadcasts.summary(id) -> { recipients, excluded{…}, cost{…}, category, days: integer }
broadcasts.sendTest(id, phones: string[]) -> { sent: integer } | TooMany | DailyLimit | NotAllowed
broadcasts.start(id) | schedule(id, at) | pause(id) | resume(id) | cancel(id)
  - schedule rechaza un instante cerrado y devuelve nextOpen
  - start exige recipients > 0, plantilla enviable y archivo si hace falta
broadcasts.list() | get(id)
report.get(id, viewer) -> { counters, recipients: page }      (recipients filtrados por alcance de viewer; counters completos)
settings.get() | set({restDays, excludeAttended})             (set solo OWNER/ADMIN)
```

Estados de la difusión: `DRAFT → SCHEDULED → SENDING ⇄ PAUSED → FINISHED`, y `CANCELED` desde cualquiera salvo `FINISHED`. Motivos de pausa: `MANUAL`, `FAILURES`, `TEMPLATE`, `CHANNEL`.

## 4. Data model & flow

**Entidades nuevas** (todas con `accountId` salvo las dos de plataforma)

- **Broadcast** — nombre, canal, plantilla (nombre e idioma), variables, archivo, especificación de público, estado, motivo de pausa, programada para, empezó, terminó, creada por, categoría al empezar.
- **BroadcastRecipient** — difusión, persona, conversación, estado, tanda, mensaje, código de Meta, motivo, intentos, reintentar después de, enviado en, entregado en, leído en, respondió en, baja en. Única por (difusión, persona).
- **BroadcastBatch** — difusión, número, tamaño, enviada en, veredicto.
- **SavedAudience** — nombre, filtros, creada por.
- **ContactImport** — archivo, filas aceptadas y rechazadas, etiqueta, subida por, autorización marcada por y cuándo.
- **BroadcastTestSend** — difusión, enviada por, teléfono, cuándo.
- **BroadcastSettings** — por cuenta: días de descanso, excluir atendidos.
- **WhatsappRate** (plataforma, sin cuenta) — país, categoría, precio, moneda, vigente desde.
- **Holiday** (plataforma, sin cuenta) — fecha, país.

**Cambios en entidades existentes** (migraciones aditivas)

- `Membership.canSendBroadcasts` (booleano, falso por defecto).
- `Message.errorCode` (entero, opcional).

**Flujo principal** («enviar una difusión a 600 personas con cupo 250»)

1. La pantalla llama a `broadcasts.start` → `core` resuelve el público con `audience.resolve`, aplica exclusiones y crea 600 filas `PENDING`; la difusión pasa a `SENDING`.
2. Cada minuto, `dispatcher` mira las difusiones en `SENDING`: si `legalHours.isOpen` y el canal está conectado, calcula `quota.available` y el tamaño de la tanda (50 la primera, 200 después), reclama esas filas (`PENDING → SENDING`) y las pone en la cola.
3. `sender` toma cada fila: vuelve a pedir `identity.sendability`; si pidió baja o fue bloqueada, la marca `SKIPPED`. Si no, `inbox.ensureQuietConversation` y `inbox.sendTemplateForBroadcast` con la llave `bc:<recipientId>`.
4. Resultado: `SENT` con su mensaje, `FAILED` con motivo y código, o `UNCONFIRMED` si quedó en duda.
5. Meta informa entregado, leído o fallido → `inbox` publica `message.status` → `report` actualiza la fila y los contadores.
6. `dispatcher` mide la tanda con `batchHealth.verdict`: `WAIT`, `OK` (siguiente tanda) o `PAUSE`.
7. Al agotar el cupo o cerrar el horario, la difusión sigue en `SENDING` sin enviar hasta que vuelva a haber cupo y horario.
8. Sin pendientes ni reintentos por hacer → `FINISHED` y aviso a quien la creó.

- Límites de consistencia: reclamar filas y crear la tanda van en una transacción; el envío a Meta y su anotación no pueden serlo, por eso existe `UNCONFIRMED`. Los contadores del informe son eventualmente consistentes con los estados de Meta.
- Tras un reinicio: las filas en `SENDING` más viejas que 10 minutos se resuelven mirando si existe un mensaje con su llave: con identificador de Meta → `SENT`; sin él → `UNCONFIRMED`. Nunca vuelven a `PENDING`.
- Impacto de migración: nueve tablas nuevas y dos columnas nuevas. Nada se borra ni se rellena. Se revierte quitándolas.

## 5. Testing strategy

| Criterio | Nivel | Qué afirma | Qué finge |
| --- | --- | --- | --- |
| D22, D24, D43 (horario) | unidad | `isOpen` y `nextOpen` en cada borde y con festivos | reloj y lista de festivos |
| D25, D26, D45 (cupo) | unidad + integración | `quota.available`; con reloj controlado salen 225, 225 y 150; el chat sigue enviando | Meta fingido; reloj |
| D27, D51 (tandas) | unidad + integración | `batchHealth.verdict` con 5/6 de 50 y 20/21 de 200, con 131049 mezclados y sin resultado a los 15 min | Meta fingido; reloj |
| D28 (131049) | integración | un reintento, tras 24 h, dentro de horario y cupo | Meta fingido; reloj |
| D29, D46, D53 (pausas) | integración | pausa con motivo y aviso; pendientes intactos | Meta fingido; estado del canal |
| D30, D55, D32 (no duplicar) | integración | reclamo doble no envía dos veces; fila colgada pasa a sin confirmar | Meta fingido |
| D9, D10, D13, D44 (exclusiones) | integración | cada motivo excluye y se cuenta; baja a mitad de envío se salta | base real de pruebas |
| D11, D12, D41, D14 (bajas) | unidad + e2e | palabras exactas; ventana de 7 días; el agente no responde; quitar baja audita | Meta fingido |
| D5, D6, D39, D4, D40 (público) | integración | conteos por filtro, suma sin repetir, alcance del asesor | base real de pruebas |
| D7, D8, D38, D49, D50 (carga) | integración + e2e | filas buenas y malas, topes, autorización, texto y no fórmula, sin fuga | archivos de muestra |
| D15–D18 (plantilla) | integración | variables con reserva, archivo obligatorio y enviado a todos, aviso de baja | Meta fingido |
| D19, D20, D23 (resumen) | integración | números exactos, «sin tarifa», público vacío | tarifas sembradas |
| D21, D56 (prueba) | e2e | sale fuera de horario; topes; rechazo general; registro | Meta fingido |
| D33, D34 (bandeja) | integración | el chat no cambia; la respuesta entra normal y trae la difusión | Meta fingido |
| D35, D47, D48 (informe) | integración + e2e | contadores con el caso de 10; día 8 no cuenta; lista según alcance | Meta fingido; reloj |
| D1, D2, D3, D42, D36 (permiso, aislamiento, auditoría) | e2e | 403 sin permiso; 404 para otra cuenta en cada ruta; quién y cuándo | base real de pruebas |
| D31, D52, D54 (estados) | integración | pausar, reanudar, cancelar; público fijado; estado en la lista y aviso de terminada | Meta fingido |
| D37 (no romper) | suite existente | las pruebas actuales de automatizaciones, recordatorios y chat siguen verdes | — |
| Recorrido de pantalla | Playwright | crear, resumen, prueba, programar, lista, informe, ajustes, permiso en Equipo | API simulada con `page.route` |

- La línea e2e del backend está en las rutas HTTP con la base de demo sembrada, como en `templates-management.e2e-spec.ts`.
- Debe ser real (no fingido): PostgreSQL, para que el reclamo condicional y la unicidad signifiquen algo.
- El Meta fingido se arma con respuestas reales guardadas como muestras; se añaden las de 131049, plantilla pausada y token inválido citando su fuente.
- Solo con doble, no probado en real: D25–D29, D45, D46, D51, D55.

## 6. Sequencing & dependencies

1. Cimientos: esquema, permiso, ajustes, tarifas y festivos — depende de: nada — serie.
2. Reglas puras (horario, cupo, tanda, palabras de baja, costo) — depende de: nada — paralelizable.
3. Bajas completas (detección, confirmación, quitar baja, auditoría) — depende de: 2 — paralelizable con 4.
4. Ampliaciones de bandeja y canales (código de error, evento de estado, chat silencioso, envío para difusión, cupo de Meta) — depende de: 1 — serie.
5. Público (filtros, grupos guardados, carga de archivo) — depende de: 1 — paralelizable con 4.
6. Difusión: borrador, resumen, prueba, programar — depende de: 4 y 5 — serie.
7. Motor de envío (reloj, tandas, cupo, horario, pausas, reintento, reinicio) — depende de: 2, 4 y 6 — serie.
8. Informe y marca en la bandeja — depende de: 7 — serie.
9. Pantallas — depende de: 6 y 8 para datos reales; se puede empezar con API simulada tras 1.
10. Cierre: verificación completa y prueba real con Meta — depende de: todo.

- Candidatos a paralelo (sin archivos compartidos): 2; 3 con 5; 9 tras fijar los contratos.
- Orden duro: 4 antes de 6 y 7, porque el motor necesita el envío idempotente y el evento de estado.

## 7. Risks & open decisions

**Riesgos**

| Riesgo | Disparador | Impacto | Mitigación |
| --- | --- | --- | --- |
| El chat «silencioso» ensucia la bandeja o parte la conversación | La bandeja lista los chats cerrados de forma inesperada, o la respuesta abre un chat nuevo sin la difusión | Miles de chats visibles, o respuestas sin contexto (D33, D34) | T011 empieza con una prueba que fija el comportamiento actual; la reapertura se limita a chats cuyo último saliente es de difusión y tiene menos de 7 días |
| Meta no entrega el cupo del negocio por la API, o con otro nombre de campo | La consulta falla o cambia con la cuenta sin verificar | Se usa 250 siempre: envíos lentos | Leer la documentación oficial en T013 y guardar la muestra; el valor por defecto ya está en la spec |
| Envío en duda tras un corte | Reinicio entre «Meta aceptó» y «anotado» | Un destinatario sin confirmar | Estado `UNCONFIRMED` y llave de idempotencia; nunca reenviar (D55) |
| Tocar `ingestInbound` rompe la bandeja | El corte por palabra de baja se salta eventos que otros esperan | Chats sin reparto o sin aviso | Solo se corta con coincidencia exacta; D37 y las pruebas actuales de bandeja son control obligatorio |
| Librería nueva para leer Excel | Archivo malicioso o enorme | Caída por memoria | Topes de P6 comprobados antes de leer; prueba con archivo que se expande |
| No se puede probar volumen real | Número de prueba con cinco destinatarios | Cupo y tandas sin evidencia real | Declarado «probado con doble»; repetir la prueba real cuando el negocio esté verificado |
| Contadores desfasados | Estados de Meta que llegan tarde o repetidos | Informe con números que no cuadran un rato | Los contadores se derivan de las filas, que solo avanzan de estado |
| El aviso no es un buzón | La persona espera ver avisos dentro de Redzy | Expectativa distinta (P8) | Motivo visible en lista y detalle; queda en la cola de decisiones |

**Decisiones abiertas**

- Librería para leer `.xlsx` y `.csv`: se elige en T016 con la documentación al día; requisito: leer valores sin evaluar fórmulas y permitir tope de tamaño.
- P8 y P9 las confirma la persona responsable al ver las capturas (revisión posterior).
- Pendiente fuera del plan: anotar las decisiones en `02-DOCS/wiki/sdd/decisions.md` cuando se resuelva el choque con `rsc/knowledge`.

## 8. Rollback

Las migraciones solo añaden tablas y columnas; se revierten quitándolas. El menú y las rutas son nuevos: quitar el permiso a todos deja la función invisible. El único cambio en un camino existente es el corte por palabra de baja en la entrada de mensajes y el evento de estado; ambos se revierten por separado sin tocar datos.

## Tasks
<!-- generated by tasks on 2026-12-04; IDs are stable, do not renumber -->

Comandos: los de `backend/` se ejecutan con `pnpm vitest run <ruta>` (unidad e integración) y `pnpm test:e2e` (e2e); los de `frontend/` con `pnpm test:e2e`. Riesgo calculado con `rsc risk` sobre las rutas previstas.

| ID | [P] | Task | Done-check | Depends-on | Trace | Risk |
| --- | --- | --- | --- | --- | --- | --- |
| T001 |  | Añadir el esquema de difusiones y las dos columnas nuevas (migración aditiva) | `pnpm db:migrate` aplica limpia y `pnpm build` pasa; `backend/test/broadcasts-schema.e2e-spec.ts` verde: una cuenta no lee filas de otra en cada tabla nueva | — | D3 | 2 ⚑ |
| T002 |  | Sembrar tarifas de Meta y festivos de Colombia 2026–2027 citando la fuente | `pnpm db:seed` deja filas en ambas tablas; `pnpm vitest run src/modules/broadcasts/cost-estimate.spec.ts` lee una tarifa vigente | T001 | D19 D20 D22 | 2 ⚑ |
| T003 |  | Añadir el permiso `canSendBroadcasts` y `broadcasts.access` | `backend/test/broadcasts-access.e2e-spec.ts` verde: asesor sin permiso 403, con permiso 200, observador 403, otra cuenta 404; solo OWNER/ADMIN lo cambian | T001 | D1 D2 | 1 |
| T004 |  | Añadir ajustes de difusiones por cuenta (días de descanso, excluir atendidos) | e2e verde: OWNER cambia y lee; asesor con permiso recibe 403 al cambiar; queda auditado | T003 | D42 D36 | 1 |
| T005 | [P] | Implementar `legalHours` con pruebas de cada borde | `pnpm vitest run src/modules/broadcasts/legal-hours.spec.ts` verde con 06:59, 07:00, 18:59, 19:00, sábado 07:59, 08:00, 14:59, 15:00, domingo, festivo y viernes→sábado, sábado→lunes, lunes festivo→martes | — | D22 D24 | 1 |
| T006 | [P] | Implementar `quota.available` y `batchHealth.verdict` | `pnpm vitest run src/modules/broadcasts/quota.spec.ts src/modules/broadcasts/batch-health.spec.ts` verde: 250→225; reserva gastada por el chat→espera; 5/50 OK, 6/50 PAUSE, 20/200 OK, 21/200 PAUSE, 20 fallos + 10 de 131049 sobre 200 → PAUSE, 10 sin resultado a los 15 min → OK | — | D25 D26 D27 D45 D51 | 1 |
| T007 | [P] | Implementar `optOutKeywords.match` y `costEstimate.for` | `pnpm vitest run src/modules/inbox/opt-out-keywords.spec.ts src/modules/broadcasts/cost-estimate.spec.ts` verde: «baja», «STOP», «Bája»; «cancelar» con y sin difusión reciente; frase larga no cuenta; país sin tarifa cuenta en `withoutRate` | — | D11 D12 D41 D19 D20 | 1 |
| T008 |  | Auditar `optOut` y añadir `optIn` (quitar baja, una persona por llamada) con su ruta | e2e verde: quitar baja deja registro con quién y cuándo; no existe ruta que acepte varias personas; otra cuenta 404; asesor solo sobre sus contactos | T001 | D14 | 1 |
| T009 |  | Detectar la palabra de baja en la entrada de mensajes, confirmar y no despertar al agente | `pnpm vitest run src/modules/inbox` verde: «baja» marca baja solo en esa cuenta, sale confirmación, no se publica `message.received`; «no me den de baja el pedido» sigue el camino normal; las pruebas existentes de bandeja siguen verdes | T007 T008 | D11 D12 D41 D37 | 1 ⚑ |
| T010 |  | Guardar el código de error de Meta y publicar el evento `message.status` | `pnpm vitest run src/modules/channels src/modules/inbox` verde con las muestras `status-failed.json` y la nueva de 131049: `Message.errorCode` guardado y evento emitido con `metaCode` | T001 | D28 D35 | 1 |
| T011 |  | Añadir `inbox.ensureQuietConversation` y la reapertura al responder | `pnpm vitest run src/modules/inbox` verde: el chat creado no suma no leídos ni cambia responsable ni aparece como abierto; la respuesta dentro de 7 días reabre ese mismo chat y lleva `broadcastId`; a los 8 días abre uno nuevo | T010 | D33 D34 | 1 ⚑ |
| T012 |  | Añadir `inbox.sendTemplateForBroadcast` idempotente, con varias variables, archivo y marca de difusión | `pnpm vitest run src/modules/inbox` verde: dos llamadas con la misma llave envían una vez; fallo devuelve `metaCode`; el mensaje lleva `payload.broadcast`; la conversación no cambia de estado, no leídos ni responsable | T011 | D15 D16 D30 D32 D33 D55 | 1 |
| T013 |  | Añadir `channels.messagingLimit` (con la documentación de Meta verificada y su muestra) e `inbox.countTemplateRecipients` | `pnpm vitest run src/modules/channels src/modules/inbox` verde: lee el cupo de la muestra; si Meta falla devuelve 250 con `source: 'DEFAULT'`; el conteo cuenta personas distintas de las últimas 24 h; nota con la URL de la fuente en `decisions.md` del módulo | T010 | D25 D26 D45 | 1 |
| T014 | [P] | Añadir las consultas de público en `identity`, `pipeline` e `inbox` y `audience.resolve` | `pnpm vitest run src/modules/broadcasts/audience.spec.ts` verde con la base de pruebas: filtros en Y, fuentes en O sin repetir, día límite incluido, asesor solo ve los suyos | T001 | D4 D5 D39 D40 | 1 |
| T015 |  | Añadir grupos guardados (crear, listar, editar, borrar) | e2e verde: el grupo se recalcula al usarlo; otra cuenta 404; asesor que usa un grupo ajeno solo obtiene sus contactos | T014 T003 | D6 D40 D3 | 1 |
| T016 |  | Añadir la carga de archivo con autorización, topes y lectura segura | e2e verde con archivos de muestra: 3 buenas + 1 sin teléfono + 1 repetida; rechazo por >5 000 filas, >5 MB, tipo, carga 11 del día y descomprimido >20 MB; sin casilla no carga; celda «=…» queda como texto; contacto no visible sale `NOT_LOADED` y no cambia; existentes conservan responsable | T014 T003 | D7 D8 D38 D49 D50 | 1 ⚑ |
| T017 |  | Añadir exclusiones y `audience.preview` | `pnpm vitest run src/modules/broadcasts/exclusions.spec.ts` verde: baja, bloqueado, sin identificador, atendido (apagable) y difusión hace 6 días excluidos con su motivo; hace 8 días no | T014 T004 | D9 D10 D44 | 1 |
| T018 |  | Añadir la difusión en borrador: crear, editar, listar, ver, y validar plantilla, variables y archivo | e2e verde: plantilla no aprobada o no enviable no se puede elegir; sin archivo requerido no deja seguir; plantilla de promoción sin instrucción de baja devuelve el aviso; otra cuenta 404; creación auditada | T003 T012 | D16 D17 D18 D36 D3 | 1 |
| T019 |  | Añadir el resumen previo (destinatarios, excluidos, costo, categoría, días) | e2e verde: 100 con 12 excluidos da 88 y los 12 por motivo; país sin tarifa dice «sin tarifa»; público vacío impide enviar | T017 T018 T002 T013 | D19 D20 D23 | 1 |
| T020 |  | Añadir el envío de prueba con topes y registro | e2e verde: sale fuera de horario; 6 números, prueba 21 del día y número de contacto de baja, bloqueado o no visible se rechazan con el mismo mensaje; queda registro; no cuenta en el informe | T018 | D21 D56 | 1 |
| T021 |  | Añadir empezar, programar, pausar, reanudar y cancelar, fijando el público al empezar | `pnpm vitest run src/modules/broadcasts/lifecycle.spec.ts` verde: programar en hora cerrada se rechaza y propone la siguiente; al empezar se crean las filas; quien entra después no la recibe; cancelar marca pendientes como cancelados; cada acción auditada | T019 T005 | D22 D31 D43 D52 D54 D36 | 1 |
| T022 |  | Implementar el reloj y el reclamo de filas por tanda dentro de horario y cupo | `pnpm vitest run src/modules/broadcasts/dispatcher.spec.ts` verde con reloj controlado: cupo 250 y 600 pendientes → 225, 225, 150; dos difusiones no superan el cupo; al cerrar el horario se detiene y sigue a la apertura; reclamo doble no duplica | T021 T006 T013 | D24 D25 D26 D45 D30 D43 | 1 ⚑ |
| T023 |  | Implementar el envío de un destinatario con revisión de último momento | `pnpm vitest run src/modules/broadcasts/sender.spec.ts` verde: baja o bloqueo a mitad de difusión → saltado; variables con reserva; mismo archivo a todos; fallo guarda motivo y código; persona repetida recibe uno | T022 T012 | D13 D15 D16 D32 | 1 |
| T024 |  | Medir tandas y pausar por fallos, plantilla o canal, con aviso push | `pnpm vitest run src/modules/broadcasts/dispatcher.spec.ts` verde: 6/50 pausa y 5/50 sigue; 21/200 pausa; plantilla pausada o canal desconectado pausan sin marcar fallidos; plantilla no aprobada antes de empezar no envía nada; aviso con clave `difusion` al creador; al reanudar la medida empieza de nuevo | T023 | D27 D29 D46 D51 D53 | 1 |
| T025 |  | Implementar el reintento único del 131049 y el cierre a «terminada» | `pnpm vitest run src/modules/broadcasts/dispatcher.spec.ts` verde: no reintenta antes de 24 h, reintenta una vez dentro de horario y cupo; la difusión sigue «enviando» hasta entonces y luego termina con aviso | T024 | D28 D54 | 1 |
| T026 |  | Resolver filas colgadas tras un reinicio | `pnpm vitest run src/modules/broadcasts/recovery.spec.ts` verde: fila en envío con mensaje aceptado → enviada; sin identificador de Meta → sin confirmar y no se reenvía; pendientes siguen | T023 | D30 D55 | 1 |
| T027 |  | Implementar el informe: contadores, lista por alcance y ventana de 7 días | e2e verde: el caso de 10 destinatarios da 10, 9, 8, 5, 2, 3 y 1; mensaje el día 8 no cuenta; asesor ve solo sus contactos en la lista y los totales completos; otra cuenta 404 | T025 T010 T009 | D35 D47 D48 D34 D3 | 1 |
| T028 |  | Frontend: sección Difusiones visible por permiso, lista con estados y permiso en Equipo | `pnpm lint`, `pnpm build` y `pnpm test:e2e` verdes en `frontend/` con `e2e/difusiones-lista.spec.ts`: sin permiso no aparece; el interruptor en Equipo la muestra; los seis estados se ven; contraste AA | T003 | D1 D2 D54 | 1 |
| T029 |  | Frontend: asistente de difusión (público, plantilla, datos, archivo, resumen, prueba, enviar o programar) | `pnpm test:e2e` verde con `e2e/difusiones-crear.spec.ts`: filtros y grupo guardado, carga con casilla y rechazos, texto de reserva, archivo obligatorio, resumen con motivos y costo, prueba, hora cerrada propone la siguiente; capturas del flujo | T028 T021 T020 T016 T015 | D5 D6 D7 D15 D16 D18 D19 D21 D22 D38 | 1 |
| T030 |  | Frontend: detalle, informe, pausar/reanudar/cancelar, ajustes, marca en el chat y quitar baja en la ficha | `pnpm test:e2e` verde con `e2e/difusiones-informe.spec.ts`: contadores y lista, motivo de pausa visible, acciones cambian el estado, ajustes solo para propietario y administrador, mensaje del chat con «Difusión: nombre», quitar baja uno por uno | T029 T027 T008 T004 | D14 D31 D33 D35 D42 D48 | 1 |
| T031 |  | Cierre: controles completos, verificación y prueba real con Meta a los cinco números | `pnpm lint`, `pnpm test`, `pnpm test:e2e`, `pnpm build` en `backend/` y `pnpm lint`, `pnpm build`, `pnpm test:e2e` en `frontend/` terminan en 0; existe `02-DOCS/wiki/sdd/verifications/difusiones-<fecha>.md` con cada D marcado como probado, probado con doble o no probado; D37 verde | todo | todos | — |

**T009 — Interfaces**
- Consumes: `optOutKeywords.match(text, {receivedBroadcastWithin7Days}) -> boolean` (T007); `identity.optOut(accountId, personId, {source: 'KEYWORD'})` (T008).
- Produces: evento `contact.opted_out {accountId, personId, source, conversationId}`; no publica `message.received` para ese mensaje.

**T010 — Interfaces**
- Produces: `Message.errorCode: int?`; evento `message.status {accountId, messageId, status, metaCode?, broadcastId?}`; `channels.send` falla con un error que expone `metaCode: number | undefined`.

**T011 — Interfaces**
- Produces: `inbox.ensureQuietConversation(accountId, personId, channelId) -> conversationId`; `message.received` añade `broadcastId?: string`.

**T012 — Interfaces**
- Consumes: `inbox.ensureQuietConversation` (T011); `templates.prepare` existente.
- Produces: `inbox.sendTemplateForBroadcast(accountId, {conversationId, template: {name, language}, variables: string[], media?, broadcast: {id, name}, idempotencyKey}) -> {messageId, externalId} | {failed: true, reason, metaCode?} | {unconfirmed: true, messageId}`.

**T013 — Interfaces**
- Produces: `channels.messagingLimit(accountId, channelId) -> {limit: number, source: 'META'|'DEFAULT'}`; `inbox.countTemplateRecipients(accountId, channelIds: string[], since: Date) -> number`.

**T014 — Interfaces**
- Produces: `audience.resolve(spec: {filters?, savedAudienceId?, importIds?}, viewer) -> string[]`; `identity.findPersonIds`, `pipeline.personIdsInStages`, `inbox.personIdsByConversation` con las firmas de §3.

**T016 — Interfaces**
- Consumes: `identity.importContacts(accountId, rows, {ownerId, tagId, restrictOwnerId?})`.
- Produces: `imports.upload -> {importId, accepted, rejected: [{row, reason: 'NO_PHONE'|'INVALID'|'DUPLICATE'|'NOT_LOADED'}]}`.

**T017 — Interfaces**
- Consumes: `identity.sendability(accountId, personIds) -> [{personId, optedOut, blocked, hasIdentifier, countryCode?}]`; `inbox.personIdsAttended`; `BroadcastSettings {restDays, excludeAttended}` (T004).
- Produces: `audience.preview -> {recipients, excluded: {OPTED_OUT, BLOCKED, NO_IDENTIFIER, ATTENDED, RECENT_BROADCAST}}`.

**T022 — Interfaces**
- Consumes: `legalHours.isOpen/nextOpen` (T005); `quota.available` (T006); `channels.messagingLimit`, `inbox.countTemplateRecipients` (T013).
- Produces: filas `BroadcastRecipient` en `SENDING` con `batchId`; trabajos en la cola `broadcasts` con `{recipientId}`.

**T023 — Interfaces**
- Consumes: `inbox.sendTemplateForBroadcast` con `idempotencyKey = 'bc:' + recipientId` (T012).
- Produces: estado final de la fila: `SENT | FAILED | UNCONFIRMED | SKIPPED`, con `metaCode` y `reason`.

**T027 — Interfaces**
- Consumes: eventos `message.status` (T010), `message.received` con `broadcastId` (T011), `contact.opted_out` (T009).
- Produces: `report.get(id, viewer) -> {counters: {recipients, sent, delivered, read, failed, unconfirmed, replies, optOuts}, recipients: page}`.

## Review Workload Forecast

| Dimensión | Previsión | Por qué |
| --- | --- | --- |
| Líneas cambiadas | 6 000 a 8 000 | 31 tareas, módulo nuevo completo, pantallas y pruebas |
| Archivos y áreas | unos 90: `broadcasts` (nuevo), `inbox`, `channels`, `identity`, `contacts`, `pipeline`, `users`, `notifications`, esquema, semilla, `frontend/features/broadcasts`, `settings`, `shell`, `e2e` | toca la entrada de mensajes y el envío |
| Riesgo | máximo nivel 2; 2 tareas de nivel 2 (T001, T002); 4 más marcadas ⚑ por tocar caminos sensibles (T009, T011, T016, T022) | las de nivel 2 piden panel de tres y aprobación humana |
| Entrega sugerida | `autochain` en 8 PR, todas con base `desarrollo` | supera el presupuesto de 400 líneas por PR |

Orden de PR propuesto:

1. **Cimientos** — T001 a T004 (migración: aprobación humana).
2. **Reglas** — T005 a T007.
3. **Bajas** — T008, T009. Útil por sí sola: «baja» y «stop» ya funcionan.
4. **Bandeja y canales** — T010 a T013.
5. **Público** — T014 a T017.
6. **Difusión y motor** — T018 a T026.
7. **Informe** — T027.
8. **Pantallas y cierre** — T028 a T031.
