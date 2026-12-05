---
type: plan
title: Plan — Difusiones por WhatsApp (versión 2, envío masivo sencillo)
description: Plan a nivel de estructura para el envío masivo sencillo — qué se recupera de la versión 1, qué se quita, componentes, contratos, datos, pruebas, orden y riesgos.
tags: [sdd, plan, whatsapp, difusiones]
timestamp: 2026-12-05T22:00:00Z
topic: sdd
slug: difusiones
status: approved
---

# Plan — Difusiones por WhatsApp (versión 2, envío masivo sencillo)

> Spec: [../specs/difusiones.md](../specs/difusiones.md) (versión 2, aprobada el 2026-12-05) · Constitution: [../constitution.md](../constitution.md) · Status: approved (aprobado por la persona responsable el 2026-12-05: «Sí, apruebo»)
> Last updated: 2026-12-05 · Reemplaza al plan de la versión 1 (T001–T037), que queda en el historial de git.

## 0. Global Constraints

- **Stack:** NestJS 12, Prisma 7, PostgreSQL 16, Redis/BullMQ, Socket.IO, Next.js 16, React 19, Tailwind 4, TanStack Query, zod, pnpm, Vitest (backend), Playwright (frontend). No se cambia.
- **Entradas:** todo cuerpo y consulta se valida con zod (`@Body({ schema })`). Imports relativos del backend terminan en `.js`.
- **Aislamiento:** toda tabla de negocio lleva `accountId` y toda consulta lo filtra. Cada ruta nueva trae una prueba e2e de que otra cuenta no la alcanza y de que sin permiso de difusiones recibe 403. Es parte del done-check de toda tarea que crea o cambia una ruta, aunque su fila no lo repita.
- **Módulos:** un módulo no toca las tablas de otro; usa el servicio que ese módulo exporta. Sin ciclos. `broadcasts` va al final de la cadena: puede depender de `identity`, `tags`, `pipeline`, `channels`, `inbox`, `audit`, `users`; ninguno de ellos depende de `broadcasts`.
- **Persona:** la llave es `personId`, nunca el teléfono. Teléfonos normalizados con `normalizePhone(raw, '57')`.
- **WhatsApp:** solo Cloud API oficial y solo plantillas `APPROVED` que Redzy sabe enviar.
- **Textos de interfaz:** en español. Contraste AA, áreas táctiles amplias, funciona en móvil. Respuesta percibida < 400 ms.
- **Secretos:** nunca en registros, respuestas ni commits.
- **Git:** rama propia desde `origin/desarrollo`, PR con base `desarrollo`, commits con gitmoji, sin firma ni pie de IA. Migraciones: nivel 2, aprobación humana.
- **Valores exactos de la spec:**
  - Sin horario, sin festivos, sin cupo, sin tandas medidas, sin pausa automática, sin reintentos automáticos.
  - Archivo: `.xlsx` o `.csv`, ≤ 5 MB, ≤ 5 000 filas; la primera fila son los títulos; las celdas se leen como texto.
  - Fuera de la audiencia: sin teléfono ni identificador de WhatsApp, baja (`optedOutAt`), bloqueado (`blockedAt`), repetido.
  - Estados de la difusión: borrador, programada, enviando, terminada, cancelada.
  - Resumen por fila: destinatarios, enviados, entregados, vistos, fallidos, respondieron, cada uno con porcentaje. Sin lista por persona y sin motivos en pantalla.
  - «Respondieron»: quien escribe en los 7 días siguientes a recibirla.
  - Horas: se eligen y se muestran en `America/Bogota`; se guardan en UTC.
  - Casilla de responsabilidad obligatoria en cada envío; se guarda quién y cuándo.
  - El estado de cada destinatario y el motivo de su fallo se guardan aunque no se muestren.

## 1. Context & constraints

- Criterios que dan forma al diseño: M16, M28, M29 (nadie recibe dos veces, también tras un reinicio) piden un envío **reanudable con verdad en la base de datos**; M34, M36, M37 piden contadores **ya sumados** en la difusión, no calculados al abrir la lista; M32, M33 piden un chat que reciba el mensaje sin aparecer en la bandeja; M8, M11 piden guardar los valores de cada fila del archivo; M31 pide que la difusión no use el mismo carril que el chat.
- Constitución en juego: reglas 3, 4, 5, 7, 8, 10, 11, 12, 13, 14, 15.
- Hechos del código (leídos el 2026-12-05, `origin/desarrollo` 31e75ee):
  - Existe el módulo `broadcasts` con: permiso (`access`, `assertCanSend`), ajustes de descanso, lista vacía, y cinco reglas puras (`legal-hours`, `quota`, `batch-health`, `schedule-estimate`, `cost-estimate`). No hay ninguna pantalla.
  - Existen nueve tablas de difusiones y la columna `Membership.canSendBroadcasts`. El servidor ya deja darlo y quitarlo; en el frontend **no** existe el interruptor (Equipo solo maneja `canManageTemplates`).
  - `Message.errorCode` existe como columna, pero nada la escribe: ni el adaptador de WhatsApp ni `updateStatusByExternalId` pasan el código. `Message` es único por `(accountId, conversationId, clientId)`, pero `deliver` no devuelve el mensaje existente: choca con el índice. Esa devolución solo está en `sendFromUser`.
  - `inbox.deliver` crea el mensaje `PENDING` antes de llamar a Meta, envía de forma directa, avisa a todas las pantallas de la cuenta (`message.created`, `message.updated`) y mueve `lastMessageAt`. No cambia estado, no leídos ni responsable. Si la persona está bloqueada deja un mensaje fallido; no mira `optedOutAt`. `templates.prepare` arma la plantilla a partir de valores por hueco (`header.<nombre>`, `body.<nombre>`) y de un archivo opcional subido en ese envío.
  - `inbox.updateStatusByExternalId` actualiza el mensaje y avisa a la pantalla, pero no publica nada más. Los estados de Meta entran por la misma cola que los mensajes entrantes. `EventsService.publish` escribe en el outbox y alimenta los webhooks de los clientes: es caro para miles de estados.
  - Un chat solo nace con un mensaje entrante (`ingestInbound`). Si la persona no tiene un chat sin resolver, se crea uno nuevo (nunca reabre), hereda el responsable anterior y publica `conversation.created`, del que dependen la oportunidad del embudo, las automatizaciones y el aviso push. La bandeja no lista chats resueltos; la ficha del contacto y la API pública sí.
  - El archivo fijo de una plantilla ya se reutiliza en Meta 25 días por canal; el archivo elegido en un envío se sube de nuevo cada vez.
  - `Person` tiene `optedOutAt`, `blockedAt`, `ownerId`, `name`, `firstName`. Las etiquetas viven en `PersonTag`; la etapa, en `Opportunity.stageId`.
  - Los recordatorios ya usan el patrón «reloj cada minuto que reclama filas con actualización condicional».
  - No hay librería para leer Excel ni CSV.
- Fuera de alcance que el diseño no debe invadir: todo «Non-goals» de la spec. En particular, ninguna pantalla lista destinatarios ni motivos.

### Qué se recupera y qué se quita de la versión 1

| Pieza | Decisión | Motivo |
| --- | --- | --- |
| Permiso de difusiones (columna, servicio, ruta `access`) | **Se recupera tal cual**; falta el interruptor en Equipo, que va en T13 | M1, M2 |
| Tablas `Broadcast`, `BroadcastRecipient`, `ContactImport` | **Se recuperan y se ajustan** | son la base del envío y del archivo |
| Módulo, controlador y pruebas de acceso y de esquema | **Se recuperan** | ya prueban aislamiento y permiso |
| `legal-hours`, `quota`, `batch-health`, `schedule-estimate`, `cost-estimate` y sus pruebas | **Se quitan** | la spec ya no tiene horario, cupo, tandas ni costo |
| Ajustes de descanso (servicio, ruta, tabla `BroadcastSettings`) | **Se quitan** | no hay descanso ni exclusión de atendidos |
| Tablas `BroadcastBatch`, `BroadcastTestSend`, `SavedAudience`, `WhatsappRate`, `Holiday` y su semilla | **Se quitan** | nada las usa |
| `opt-out-keywords` (en `inbox`) | **Se quita** | no hay baja por palabra |

Se quita en vez de dejar apagado: código que nadie llama se pudre y confunde a quien llega después. Todo queda en el historial de git y vuelve cuando su función se retome. Las tablas se pueden borrar sin pérdida: solo existen en el servidor de desarrollo, están vacías o con datos de semilla, y `main` nunca las tuvo.

## 2. Architecture

```text
[ pantalla Difusiones ] --HTTP--> [ broadcasts.api ]
        ^                               |
        | aviso en vivo     +-----------+-----------+
        | `broadcast.updated`           |           |
        |                   v           v           v
        |             [ audience ]  [ core ]    [ imports ]
        |              filtros,     borrador,    leer archivo,
        |              resumen      enviar,      crear contactos,
        |                           programar,   guardar filas
        |                           cancelar
        |                               |
        |                               v
        |   [ reloj, cada minuto ] --> [ engine ] --cola `broadcasts`--> [ sender ]
        |    arranca programadas,                                           |
        |    retoma lo colgado                                              v
        |                                              [ inbox.sendTemplateForBroadcast ] --> Meta (EXTERNO)
        |
[ counters ] <--evento `message.status`---- [ inbox.updateStatus ] <-- [ webhook Meta ]
[ counters ] <--evento `message.received`-- [ inbox.ingestInbound ] <-- mensaje entrante
```

- **broadcasts.api** (interno) — rutas, validación y permiso.
- **audience** (interno) — convierte filtros y archivos en personas, aplica el alcance de quien pregunta y cuenta quién queda fuera.
- **imports** (interno) — lee el archivo, crea o encuentra contactos y guarda los valores de cada fila.
- **core** (interno) — dueño de la difusión y de sus estados; fija la audiencia al empezar.
- **engine** (interno) — reloj y cola: arranca las programadas, reparte el trabajo y retoma lo que quedó colgado.
- **sender** (interno) — envía a un destinatario y anota el resultado.
- **counters** (interno) — suma en la difusión lo que Meta va informando y avisa a la pantalla.
- **inbox, identity, tags, pipeline, channels, audit, users** (internos, ya existen) — se amplían con operaciones nuevas; siguen siendo dueños de sus tablas.
- **Meta Cloud API** (externo) — envío de plantillas y estados por webhook.

**Decisión principal: los destinatarios son filas con estado en la base de datos; la cola solo ejecuta, y los contadores viven sumados en la difusión.** Cada destinatario pasa por `PENDING → SENDING → SENT | FAILED | CANCELED`. Se elige porque M28 y M29 piden no duplicar ni perder nada tras un reinicio, y eso solo es fiable si la verdad está en la base de datos. Los contadores se guardan como números en la propia difusión y se suman con cada aviso de Meta, porque M37 pide que la lista abra igual de rápido con difusiones de 5 000 personas: contar filas al abrir no escala. La alternativa (un trabajo de cola por destinatario y contar al leer) es más corta de escribir, pero tras un reinicio no se sabe qué salió y la lista se vuelve lenta. Recomendación: base de datos como verdad, cola como motor, contadores ya sumados.

Una analogía: la difusión es una planilla de despacho. Cada fila es un paquete con su casilla de estado; el mensajero (la cola) solo toma paquetes marcados «por salir»; y arriba de la planilla hay un marcador con los totales, que se actualiza con cada entrega en vez de recontar toda la planilla.

## 3. Interfaces & contracts

**Permiso** (ya existe, sin cambios)

```text
broadcasts.access() -> { canSend: boolean, canConfigure: boolean }
  - toda otra operación de broadcasts falla con 403 si canSend es falso
```

**Audiencia**

```text
audience.resolve(spec: AudienceSpec, viewer) -> personId[]            (sin repetidos)
  AudienceSpec = { filters?: Filters, importId?: string }             (al menos uno; si van los dos, se suman)
  Filters = { tagIds?, stageIds?, ownerIds?, channelIds?, lastMessage?: {before?, after?} }
  - los filtros se cruzan (Y); filtros y archivo se suman (O)
  - viewer asesor: solo personas con ownerId = viewer, sea cual sea la fuente
  - importId de otra cuenta -> NotFound
audience.preview(spec, viewer) -> { recipients: integer, excluded: { NO_IDENTIFIER, OPTED_OUT, BLOCKED: integer } }
```

**Archivo**

```text
imports.read(file) -> { importId, columns: string[], sample: string[][], rows: integer, suggested: { phoneColumn?, nameColumn? } }
  | TooLarge | BadType | TooManyRows
  - comprueba el tipo por contenido, no solo por extensión; corta en 5 MB al recibir
  - lee valores como texto; nunca evalúa fórmulas
imports.confirm(importId, { phoneColumn, nameColumn? }, viewer)
  -> { accepted: integer, rejected: [{ row, reason: 'NO_PHONE'|'DUPLICATE'|'NOT_LOADED' }] }
  - NOT_LOADED cubre teléfono inválido y contacto que el asesor no puede ver (mismo texto para los dos)
  - crea los contactos nuevos y deja en cada fila aceptada su personId y los valores de sus columnas
  - llamarla dos veces sobre el mismo importId no crea contactos de más
```

**Operaciones nuevas en módulos existentes**

```text
identity.findPersonIds(accountId, { tagIds?, ownerIds?, restrictOwnerId? }) -> personId[]
identity.sendability(accountId, personIds) -> [{ personId, optedOut, blocked, hasIdentifier }]
identity.fieldsFor(accountId, personIds) -> [{ personId, name?, firstName? }]
identity.importContacts(accountId, rows: { phone, name? }[], { ownerId, tagId, restrictOwnerId? })
  -> { results: [{ row, personId?, created: boolean }] }
  - nuevos: ownerId = quien sube; existentes: conservan responsable; todos reciben la etiqueta
  - contacto no visible para restrictOwnerId: no cambia y sale sin personId
pipeline.personIdsInStages(accountId, stageIds) -> personId[]
inbox.personIdsByConversation(accountId, { channelIds?, lastMessage?: {before?, after?} }) -> personId[]
inbox.messageStatuses(accountId, messageIds | clientIds) -> [{ messageId, clientId, status, errorCode?, error? }]   (para el recuento, R19)
inbox.ensureQuietConversation(accountId, personId, channelId) -> conversationId
  - reutiliza el chat sin resolver; si no hay, reutiliza el chat más reciente de esa persona y canal, esté como
    esté; si tampoco, crea uno resuelto, sin no leídos, sin responsable y sin publicar eventos
  - dos llamadas a la vez para la misma persona y canal devuelven el mismo conversationId (con bloqueo)
inbox.sendTemplateForBroadcast(accountId, { conversationId, template: { name, language },
    values: Record<slotKey, string>, media?: BroadcastMedia, broadcast: { id, name }, clientId })
  -> { messageId, status: 'SENT' } | { messageId?, status: 'FAILED', reason: string, errorCode?: number }
  - idempotente por (conversationId, clientId): antes de enviar busca el mensaje con esa llave y, si existe, lo
    devuelve sin enviar; si dos llamadas chocan, la segunda devuelve el de la primera
  - si el chat está resuelto (silencioso) no avisa a las pantallas ni mueve la lista de la bandeja
  - marca el mensaje con payload.broadcast = { id, name }, sin perder los botones de la plantilla
  - no cambia estado, no leídos ni responsable del chat
  - BroadcastMedia = { handle }: identificador de un archivo ya subido a Meta; el envío nunca vuelve a subirlo
inbox.uploadBroadcastMedia(accountId, channelId, fileId) -> BroadcastMedia     (una vez por difusión, al empezar)
inbox.ingestInbound  (cambio): si la persona no tiene chat sin resolver y su chat más reciente en ese canal
    tiene como último saliente un mensaje de difusión de menos de 7 días, reabre ese chat en vez de crear otro
  - el chat reabierto se trata en todo como uno nuevo: mismo estado inicial, misma herencia de responsable y
    publica `conversation.created` (oportunidad, automatizaciones, reparto y push funcionan igual)
```

**Eventos**

```text
message.status   (nuevo, interno) { accountId, messageId, recipientId, status: 'SENT'|'DELIVERED'|'READ'|'FAILED', errorCode?, reason?, broadcastId }
  - aviso dentro del servidor: no pasa por el outbox ni llega a los webhooks de los clientes
  - solo se emite para mensajes con marca de difusión; un estado repetido no emite dos veces
  - el código de error de Meta se guarda en `Message.errorCode` (hoy la columna existe y nadie la escribe)
message.received (ya existe) añade broadcastId? cuando el chat reabierto o en curso tiene un mensaje de difusión de los últimos 7 días
broadcast.updated (aviso en vivo a la pantalla, no evento de dominio) { id, status, counters }
  - como mucho uno por segundo por difusión
```

**Difusión**

```text
broadcasts.create(draft) | update(id, draft, { consent? })     (update solo en DRAFT o SCHEDULED; en SCHEDULED exige consent: true, R7)
  draft = { name, channelId, template: { name, language }, variables: Record<slotKey, VarSource>, mediaFileId?, audience: AudienceSpec }
  VarSource = { kind: 'FIELD', field: 'firstName'|'name', fallback: string }
            | { kind: 'COLUMN', column: string, fallback: string }
            | { kind: 'TEXT', text: string }
  - 'COLUMN' solo es válido si audience tiene importId y la columna existe en ese archivo
broadcasts.readiness(id) -> { ready: boolean, missing: ('TEMPLATE'|'VARIABLES'|'MEDIA'|'AUDIENCE')[] }
broadcasts.summary(id) -> { recipients, excluded: { NO_IDENTIFIER, OPTED_OUT, BLOCKED } }
broadcasts.start(id, { consent: true }) | schedule(id, { at, consent: true }) | cancel(id)
  - sin consent -> ConsentRequired; guarda consentById y consentAt
  - start y schedule exigen readiness.ready y recipients > 0
  - schedule rechaza un instante pasado
broadcasts.list() -> [{ id, name, status, cancelReason?, scheduledAt?, startedAt?, finishedAt?, counters }]
broadcasts.get(id) -> lo mismo, más el borrador completo
  counters = { recipients, sent, delivered, read, failed, replied, pending }
```

Estados: `DRAFT → SCHEDULED → SENDING → FINISHED`, y `CANCELED` desde cualquiera salvo `FINISHED`. Motivo de cancelación: `MANUAL`, `TEMPLATE` (dejó de estar aprobada), `CHANNEL` (número desconectado) o `PERMISSION` (quien la creó ya no puede enviar). El reloj arranca una `SCHEDULED` a su hora y fija la audiencia en ese momento.

## 4. Data model & flow

**Entidades** (todas con `accountId`)

- **Broadcast** (se ajusta) — nombre, canal, plantilla, origen de cada hueco, archivo de la cabecera, audiencia, estado, motivo de cancelación, programada para, empezó, terminó, creada por, quién confirmó la responsabilidad y cuándo, y **seis contadores** más los pendientes: destinatarios, enviados, entregados, vistos, fallidos, respondieron.
- **BroadcastRecipient** (se ajusta) — difusión, persona, chat, estado, mensaje, valores de sus huecos ya resueltos, código y motivo del fallo, marca de reclamo, reclamada en, enviado en, entregado en, visto en, respondió en. Única por (difusión, persona).
- **ContactImport** (se ajusta) — nombre del archivo, columnas, columna de teléfono y de nombre, filas aceptadas y rechazadas, etiqueta, subida por. El archivo no se guarda.
- **ContactImportRow** (nueva) — carga, número de fila, persona (cuando se confirma), valores de sus columnas.

**Se borran:** `BroadcastBatch`, `BroadcastTestSend`, `SavedAudience`, `BroadcastSettings`, `WhatsappRate`, `Holiday`; los estados `PAUSED`, `UNCONFIRMED`, `SKIPPED`; el motivo de pausa; las columnas de tanda, intentos y reintento.

**Flujo principal** («enviar ahora a 300 personas por filtros»)

1. La pantalla llama a `broadcasts.start` con la casilla marcada → `core` resuelve la audiencia, quita a quien queda fuera, resuelve los valores de cada hueco por persona y crea 300 filas `PENDING`; guarda `recipients = 300` y pasa a `SENDING`.
2. `engine` pone en la cola un trabajo para esa difusión. El trabajo reclama un grupo de filas (`PENDING → SENDING`, con actualización condicional), envía cada una con `sender` y se vuelve a encolar mientras queden pendientes.
3. `sender`, por cada fila: pide `inbox.ensureQuietConversation`, guarda ese chat en la fila y llama a `inbox.sendTemplateForBroadcast` con la llave `bc:<recipientId>`. Anota `SENT` (y suma `sent`) o `FAILED` con motivo y código (y suma `failed`).
4. Meta informa entregado, visto o fallido → `inbox` publica `message.status` → `counters` pone la fecha en la fila **solo si estaba vacía** y, si la puso, suma el contador. Un «visto» sin «entregado» previo cuenta también como entregado. Un fallo que llega después de «enviado» suma `failed` y no resta `sent`.
5. El cliente responde → `message.received` con `broadcastId` → `counters` marca «respondió» en la fila si estaba vacía y está dentro de los 7 días, y suma `replied`.
6. Sin filas pendientes ni en envío → `FINISHED`.
7. Tras cada cambio, `counters` avisa a la pantalla con `broadcast.updated`, como mucho una vez por segundo por difusión.

- Programada: el reloj de cada minuto toma las `SCHEDULED` cuya hora llegó. Comprueba que la plantilla siga aprobada y el número conectado; si no, la deja `CANCELED` con su motivo. Si sí, hace el paso 1 con la audiencia de ese momento.
- Cancelar: marca `CANCELED` la difusión y todas sus filas `PENDING`. El trabajo en curso lo ve antes de reclamar el grupo siguiente.
- Estados de Meta: se procesan con menos prioridad que los mensajes entrantes, para que miles de «entregado» y «visto» no retrasen el chat.
- Ritmo: el trabajo envía con un número fijo y moderado de envíos a la vez, por debajo del ritmo que Meta admite. Es un cuidado técnico del servidor, no una regla de negocio, y va por una cola propia para no frenar el chat (M31).
- Límites de consistencia: reclamar filas es una transacción. El envío a Meta y su anotación no pueden serlo; por eso la llave `clientId`: tras un reinicio, el reloj toma las filas `SENDING` con más de 10 minutos. Si no existe un mensaje con su llave, vuelve a `PENDING`. Si existe, **no se reenvía** y la fila se cierra así: mensaje aceptado por Meta → `SENT`; mensaje fallido → `FAILED`; mensaje que quedó a medias (creado, sin respuesta de Meta) → `FAILED` con el motivo interno «sin confirmar tras un corte», porque es peor enviar dos veces que dejar uno en duda. Los contadores son eventualmente consistentes con Meta, y se **recuentan** desde las filas al terminar la difusión y una vez por hora durante los 7 días siguientes, para corregir cualquier suma perdida.
- Impacto de migración: borra seis tablas y varias columnas (sin datos de clientes: solo existen en el servidor de desarrollo), añade una tabla y columnas nuevas. Se revierte con la migración inversa; no hay datos que recuperar.

### Reglas precisas (panel de tres lentes, 2026-12-05)

Estas reglas mandan sobre cualquier frase más general de este plan. Vienen de la revisión de corrección, seguridad y pruebas.

**Alcance y aislamiento**
- R1 — Propietario, administrador y gerente con permiso ven y manejan todas las difusiones y cargas de la cuenta. Un **asesor con permiso solo ve y maneja las difusiones que él creó y las cargas que él subió**; las de otros responden como si no existieran.
- R2 — Todo conteo que ve un asesor (audiencia, excluidos por motivo, resumen) se calcula solo sobre los contactos que él puede ver.
- R3 — Cada identificador que llega en un borrador (`channelId`, plantilla, archivo de la cabecera, `tagIds`, `stageIds`, `ownerIds`, `channelIds`, `importId`) se resuelve con la cuenta de quien pide; uno ajeno responde «no existe».
- R4 — El aviso en vivo `broadcast.updated` se emite solo a los usuarios que pueden ver esa difusión (R1), nunca a toda la cuenta.
- R5 — Toda consulta interna (motor, reloj, contadores, recuento) filtra por `accountId`, igual que las rutas.
- R6 — En la auditoría y en los registros van identificadores y cantidades, nunca teléfonos, nombres, valores de columnas ni el texto de error de Meta. El motivo del fallo vive solo en la fila del destinatario.

**Casilla de responsabilidad**
- R7 — `start` y `schedule` exigen `consent` cada uno. Guardar un cambio en una difusión programada exige `consent` otra vez. El reloj no arranca una programada sin `consentById` y `consentAt`.
- R8 — `start` y `schedule` se rechazan si `readiness.missing` no está vacío. Una carga sin confirmar cuenta como audiencia que falta.

**Programadas**
- R9 — Al llegar la hora, la audiencia se resuelve con el alcance y el permiso **actuales** de quien la creó. Si ya no tiene permiso o no pertenece a la cuenta, queda `CANCELED` con motivo `PERMISSION`.
- R10 — El reloj toma una programada con una actualización condicional (`SCHEDULED → SENDING`): una edición o cancelación a la vez gana o pierde entera, nunca a medias. Una cancelada antes de su hora no crea filas.
- R11 — Crear las filas, guardar `recipients` y `pending`, y cambiar el estado van en una sola transacción.

**Envío y cierres**
- R12 — Cada reclamo pone en la fila una marca propia (`claimToken`). Todo cierre de fila es condicional: «si sigue `SENDING` y con mi marca». Un contador solo suma si ese cierre cambió la fila. Así el reloj y un trabajo vivo nunca cierran la misma fila dos veces.
- R13 — Reclamar exige que la difusión siga `SENDING`. El `sender` vuelve a mirar el estado de la difusión antes de cada fila; si ya no es `SENDING`, deja la fila como `CANCELED`.
- R14 — El `sender` vuelve a pedir `identity.sendability` antes de cada fila. Quien pidió baja o fue bloqueado después de empezar no recibe: su fila queda `FAILED` con el motivo interno «baja o bloqueo después de empezar».
- R15 — `FINISHED` solo se alcanza desde `SENDING`; nunca pisa un `CANCELED`.
- R16 — Cada minuto el reloj vuelve a poner en la cola toda difusión `SENDING` con filas pendientes (un trabajo por difusión, sin repetidos). Así una difusión no se queda colgada si se pierde el trabajo.

**Contadores**
- R17 — `message.status` lleva el `recipientId`, sacado de la llave del mensaje (`bc:<recipientId>`). `counters` busca la fila por ahí, no por `messageId`: un «entregado» que llega antes de que la fila guarde su mensaje no se pierde.
- R18 — Definición única, igual al sumar y al recontar: `recipients` = filas creadas; `pending` = filas `PENDING` o `SENDING` (se guarda como número y baja con cada cierre); `sent` = filas con `sentAt`; `delivered` = con `deliveredAt`; `read` = con `readAt`; `failed` = con `failedAt` (rechazo al enviar o fallo informado después); `replied` = con `repliedAt`.
- R18b — `sent` solo suma cuando `sentAt` estaba vacío, venga del cierre del `sender` o de un estado de Meta que llegó primero. Al recontar, `sentAt` se conserva aunque el mensaje haya terminado fallido.
- R19 — El recuento reconstruye las fechas de cada fila desde el estado actual de su mensaje (`inbox.messageStatuses`) y luego recalcula los seis números y `pending`. Se hace al terminar y cada hora durante 7 días.
- R20 — En `inbox`: un estado `FAILED` repetido no vuelve a emitir, y un `FAILED` no pisa un mensaje ya entregado o visto.
- R21 — Si una persona recibió dos difusiones en 7 días, su respuesta cuenta para la más reciente, y el chat que se reabre es el del último mensaje de difusión.
- R22 — La respuesta de un contacto bloqueado no cuenta como «respondió» (hoy un bloqueado no publica `message.received`).

**Archivo**
- R23 — El lector exige: tipo por la firma del archivo; tope de tamaño descomprimido y de entradas del `.xlsx`; XML sin entidades externas ni DTD. Los valores se limpian de caracteres de control antes de guardarse.
- R24 — Las filas de una carga (`ContactImportRow`) se borran a los 30 días, salvo que una difusión en borrador o programada todavía las use. Los valores que ya salieron viven en la fila del destinatario.
- R25 — `read` y `confirm` tienen límite de ritmo por usuario, y cada `confirm` queda auditado con sus cantidades.
- R26 — Un hueco con origen «columna» usa el texto de reserva para quien entra solo por filtro y no tiene fila en el archivo.
- R27 — Nota para la exportación futura: al exportar, los valores que empiezan por `=`, `+`, `-` o `@` se escriben como texto.

**Migración**
- R28 — La migración se niega a correr si alguna tabla de difusiones tiene filas de uso real (`Broadcast`, `BroadcastRecipient`, `BroadcastBatch`, `BroadcastTestSend`, `SavedAudience`, `ContactImport`). Las de datos de siembra (tarifas, festivos, ajustes) se borran sin condición.

## 5. Testing strategy

| Criterio | Nivel | Qué afirma | Qué finge |
| --- | --- | --- | --- |
| M1–M3 (permiso, aislamiento) | e2e | 403 sin permiso; otra cuenta no encuentra nada, en cada ruta | base real de pruebas |
| M4, M12, M16 (audiencia) | integración | filtros en Y, fuentes en O sin repetir, alcance del asesor | base real de pruebas |
| M5, M6, M10, M11 (plantilla y huecos) | e2e | solo aprobadas y enviables; `readiness` nombra lo que falta; `COLUMN` sin archivo se rechaza | Meta fingido |
| M7, M8, M9 (valores) | unidad + integración | cada origen y su texto de reserva dan el valor esperado por persona | — |
| M13, M14, M17 (lector) | unidad | filas buenas y malas, fórmula como texto, topes y tipo por contenido | archivos de muestra |
| M15, M18 (contactos del archivo) | integración + e2e | no duplica, crea con dueño y etiqueta, fila no visible sale `NOT_LOADED` | base real de pruebas |
| M19, M21 (resumen) | e2e | 100 con 5, 3 y 2 fuera da 90 y los tres motivos; vacía no deja enviar | base real de pruebas |
| M20 (casilla) | e2e | sin `consent` se rechaza; con ella queda quién y cuándo | — |
| M22–M27 (enviar, programar, cancelar) | integración | sale a cualquier hora; la programada sale a su hora y no antes; pasada se rechaza; editar y cancelar; plantilla caída cancela con motivo; cancelar en curso detiene pendientes | Meta fingido; reloj |
| M28–M30 (envío) | integración | 300 → 300 mensajes únicos y `FINISHED`; reclamo doble no duplica; reinicio no reenvía; un rechazo no detiene a los demás | Meta fingido; base real |
| M31 (no frenar el chat) | integración | con la cola de difusiones detenida o llena, un envío del chat sale | Meta fingido |
| M32, M33 (bandeja) | integración | el chat no cambia; quien nunca escribió no aparece en ninguna vista; al responder entra con el mensaje de difusión arriba | Meta fingido |
| M34, M35 (contadores) | integración | el caso de 10 da 10, 9, 8, 5, 2 y 3; un estado repetido no suma dos veces; visto sin entregado suma los dos | Meta fingido |
| M36 (en vivo) | Playwright | la fila cambia al llegar `broadcast.updated`, sin recargar | API y socket simulados |
| M37 (rapidez) | integración | `list` con 200 difusiones, una de 5 000 destinatarios, no lee filas de destinatarios (se afirma por número de consultas y por tiempo) | base real de pruebas |
| M38 (no romper) | suite existente | chat, plantillas, automatizaciones y recordatorios siguen verdes | — |
| Recorrido de pantalla | Playwright | lista, los cuatro pasos, casilla, enviar, programar, cancelar | API simulada con `page.route` |

- Debe ser real (no fingido): PostgreSQL, para que el reclamo condicional, la unicidad y los contadores atómicos signifiquen algo.
- El Meta fingido se arma con respuestas reales guardadas como muestras, anonimizadas.
- Solo con doble, no probado en real: cualquier envío de más de cinco destinatarios.
- Prueba real (cierre): cinco números, plantilla de texto con datos y plantilla con imagen, una vez por filtros y otra por archivo.

## 6. Sequencing & dependencies

1. **Base** — limpieza de lo que ya no se usa y datos nuevos — depende de: nada — serie.
2. **Envío a una persona** — evento de estado, chat silencioso con reapertura, envío para difusión — depende de: 1 — serie.
3. **Difusión por filtros (servidor)** — audiencia por filtros, borrador, resumen, enviar, programar, cancelar, motor, contadores — depende de: 2 — serie.
4. **Pantallas** — lista con resumen, asistente de cuatro pasos — depende de: 3 para datos reales; se puede empezar con API simulada tras 1. **Aquí ya se puede hacer un masivo real por filtros.**
5. **Archivo** — lector, contactos, columnas como datos, pantalla de carga — depende de: 3 y 4 — serie.
6. **Cierre** — verificación completa y prueba real con Meta — depende de: todo.

- Candidatos a paralelo (sin archivos compartidos): el lector de archivo (T15) puede hacerse en cualquier momento tras la base.
- Orden duro: 2 antes de 3, porque el motor necesita el envío idempotente y el evento de estado.

## 7. Risks & open decisions

**Riesgos**

| Riesgo | Disparador | Impacto | Mitigación |
| --- | --- | --- | --- |
| El chat «silencioso» ensucia la bandeja o parte la conversación | La bandeja lista chats resueltos de forma inesperada, o la respuesta abre un chat nuevo sin el mensaje | Miles de chats visibles, o respuestas sin contexto (M32, M33) | T04 empieza con una prueba que fija el comportamiento actual; la reapertura se limita a chats cuyo último saliente es de difusión y tiene menos de 7 días |
| Tocar `ingestInbound` rompe la bandeja | La reapertura cambia el camino de un mensaje normal | Chats que no entran o entran dos veces | El cambio solo aplica cuando no hay chat sin resolver; M38 y las pruebas actuales de bandeja son control obligatorio |
| Meta rechaza en masa por su cupo diario | Difusión mayor que el cupo del número (250 si es nuevo) | Cientos de fallidos que no se reenvían solos | Aceptado por la persona responsable (spec, «Points to clarify»). Se ve en «fallidos»; el motivo queda guardado para la exportación futura |
| Subir el archivo de la cabecera a Meta 5 000 veces | El envío reutiliza el camino del chat, que sube el archivo en cada mensaje | Envío lentísimo y rechazos de Meta | T05 sube el archivo una vez por difusión y reutiliza su identificador; tiene prueba propia |
| Envío en duda tras un corte | Reinicio entre «Meta aceptó» y «anotado» | Un destinatario sin estado claro | Llave `clientId`: nunca se reenvía si existe el mensaje |
| Contadores desfasados | Estados de Meta repetidos, fuera de orden o perdidos | Números que no cuadran | Cada contador solo suma cuando pone una fecha que estaba vacía; recuento desde las filas al terminar y cada hora por 7 días (T12) |
| Avalancha de avisos a las pantallas | Cada destinatario emite avisos a toda la cuenta y mueve la lista de la bandeja | Bandeja lenta y desordenada durante el envío | Los chats silenciosos no avisan ni mueven la lista; solo los chats ya abiertos muestran el mensaje (T05) |
| Los estados de Meta atascan la entrada de mensajes | Una difusión de 5 000 trae unos 15 000 estados por la misma cola del chat | Mensajes de clientes que tardan en aparecer | Prioridad menor para los estados (T03), con prueba |
| La respuesta reabre un chat sin oportunidad ni reparto | La reapertura se salta lo que hace un chat nuevo | Clientes que responden y nadie los atiende | El chat reabierto se trata como nuevo y publica `conversation.created` (T04) |
| Librería nueva para leer Excel | Archivo malicioso o enorme | Caída por memoria | Topes comprobados antes de leer; prueba con archivo que se expande |
| Borrar tablas en la migración | El servidor de desarrollo ya las tiene | Datos perdidos | Solo tienen datos de semilla; `main` nunca las tuvo; aprobación humana antes de aplicar |
| No se puede probar volumen real | Número de prueba con cinco destinatarios | Ritmo y reinicio sin evidencia real | Declarado «probado con doble»; repetir cuando el negocio esté verificado |

**Decisiones abiertas**

- Librería para leer `.xlsx` y `.csv`: se elige en T15 con la documentación al día; requisito: leer valores sin evaluar fórmulas y permitir tope de tamaño.
- Cuántos envíos a la vez hace el motor: se fija en T10 leyendo el ritmo que Meta documenta para la Cloud API; se anota la fuente.
- El chat silencioso se confirma con la persona responsable al ver las capturas (revisión posterior).

## 8. Rollback

Las pantallas y rutas son nuevas: quitar el permiso a todos deja la función invisible. Los dos cambios en caminos existentes (el evento de estado y la reapertura en la entrada de mensajes) se revierten por separado sin tocar datos. La migración se revierte con su inversa; las tablas borradas no tenían datos de clientes.

### Ajustes tras la entrega 2 (2026-12-05) — obligan a las tareas siguientes

Salen de las revisiones de T03 a T05. Donde chocan con el texto de arriba, mandan estos.

- **R29 (T04, cambia §3).** `inbox.ensureQuietConversation` reutiliza un chat sin resolver; si no hay, solo un chat resuelto sin mensajes entrantes. Nunca un chat resuelto con historia: para esa persona crea uno silencioso aparte (decisión V9).
- **R30 (T05, cambia §3).** `inbox.sendTemplateForBroadcast` puede devolver `PENDING` además de `SENT` y `FAILED`: es la llamada que pierde la carrera mientras la otra sigue en curso. La llave `bc:<recipientId>` es única por persona y canal, no solo por chat.
- **R31 (T10).** `sender` guarda el `conversationId` en la fila antes de enviar y lo reutiliza en cada reintento. Ante un `PENDING` deja la fila en `SENDING`; no la cierra.
- **R32 (T11).** Al cerrar una fila colgada como `FAILED` («sin confirmar tras un corte»), el reloj pasa también a `FAILED` el mensaje `PENDING` sin identificador de Meta de esa fila, con un cambio condicionado al estado, y sin reenviar. Así el recuento de R19 no lo lee como pendiente.
- **R33 (T12, tarea nueva T12b).** Los chats silenciosos no cuentan en los informes ni salen en la API pública: hoy `analytics` los suma como conversaciones nuevas, «resueltas sin humano» y «directo / orgánico», y `inbox.listPage` los lista por `lastMessageAt`. Hecho cuando: una difusión a 3 personas sin chat previo no cambia ninguna cifra de `analytics` ni la primera página de la API pública; al responder una, cuenta una conversación nueva, una sola vez. Si hace falta una marca propia en `Conversation`, va con su migración y su revisión.
- **R34 (T07, T09).** `Broadcast.media` no guarda el identificador de Meta en el borrador: el archivo se sube al empezar la difusión (Meta lo conserva unos 30 días; cifra tomada del código, sin verificar en la documentación de Meta). `sendTemplateForBroadcast` rechaza un archivo subido desde otro canal.
- **R35 (T10).** Tamaño del grupo de conexiones a la base y tiempos de espera explícitos en las transacciones con candado (`deliver` de difusión e `ingestInbound`), fijados junto con la concurrencia del motor.
- **R36 (T12).** `message.received` lleva `broadcastId` con el chat abierto si hay una difusión recibida en los últimos 7 días, aunque después haya escrito un asesor; al reabrir se exige además que sea el último saliente. La ventana se cuenta desde la creación del mensaje de difusión: `counters` usa la misma referencia.

### Ajuste «sin borradores» (2026-12-05) — manda sobre todo lo anterior

Decisión de la persona responsable: no existen borradores. Una difusión se envía o se programa en el mismo acto; una programada solo se puede cancelar. Lo abandonado a medias no se guarda.

- **R37 (cambia §3, T07, T09).** Desaparece el estado `DRAFT` del flujo: `SCHEDULED → SENDING → FINISHED`, y `CANCELED`. Rutas:
  - `POST /api/broadcasts/preview` con la definición completa en el cuerpo → `missing` y el resumen (reciben, quedan fuera y por qué). No escribe nada.
  - `POST /api/broadcasts` con la definición, `consent: true` y `at` opcional → sin `at` nace `SENDING` con sus filas en una sola transacción; con `at` nace `SCHEDULED`. Con `missing` no vacío, sin casilla o audiencia vacía no se crea nada.
  - Siguen: `GET /api/broadcasts`, `GET /:id`, `POST /:id/cancel`. Se quitan: `PUT /:id`, `GET /:id/readiness`, `GET /:id/summary`, `POST /:id/start`, `POST /:id/schedule`.
- **R38 (T09, T11).** Una programada no se edita. De la fila T11 se quitan «una programada editada sale con los datos nuevos» y «editar y arrancar a la vez». `cancel` solo admite `SCHEDULED` y `SENDING`.
- **R39 (cierra V13).** Quien crea es quien envía, siempre. La audiencia se resuelve con el alcance de quien la creó, al crear y en el reloj. Un gerente ve y cancela las de un asesor, pero no las envía por él.
- **R40.** Doble pulsación: la pantalla manda una llave propia (`requestKey`, única por cuenta); una segunda llamada con la misma llave devuelve la misma difusión y no crea otra. Migración aditiva: columna `Broadcast.requestKey` con índice único `(accountId, requestKey)` y se quita el valor por defecto `DRAFT` de `status`. El valor `DRAFT` del tipo queda en la base sin uso.
- **R41 (cambia R24).** Las filas de una carga se conservan mientras una difusión programada las use; ya no hay borradores que las retengan.
- **R42.** Los excluidos (cantidad por motivo) se guardan en la difusión al crearla, para poder mostrarlos después (M19).

- **R43 (decisión de la persona responsable, 2026-12-05).** No se cambia el cargo de una persona mientras tenga difusiones programadas o enviándose: el cambio se rechaza con un mensaje que dice cuántas tiene y que debe esperar o cancelarlas. `users` lo pregunta a `broadcasts` por su servicio. Hecho cuando: e2e verde — con una programada o una en curso el cambio de cargo responde 409 y el cargo no cambia; al terminar o cancelarse, el cambio pasa; las de otra persona u otra cuenta no bloquean. Va con T12.

- **R44 (decisión de la persona responsable, 2026-12-05).** Si a quien creó una difusión se le desactiva o se le quita el permiso mientras se está enviando, la difusión termina de salir; para cortarla se cancela a mano. Las programadas de esa persona sí se cancelan solas con `PERMISSION` (R9). El masivo de un asesor alcanza solo sus contactos (confirmado el mismo día).

- **R45 (decisión de la persona responsable, 2026-12-05).** Tope de destinatarios por difusión = el límite de mensajes de Meta del negocio, con máximo 10 000; si no se puede leer, 5 000. Se lee del número conectado con el campo `whatsapp_business_manager_messaging_limit` (documentación de Meta leída el 2026-12-05: niveles 250, 2 000, 10 000, 100 000 e ilimitado, por portafolio de negocio; la página solo muestra el valor `TIER_250`, los demás nombres están sin verificar). Un valor desconocido, un error o falta de respuesta dan 5 000. El dato se guarda un rato para no consultar en cada vista previa. Si la audiencia que se puede enviar supera el tope, `preview` lo dice (tope y cuántos sobran) y `create` responde 422 sin crear nada; el reloj aplica el mismo tope al arrancar una programada y la cancela si lo supera. Es un techo, no una garantía: Meta cuenta lo enviado en 24 h y Redzy no conoce lo ya gastado. Hecho cuando: pruebas verdes con `TIER_250` → 250, 2 000 → 2 000, 100 000 e ilimitado → 10 000, valor desconocido o fallo → 5 000; audiencia de tope+1 se rechaza y de tope pasa; el dato de una cuenta no sirve a otra.

Tarea nueva **T09b**: rehacer T07 y T09 según R37–R42. Hecho cuando: e2e y unidad verdes; abandonar tras `preview` no deja ninguna fila en `Broadcast`; `POST` sin casilla, con `missing` o audiencia vacía no crea nada; dos `POST` a la vez con la misma `requestKey` dejan una sola difusión y filas sin duplicar; `PUT`, `start`, `schedule`, `readiness` y `summary` responden 404; una programada no se puede editar y sí cancelar; cancelar una terminada o cancelada da 409; un asesor no ve ni cancela la de otro; la auditoría no contiene teléfonos; si la creación de filas falla a mitad no queda ni la difusión.

## Tasks
<!-- IDs nuevos de la versión 2; no coinciden con los T001–T037 de la versión 1 -->

Comandos: en `backend/`, `pnpm vitest run <ruta>` (unidad e integración) y `pnpm test:e2e` (e2e); en `frontend/`, `pnpm test:e2e` (Playwright). Toda tarea que crea o cambia una ruta incluye, además de lo que diga su fila, la prueba e2e «otra cuenta no la alcanza, sin permiso 403» (§0).

| ID | [P] | Task | Done-check | Depends-on | Trace | Risk |
| --- | --- | --- | --- | --- | --- | --- |
| T01 |  | Quitar lo que la versión 2 no usa: reglas puras, ajustes de descanso, palabras de baja, semilla de tarifas y festivos, y sus pruebas | `pnpm lint`, `pnpm build` y `pnpm test` verdes en `backend/`; no queda ningún import a los archivos borrados; las pruebas de acceso siguen verdes y el número de pruebas de chat, plantillas, automatizaciones y recordatorios es el mismo que antes del cambio | — | M38 | 1 |
| T02 |  | Migración: borrar las seis tablas y columnas sin uso; añadir contadores, casilla, motivo de cancelación, valores por destinatario y `ContactImportRow` | `pnpm db:migrate` aplica limpia sobre una base con la migración anterior y sobre una vacía; `pnpm db:seed` termina en 0; `backend/test/broadcasts-schema.e2e-spec.ts` verde: (difusión, persona) única, toda tabla de negocio exige `accountId`, las tablas borradas no existen; con una fila en `Broadcast` la migración se niega a correr (R28) | T01 | M3 M28 M34 | 2 ⚑ |
| T03 |  | Guardar el código de error de Meta (adaptador, `deliver` y estados) y emitir el aviso interno `message.status` para mensajes de difusión, con los estados en prioridad menor que los mensajes entrantes | `pnpm vitest run src/modules/channels src/modules/inbox` verde con las muestras de Meta: `Message.errorCode` guardado al fallar el envío y al llegar un estado fallido; aviso con `errorCode` y `broadcastId`; un estado repetido no emite dos veces; un mensaje sin marca de difusión no emite; el aviso no escribe en el outbox; con estados en espera, un mensaje entrante se procesa primero; el aviso lleva `recipientId`; un `FAILED` repetido no emite y un `FAILED` no pisa un mensaje visto (R17, R20) | T02 | M30 M34 | 1 |
| T04 |  | Añadir `inbox.ensureQuietConversation` y la reapertura al responder | `pnpm vitest run src/modules/inbox` verde: primero una prueba que fija que un chat resuelto no aparece en ninguna vista; el chat creado no suma no leídos ni cambia responsable; dos llamadas a la vez devuelven el mismo chat; quien ya tenía un chat resuelto lo reutiliza; la respuesta dentro de 7 días reabre ese chat y lleva `broadcastId`; el chat reabierto queda con el mismo estado y responsable que tendría uno nuevo y publica `conversation.created` (se crea la oportunidad y corre una automatización de «conversación nueva»); a los 8 días abre uno nuevo; un mensaje de alguien con chat abierto sigue el camino de siempre; el chat reabierto muestra el mensaje de difusión antes de la respuesta; con dos difusiones en 7 días se reabre el chat de la última (R21) | T03 | M32 M33 M38 | 1 ⚑ |
| T05 |  | Añadir `inbox.sendTemplateForBroadcast` e `inbox.uploadBroadcastMedia`: idempotente, con varios huecos, archivo subido una vez y marca de difusión | `pnpm vitest run src/modules/inbox` verde: dos llamadas con la misma llave, seguidas y a la vez, envían una vez y devuelven el mismo mensaje; un rechazo devuelve motivo y `errorCode`; en un chat silencioso no se avisa a las pantallas ni cambia `lastMessageAt` de ningún chat abierto; el mensaje lleva `payload.broadcast` y conserva los botones; el chat no cambia de estado, no leídos ni responsable; con archivo, 3 destinatarios provocan una sola subida a Meta y los 3 mensajes llevan el mismo identificador de archivo | T04 | M10 M28 M29 M30 M32 | 1 |
| T06 |  | Añadir las consultas de audiencia (`identity.findPersonIds`, `sendability`, `fieldsFor`; `pipeline.personIdsInStages`; `inbox.personIdsByConversation`), `audience.resolve` y `audience.preview` | `pnpm vitest run src/modules/broadcasts/audience.spec.ts` verde contra la base de pruebas: 10 «vip» con 4 en «Ganado» da 4; asesor solo ve los suyos; 100 con 5 sin identificador, 3 de baja y 2 bloqueados da 90 y los tres conteos; para un asesor, los conteos de excluidos solo cuentan sus contactos; con dos cuentas y el mismo teléfono, nada cruza (R2, R5) | T02 | M4 M12 M19 | 1 |
| T07 |  | Añadir la difusión en borrador: crear, editar, ver, `readiness` y validación de plantilla, huecos y archivo | e2e verde: solo se aceptan plantillas aprobadas y enviables; un hueco sin origen o una plantilla sin su archivo salen en `missing`; `COLUMN` sin archivo se rechaza; otra cuenta no la encuentra; creación auditada; un `channelId`, archivo, etiqueta, etapa, responsable o carga de otra cuenta responde «no existe», uno por uno; un asesor no ve ni edita la difusión de otro asesor y un gerente sí (R1, R3) | T05 T06 | M5 M6 M10 M11 M3 | 1 |
| T08 |  | Resolver los valores de cada hueco por persona (dato del contacto, texto fijo, texto de reserva) | `pnpm vitest run src/modules/broadcasts/variables.spec.ts` verde: «Ana» recibe «Ana», sin nombre recibe «cliente»; texto fijo igual para todos; hueco de cabecera y de cuerpo | T07 | M7 M9 | 1 |
| T09 |  | Añadir resumen, enviar ahora, programar y cancelar, con casilla y auditoría | e2e y `pnpm vitest run src/modules/broadcasts/lifecycle.spec.ts` verdes: sin `consent` se rechaza y con ella queda quién y cuándo; audiencia vacía se rechaza; al empezar se crean las filas y `recipients`; instante pasado se rechaza; programada se edita y se cancela; cancelar en curso deja los pendientes `CANCELED` y no toca los enviados; cada acción auditada; `start` sin `consent` y `schedule` sin `consent` se rechazan, cada uno; los dos se rechazan con `missing` no vacío; editar una programada sin `consent` se rechaza; un asesor no cancela la difusión de otro; la auditoría no contiene teléfonos ni nombres; si la creación de filas falla a mitad no queda ninguna fila, `recipients` sigue en 0 y el estado no cambia (R1, R6, R7, R8, R11) | T08 | M19 M20 M21 M24 M25 M27 | 1 |
| T10 |  | Implementar el motor: cola propia, reclamo de filas, envío de cada destinatario y cierre a «terminada» | `pnpm vitest run src/modules/broadcasts/engine.spec.ts` verde contra la base de pruebas real: 300 pendientes → 300 mensajes únicos y `FINISHED`; dos reclamos a la vez no toman la misma fila; un rechazo no detiene a los demás; de 100 con 10 fuera salen 90 mensajes y los 10 no reciben nada; entre esos 10 hay al menos uno de cada motivo; quien pide baja después de empezar no recibe y su fila queda fallida; al cancelar a mitad, las filas ya reclamadas no salen; con dos cuentas y el mismo teléfono nada cruza; con 300 trabajos de difusión en curso un envío del chat sale en menos de 5 segundos (R5, R13, R14); sale un domingo a las 23:00; con la cola de difusiones detenida, un envío del chat sale; fuente del ritmo de Meta anotada | T09 | M19 M22 M28 M30 M31 | 1 ⚑ |
| T11 |  | Implementar el reloj: arrancar programadas a su hora y retomar filas colgadas tras un reinicio | `pnpm vitest run src/modules/broadcasts/clock.spec.ts` verde con reloj controlado: antes de la hora no sale nada y a la hora sale con la audiencia de ese momento; una programada editada sale con la plantilla y los datos nuevos; plantilla no aprobada o número desconectado → `CANCELED` con motivo y cero mensajes; fila `SENDING` de más de 10 min con mensaje aceptado → `SENT`; con mensaje fallido → `FAILED`; con mensaje a medias → `FAILED` «sin confirmar tras un corte» y no se reenvía; sin mensaje → vuelve a salir una sola vez; una programada cancelada antes de su hora no sale ni crea filas; sin casilla guardada no arranca; si quien la creó perdió el permiso queda `CANCELED` con `PERMISSION`; la de un asesor solo alcanza sus contactos; una difusión `SENDING` con pendientes y sin trabajo en la cola vuelve a salir sola; el reloj y un trabajo vivo cerrando la misma fila dejan un solo cierre y un solo conteo; una cancelada nunca pasa a terminada; editar y arrancar a la vez deja una sola ganadora entera; los registros del motor no contienen teléfonos ni el texto de error de Meta (R6, R7, R9, R10, R12, R15, R16) | T10 | M23 M25 M26 M29 | 1 |
| T12b |  | Sacar los chats silenciosos de los informes y de la API pública | Ver R33: una difusión a 3 personas sin chat previo no cambia ninguna cifra de `analytics` ni la primera página de la API pública; al responder una, cuenta una conversación nueva, una sola vez | T05 | M32 | 1 |
| T12 |  | Implementar los contadores y el aviso en vivo; `list` y `get` con contadores | `pnpm vitest run src/modules/broadcasts/counters.spec.ts` y e2e verdes: el caso de 10 da 10, 9, 8, 5, 2 y 3; estado repetido no suma; visto sin entregado suma los dos; respuesta el día 8 no cuenta; `list` con 200 difusiones y una de 5 000 destinatarios no consulta filas de destinatarios; `broadcast.updated` sale como mucho una vez por segundo; con un contador alterado a mano, el recuento lo corrige al terminar; un «entregado» que llega antes de que la fila guarde su mensaje se cuenta; el recuento reconstruye desde el estado de los mensajes; `pending` nunca es negativo y una fila enviada que luego falla cuenta en enviados y en fallidos; `list` hace 0 consultas a destinatarios y tarda menos de 2 veces lo que una lista pequeña; un usuario de otra cuenta, un asesor sin permiso y un asesor que no la creó no reciben `broadcast.updated`; con dos difusiones en 7 días la respuesta cuenta para la última; con dos cuentas y el mismo teléfono, un estado o una respuesta de la cuenta A no cambia filas ni contadores de la cuenta B; la respuesta de un contacto bloqueado no suma; un «enviado» de Meta que llega antes del cierre del `sender` suma `sent` una sola vez (R4, R5, R18b, R22, R17, R18, R19, R21) | T11 | M34 M35 M36 M37 | 1 |
| T13 |  | Frontend: interruptor del permiso en Equipo, sección Difusiones visible por permiso y lista con estado y resumen por fila, en vivo | `pnpm lint`, `pnpm build` y `pnpm test:e2e` verdes en `frontend/` con `e2e/difusiones-lista.spec.ts`: sin permiso no aparece; el propietario activa el interruptor en Equipo y la sección aparece para ese asesor; un asesor ve solo sus difusiones; los cinco estados y el motivo de cancelación se ven; los seis números con porcentaje; de fallidos solo cantidad y porcentaje, sin enlace a detalle; la fila cambia sin recargar; contraste AA y móvil; capturas | T02 | M1 M2 M34 M35 M36 | 1 |
| T14 |  | Frontend: asistente de cuatro pasos por filtros (plantilla, datos, audiencia, revisar y enviar o programar) y la marca «Difusión: nombre» en el chat | `pnpm test:e2e` verde con `e2e/difusiones-enviar.spec.ts`: vista previa del mensaje; hueco sin origen no deja avanzar; archivo obligatorio; el conteo cambia con los filtros; resumen con motivos; sin casilla no envía; programar con fecha pasada se rechaza; cancelar; el mensaje del chat lleva la marca; capturas | T13 T12 | M6 M10 M12 M19 M20 M24 M27 M32 | 1 |
| T15 | [P] | Implementar el lector de archivo (`.xlsx` y `.csv`) con topes y lectura como texto | `pnpm vitest run src/modules/broadcasts/import-reader.spec.ts` verde con archivos de muestra: rechaza >5 000 filas, >5 MB y tipo distinto por contenido; un archivo que se expande se rechaza sin leerlo entero; celda «=…» sale como texto; devuelve columnas, muestra y columna de teléfono sugerida; rechaza por firma un archivo con extensión falsa, un `.xlsx` con entidad externa y uno con demasiadas entradas; los caracteres de control se quitan de los valores (R23) | T02 | M13 M14 M17 | 1 ⚑ |
| T16 |  | Añadir `identity.importContacts` y las rutas de carga (`read` y `confirm`) | `pnpm vitest run src/modules/identity` y e2e verdes: 3 buenas + 1 sin teléfono + 1 repetida dan 3 aceptadas y 2 rechazadas con motivo; existente no se duplica y conserva responsable; nuevo queda a nombre de quien sube; todos con la etiqueta de la carga; contacto no visible sale `NOT_LOADED`; confirmar dos veces no crea de más; la ruta corta en 5 MB al recibir; carga de otra cuenta no se encuentra; un asesor no puede usar la carga de otro asesor; la carga número N+1 en un minuto se rechaza por ritmo; `confirm` queda auditado con cantidades y sin teléfonos; las filas de una carga de más de 30 días sin difusión pendiente se borran (R1, R6, R24, R25) | T15 T06 | M13 M15 M17 M18 M3 | 1 |
| T17 |  | Añadir el archivo como audiencia y las columnas como origen de datos | `pnpm vitest run src/modules/broadcasts` verde: audiencia con `importId` suma sin repetir con los filtros, y una persona que está en el filtro y en el archivo recibe un solo mensaje; hueco con columna «saldo» da a cada persona el valor de su fila y la reserva en celda vacía; columna que no existe se rechaza; una carga sin confirmar no deja enviar; quien entra solo por filtro recibe el texto de reserva en un hueco de columna (R8, R26) | T16 T08 | M8 M11 M16 | 1 |
| T18 |  | Frontend: cargar archivo en el paso de audiencia y elegir columnas en el paso de datos | `pnpm test:e2e` verde con `e2e/difusiones-archivo.spec.ts`: elegir columna de teléfono y de nombre; aceptadas y rechazadas con motivo; archivo inválido muestra el error; «columna del archivo» solo aparece si hay archivo; capturas | T17 T14 | M8 M11 M13 M17 | 1 |
| T19 |  | Cierre: controles completos, verificación y prueba real con Meta a los cinco números | `pnpm lint`, `pnpm test`, `pnpm test:e2e`, `pnpm build` en `backend/` y `pnpm lint`, `pnpm build`, `pnpm test:e2e` en `frontend/` terminan en 0; existe `02-DOCS/wiki/sdd/verifications/difusiones-<fecha>.md` con cada M de M1 a M38 marcado como probado o probado con doble, ninguno «no probado», y con el registro de la prueba real: hora, identificadores de mensaje de Meta y resultado de los cinco destinatarios, por filtros y por archivo, con texto y con imagen | todo | M38 y todos | — |

## Review Workload Forecast

| Dimensión | Previsión | Por qué |
| --- | --- | --- |
| Líneas cambiadas | 3 500 a 4 500, más unas 700 borradas | 19 tareas frente a las 30 que faltaban en la versión 1 |
| Archivos y áreas | unos 55: `broadcasts`, `inbox`, `identity`, `pipeline`, esquema, `frontend/features/broadcasts`, `shell`, `e2e` | toca la entrada de mensajes y el envío |
| Riesgo | máximo nivel 2; 1 tarea de nivel 2 (T02); 3 más marcadas ⚑ por tocar caminos sensibles (T04, T10, T15); T03 toca además el adaptador de WhatsApp | la de nivel 2 pide panel de tres y aprobación humana |
| Entrega sugerida | 6 PR, todas con base `desarrollo` | cada una se puede probar sola |

Orden de PR propuesto:

1. **Base** — T01, T02 (migración: aprobación humana).
2. **Envío a una persona** — T03 a T05.
3. **Difusión por filtros, servidor** — T06 a T12.
4. **Pantallas** — T13, T14. *Desde aquí se puede hacer un masivo real por filtros.*
5. **Archivo** — T15 a T18.
6. **Cierre** — T19.
