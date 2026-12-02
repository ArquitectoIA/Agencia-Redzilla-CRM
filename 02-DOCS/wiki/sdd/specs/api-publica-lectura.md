---
type: spec
title: Spec — API pública, PR 4 (lectura de oportunidades, conversaciones y mensajes)
description: QUÉ y POR QUÉ del cuarto corte de la API pública — consultar oportunidades, conversaciones y sus mensajes de la cuenta, solo lectura, con un contrato acotado.
tags: [sdd, spec, public-api]
timestamp: 2026-12-02T20:30:00Z
topic: sdd
slug: api-publica-lectura
status: clarified
branch: feat/api-publica-lectura
---

# Spec — API pública, PR 4: oportunidades, conversaciones y mensajes (solo lectura)

> Slug: `api-publica-lectura` · Status: clarified (Q1–Q3 resueltas por la persona responsable el 2026-12-02; el código sigue pendiente de revisión humana) · Created: 2026-12-02
> Inherits: [constitution v1.1.0](../constitution.md) · Continúa [api-publica-llaves](api-publica-llaves.md), [api-publica-limites](api-publica-limites.md) y [api-publica-escritura](api-publica-escritura.md)
> Requisitos de origen: `docs/PRD.md` API-1 («oportunidades, conversaciones (solo lectura)»); CU-41 (conectar el ERP).

## Problem & why

Con los cortes anteriores un sistema externo puede crear y leer **personas**, pero no sabe qué pasó con la venta ni qué se habló. Un ERP o un tablero de gestión necesita saber, por cada cliente: ¿tiene una oportunidad abierta?, ¿en qué etapa y por cuánto?, ¿quién la lleva?, ¿de qué anuncio vino?, ¿se ganó o se perdió?, ¿qué se dijo en la conversación? Hoy eso solo se ve entrando a la interfaz.

## Cost of not building it

- La integración con el ERP (CU-41, API-4) no puede conciliar ventas ganadas con facturas ni con el origen de cada venta, que es el centro de la fase 1 («toda venta pagada llega a la atribución con su `person_id`»).
- Los clientes siguen sacando reportes a mano o dando usuarios de la interfaz a sistemas externos.

## The cheapest alternative

Reutilizar los listados internos tal cual (`PipelineService.list`, `InboxService.list`, `InboxService.messages`). No sirve: el de oportunidades devuelve hasta 200 filas sin paginar ni buscar por id; el de conversaciones tiene tamaño y orden fijos pensados para la bandeja (ordena por una prioridad interna que cambia, lo que rompe la paginación por cursor); el de mensajes incluye **notas internas del equipo**; y todos devuelven el modelo interno completo.

## Goals

- Un tercero con permiso lee **oportunidades**, **conversaciones** y **mensajes** de su cuenta, y solo de su cuenta.
- Paginación por cursor estable y filtros útiles.
- Contratos propios y acotados: lo que se añada al modelo interno no llega a la API sin decidirlo.

## Non-goals / out of scope

- Escrituras de oportunidades, conversaciones o mensajes (mover de etapa, cerrar, asignar, responder).
- **Archivos y ubicaciones de los mensajes:** solo se devuelve el texto (`body`). No se exponen enlaces de archivos, adjuntos, reacciones ni los datos estructurados de ubicación o botones.
- Recurso de usuarios: los ids de dueño y asignado se devuelven tal cual, sin un recurso que los resuelva a nombres.
- Etiquetas por persona, notas, tareas y línea de tiempo de atribución por persona.
- Pipelines y etapas como recurso propio (cada oportunidad lleva su etapa).
- OpenAPI y OAuth (siguiente corte).

## Users & context

- **Desarrollador del tercero** (ERP, tablero): consulta ventas, su origen y el hilo de cada conversación.
- **Propietario o administrador:** crea llaves con `opportunities:read` y `conversations:read` solo para quien las necesita.

## Decisiones de diseño

- **Permisos nuevos y separados:** `opportunities:read` y `conversations:read`. Leer personas no da leer conversaciones.
- **Los mensajes se leen con `conversations:read`**, sin permiso propio ni política de retención (decisión de la persona responsable, Q1). Consecuencia: toda llave con `conversations:read` puede leer el texto de las conversaciones, y separar más adelante un permiso `messages:read` sería un cambio que quitaría acceso a las llaves ya emitidas.
- **Las notas internas nunca salen:** se excluyen los mensajes de tipo `NOTE` (notas del equipo y notas del sistema). Esta salvaguarda no se discutió: es la lectura de «mensajes» como lo que se dijeron el cliente, el equipo y el agente, no las anotaciones internas de quien atiende.
- **Atribución con lista cerrada de claves:** `attribution` es un JSON libre al que otros procesos pueden añadir claves. Solo se devuelven `ctwa_clid`, `ad_id`, `headline`, `gclid` y `visit_id`, y solo valores de texto o número. Si no queda ninguna, `null`. Una clave nueva no llega a la API sin añadirla a la lista.
- **Se devuelven los ids de usuario** (`ownerId` de la oportunidad, `assigneeId` de la conversación y `senderUserId` del mensaje) tal cual (Q2). Son opacos para un tercero.
- **Métodos propios en cada servicio**, sin tocar los existentes: `PipelineService.listPage/findOne` e `InboxService.listPage/findOne/messagesPage`. Cada módulo conserva el acceso a sus tablas (regla 4) y filtra por la cuenta del contexto.
- **Orden estable:** oportunidades por `updatedAt` descendente e `id`; conversaciones y mensajes por `lastMessageAt`/`createdAt` descendente e `id`. No se usa la prioridad interna de la bandeja.

## Acceptance criteria

**Oportunidades**
- **E1.** `GET /v1/opportunities` (permiso `opportunities:read`) devuelve las oportunidades **de la cuenta de la llave**, paginadas por cursor (`take` de 1 a 100, 50 por defecto), de la más recientemente actualizada a la más antigua.
- **E2.** Filtros opcionales: `kind` (`OPEN`, `WON` o `LOST`, el tipo de etapa) y `personId`.
- **E3.** `GET /v1/opportunities/:id` devuelve una oportunidad de esa cuenta; si no existe o es de otra cuenta, 404.
- **E4.** Cada oportunidad incluye `id`, `personId`, `conversationId`, `pipelineId`, `ownerId`, `title`, `value` (número), `currency`, `stage` (`id`, `name`, `kind`), `stageEnteredAt`, `closedAt`, `lostReason`, `attribution`, `createdAt` y `updatedAt`. No incluye puntaje ni nota de pérdida.
- **E4b.** `attribution` es un objeto con solo las claves `ctwa_clid`, `ad_id`, `headline`, `gclid` y `visit_id` que tengan valor de texto o número, o `null` si no hay ninguna. Cualquier otra clave, y los valores que no sean texto o número, se descartan.

**Conversaciones**
- **E5.** `GET /v1/conversations` (permiso `conversations:read`) devuelve las conversaciones de la cuenta de la llave, paginadas por cursor (`take` de 1 a 100, 50 por defecto), de la de actividad más reciente a la más antigua.
- **E6.** Filtros opcionales: `status` (`BOT`, `OPEN` o `RESOLVED`) y `personId`.
- **E7.** `GET /v1/conversations/:id` devuelve una conversación de esa cuenta; si no existe o es de otra cuenta, 404.
- **E8.** Cada conversación incluye `id`, `personId`, `assigneeId`, `channelType`, `status`, `lastMessageAt`, `lastInboundAt` y `createdAt`. No incluye mensajes, vista previa, resumen de IA, referral, SLA, puntaje ni datos del canal.

**Mensajes**
- **E14.** `GET /v1/conversations/:id/messages` (permiso `conversations:read`) devuelve los mensajes de esa conversación, paginados por cursor (`take` de 1 a 100, 50 por defecto), del más reciente al más antiguo.
- **E15.** **Nunca** devuelve notas internas ni notas del sistema (mensajes de tipo `NOTE`).
- **E16.** Cada mensaje incluye `id`, `direction` (`INBOUND` u `OUTBOUND`), `senderType` (`CONTACT`, `USER`, `AI` o `SYSTEM`), `senderUserId`, `type`, `body`, `status` y `createdAt`. No incluye enlaces de archivos, datos de ubicación o botones, adjuntos, reacciones, nombre de plantilla, id del canal, error ni modelo de IA.
- **E17.** Si la conversación no existe o es de otra cuenta, 404; los mensajes de una cuenta no se ven con la llave de otra.

**Seguridad y no regresión**
- **E9.** Una llave de la cuenta A nunca devuelve datos de la cuenta B, ni en lista ni por id, ni filtrando por un `personId` ajeno, ni con un cursor ajeno (prueba de acceso cruzado, regla 7).
- **E10.** Sin el permiso del recurso: 403. Con `people:read` solo no se leen oportunidades, conversaciones ni mensajes, y a la inversa.
- **E11.** Los valores de filtro inválidos (`kind`, `status`, `take` fuera de rango) responden 400 sin consultar.
- **E12.** El límite de uso, el registro de llamadas y el rechazo de un JWT de sesión se aplican igual que en los demás recursos de `/v1`.
- **E13.** Las pantallas internas de la bandeja y el embudo siguen devolviendo lo mismo (los listados existentes no cambian).

## Datos

Sin tablas ni migraciones nuevas. Dos permisos nuevos en la lista de la API.

## Riesgos y preguntas abiertas

Resueltas por la persona responsable el 2026-12-02, **contra la recomendación de la propuesta en las tres**:
- **Q1.** El **contenido de los mensajes se incluye ya**, con el permiso `conversations:read` (sin permiso propio ni política de retención). Riesgo asumido: datos personales sensibles del cliente final salen por una llave de lectura de conversaciones; separar el permiso después rompería las llaves emitidas. Se mantiene la exclusión de notas internas (ver decisiones de diseño).
- **Q2.** Se **incluyen** los ids internos de usuario (`ownerId`, `assigneeId`, `senderUserId`). Sin un recurso de usuarios, son ids opacos para el tercero.
- **Q3.** La **atribución se incluye** en la oportunidad, limitada a una lista cerrada de claves (ver decisiones de diseño) en vez de pasar el JSON libre.
- **Revisión humana:** no hay migración ni esquema. Sí se añaden métodos de lectura a `PipelineService` e `InboxService` (otros módulos).

## Pruebas previstas

- **Unitarias (Vitest):** los contratos públicos (campos exactos, nada interno, valor numérico, lista cerrada de la atribución); los métodos nuevos de cada servicio con una base simulada (filtra por la cuenta, `take + 1`, cursor, orden, filtros, exclusión de notas y que los listados existentes no cambian); los permisos nuevos.
- **HTTP sin base de datos:** aislamiento entre dos cuentas, 404 por id ajeno, `personId` ajeno, permisos cruzados, filtros inválidos y que una nota interna no sale.
- **E2E (base de demo real):** las cuentas ven sus propias filas y ninguna de la otra, paginación por cursor sin repetir, filtros, la nota interna de la demo no aparece entre los mensajes, y el contrato no filtra campos internos.
