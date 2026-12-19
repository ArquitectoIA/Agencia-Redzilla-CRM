---
author: RedzyMaster
branch: feat/g2-auditoria-cuenta
status: ready-for-pr
---

# G2 · Auditoría de la cuenta

## Intención
El dueño y los administradores ven en Ajustes quién hizo qué y cuándo en su cuenta (una persona, la IA, Redzy o un flujo automático) y lo filtran por persona, fecha y tipo de acción.

## Alcance
- Dentro: pantalla «Auditoría» en Ajustes (tarjetas en celular con filtros en hoja inferior, tabla en computador), `GET /audit` paginado y siempre por cuenta, anotar lo que etiqueta la IA y lo que hacen los flujos (etiquetas y cambio de etapa), migración de `AuditLog` (`actorKind`, `sourceId`, `sourceName`, índice por persona).
- Fuera: acciones del equipo de Redzy sobre la cuenta (G3), cambios de chat (`AssignmentLog`), `diff` en crudo (nunca se muestra).

## Decisiones
- D2 ya está en `desarrollo` (PR #315): Redzy se lee de `redzy.action.executed` (con quién aprobó); no se crea otro registro.
- Migración `20270106090000_g2_auditoria_cuenta` aprobada por la persona responsable (columnas `actorKind`, `sourceId` y, además, `sourceName` para no cruzar módulos al nombrar el flujo).

## Lista
- [x] Migración `20270106090000_g2_auditoria_cuenta` probada en base limpia (`prisma migrate deploy` sobre `redzy_e2e_g2` recién creada: todas las migraciones aplican; sembrada sin errores).
- [x] Anotar IA y flujos con su origen — `tags.service.origen.spec.ts`, `pipeline.service.origen.spec.ts`, `automations.engine.spec.ts` (etiqueta de flujo = automático, no IA; no se anota si la etiqueta ya estaba).
- [x] `GET /audit`: filtros, paginación, rol (403 a gerente/asesor/observador), otra cuenta no entra — `test/auditoria.e2e-spec.ts` (9 pruebas) y `audit.service.spec.ts`.
- [x] Textos seguros sin `diff` crudo (nombres, ciudad, resumen, correo y direcciones con llave no salen) — `audit-describe.spec.ts` y e2e.
- [x] Pantalla «Auditoría» en Ajustes (dueño y administrador): tarjetas y hoja inferior de filtros en celular, tabla en computador, carga más al bajar — `e2e/auditoria.spec.ts` en los 6 anchos.
- [x] Controles de la constitución (ver Evidencia).

## Evidencia
(ver el PR)

## Siguiente
PR hacia `desarrollo` (la fusiona la persona responsable). G3 (auditoría del administrador) usará `actorKind = 'PLATFORM'`.
