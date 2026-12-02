---
type: spec
title: Spec — API pública, PR 4 (lectura de oportunidades y conversaciones)
description: QUÉ y POR QUÉ del cuarto corte de la API pública — consultar oportunidades y conversaciones de la cuenta, solo lectura, con un contrato acotado.
tags: [sdd, spec, public-api]
timestamp: 2026-12-02T19:30:00Z
topic: sdd
slug: api-publica-lectura
status: draft
branch: feat/api-publica-lectura
---

# Spec — API pública, PR 4: `GET /v1/opportunities` y `GET /v1/conversations`

> Slug: `api-publica-lectura` · Status: draft (pendiente de revisión humana) · Created: 2026-12-02
> Inherits: [constitution v1.1.0](../constitution.md) · Continúa [api-publica-llaves](api-publica-llaves.md), [api-publica-limites](api-publica-limites.md) y [api-publica-escritura](api-publica-escritura.md)
> Requisitos de origen: `docs/PRD.md` API-1 («oportunidades, conversaciones (solo lectura)»); CU-41 (conectar el ERP).

## Problem & why

Con los cortes anteriores un sistema externo puede crear y leer **personas**, pero no sabe qué pasó con la venta. Un ERP o un tablero de gestión necesita saber, por cada cliente: ¿tiene una oportunidad abierta?, ¿en qué etapa?, ¿por cuánto?, ¿se ganó o se perdió?, ¿sigue hablando con nosotros? Hoy eso solo se ve entrando a la interfaz.

## Cost of not building it

- La integración con el ERP (CU-41, API-4) no puede conciliar ventas ganadas con facturas, que es el centro de la fase 1 («toda venta pagada llega a la atribución con su `person_id`»).
- Los clientes siguen sacando reportes a mano o dando usuarios de la interfaz a sistemas externos.

## The cheapest alternative

Reutilizar los listados internos tal cual (`PipelineService.list`, `InboxService.list`). No sirve: el de oportunidades devuelve hasta 200 filas sin paginar ni buscar por id; el de conversaciones tiene tamaño y orden fijos pensados para la bandeja (ordena por una prioridad interna que cambia, lo que rompe la paginación por cursor), y ambos devuelven el modelo interno completo, con ids de usuarios, resúmenes de IA y notas.

## Goals

- Un tercero con permiso lee **oportunidades** y **conversaciones** de su cuenta, y solo de su cuenta.
- Paginación por cursor estable y filtros útiles.
- Contratos propios y acotados: lo que se añada al modelo interno no llega a la API sin decidirlo.

## Non-goals / out of scope

- **Contenido de los mensajes.** Este corte da el estado de la conversación (canal, estado, fechas), no lo que se escribió. Es la decisión Q1 de abajo.
- Escrituras de oportunidades o conversaciones (mover de etapa, cerrar, asignar, responder).
- Etiquetas por persona, notas, tareas y atribución completa por oportunidad.
- Pipelines y etapas como recurso propio (cada oportunidad lleva su etapa).
- OpenAPI y OAuth (siguiente corte).

## Users & context

- **Desarrollador del tercero** (ERP, tablero): consulta ventas y actividad por persona.
- **Propietario o administrador:** crea llaves con `opportunities:read` y `conversations:read` solo para quien las necesita.

## Decisiones de diseño

- **Permisos nuevos y separados:** `opportunities:read` y `conversations:read`. Leer personas no da leer conversaciones.
- **Métodos propios en cada servicio**, sin tocar los existentes: `PipelineService.listPage/findOne` y `InboxService.listPage/findOne`. Cada módulo conserva el acceso a sus tablas (regla 4) y filtra por la cuenta del contexto.
- **Orden estable:** oportunidades por `updatedAt` descendente y `id` descendente; conversaciones por `lastMessageAt` descendente y `id` descendente. No se usa la prioridad interna de la bandeja.
- **Se omite lo interno:** ids de usuarios (dueño, asignado), puntaje, resumen de IA, vista previa del último mensaje, referral del anuncio, notas de pérdida y la foto de atribución. El valor de una oportunidad se devuelve como número.

## Acceptance criteria

**Oportunidades**
- **E1.** `GET /v1/opportunities` (permiso `opportunities:read`) devuelve las oportunidades **de la cuenta de la llave**, paginadas por cursor (`take` de 1 a 100, 50 por defecto), de la más recientemente actualizada a la más antigua.
- **E2.** Filtros opcionales: `kind` (`OPEN`, `WON` o `LOST`, el tipo de etapa) y `personId`.
- **E3.** `GET /v1/opportunities/:id` devuelve una oportunidad de esa cuenta; si no existe o es de otra cuenta, 404.
- **E4.** Cada oportunidad incluye `id`, `personId`, `conversationId`, `pipelineId`, `title`, `value` (número), `currency`, `stage` (`id`, `name`, `kind`), `stageEnteredAt`, `closedAt`, `lostReason`, `createdAt` y `updatedAt`. No incluye dueño, puntaje, atribución, nota de pérdida ni ids de usuarios.

**Conversaciones**
- **E5.** `GET /v1/conversations` (permiso `conversations:read`) devuelve las conversaciones de la cuenta de la llave, paginadas por cursor (`take` de 1 a 100, 50 por defecto), de la de actividad más reciente a la más antigua.
- **E6.** Filtros opcionales: `status` (`BOT`, `OPEN` o `RESOLVED`) y `personId`.
- **E7.** `GET /v1/conversations/:id` devuelve una conversación de esa cuenta; si no existe o es de otra cuenta, 404.
- **E8.** Cada conversación incluye `id`, `personId`, `channelType`, `status`, `lastMessageAt`, `lastInboundAt` y `createdAt`. No incluye asignado, mensajes, vista previa, resumen de IA, referral, puntaje ni datos del canal.

**Seguridad y no regresión**
- **E9.** Una llave de la cuenta A nunca devuelve datos de la cuenta B, ni en lista ni por id, ni filtrando por un `personId` ajeno (prueba de acceso cruzado, regla 7).
- **E10.** Sin el permiso del recurso: 403. Con `people:read` solo no se leen oportunidades ni conversaciones, y a la inversa.
- **E11.** Los valores de filtro inválidos (`kind`, `status`, `take` fuera de rango) responden 400 sin consultar.
- **E12.** El límite de uso, el registro de llamadas y el rechazo de un JWT de sesión se aplican igual que en los demás recursos de `/v1`.
- **E13.** Las pantallas internas de la bandeja y el embudo siguen devolviendo lo mismo (los listados existentes no cambian).

## Datos

Sin tablas ni migraciones nuevas. Dos permisos nuevos en la lista de la API.

## Riesgos y preguntas abiertas

- **Q1.** ¿Se expone el **contenido de los mensajes** (`GET /v1/conversations/:id/messages`)? Propuesta: **no en este corte.** Son datos personales del cliente final más sensibles que su ficha, y conviene decidirlo con un permiso propio (`messages:read`) y una política de retención. Este corte da el estado de la conversación, que es lo que un ERP necesita.
- **Q2.** ¿Se omiten los ids internos de usuarios (dueño de la oportunidad, asignado de la conversación)? Propuesta: **sí**; para un tercero son opacos y filtran la estructura del equipo.
- **Q3.** ¿Se expone la atribución de la oportunidad (`ctwa_clid`, `gclid`, `visit_id`)? Propuesta: **no aún**; es el centro de la fase 1 y merece su propio recurso y contrato.
- **Revisión humana:** no hay migración ni esquema. Sí se añaden métodos de lectura a `PipelineService` y `InboxService` (otros módulos).

## Pruebas previstas

- **Unitarias (Vitest):** los contratos públicos (campos exactos, nada interno, valor numérico); los métodos nuevos de cada servicio con una base simulada (filtra por la cuenta, `take + 1`, cursor, orden, filtros y que el listado existente no cambia); los permisos nuevos.
- **HTTP sin base de datos:** aislamiento entre dos cuentas, 404 por id ajeno, `personId` ajeno, permisos cruzados y filtros inválidos.
- **E2E (base de demo real):** las cuentas ven sus propias filas y ninguna de la otra, paginación por cursor sin repetir, filtros y que el contrato no filtra campos internos.
