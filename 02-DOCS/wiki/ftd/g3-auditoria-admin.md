---
type: ftd
title: G3 · Auditoría del administrador
author: RedzyMaster
branch: feat/g3-auditoria-admin
status: done
---

# G3 · Auditoría del administrador

## Intent
Que quede registro de lo que el equipo de Redzy hace sobre cada cuenta y se consulte desde el panel (por cuenta y por persona). Entrar a ver una cuenta pide motivo y queda anotado.

## Decisiones (de la persona responsable)
- El dueño de la cuenta NO ve estas acciones: son del panel interno. Se guardan sin `accountId`; G2 debe excluir `ACCIONES_DEL_EQUIPO` por las filas viejas que sí lo traen.
- Sin migración: la cuenta afectada va en `entityId` (entidad Account / SupportGroup).

## Scope
- Backend: autor en toda acción del equipo; `POST /admin/accounts/:id/entrar` con motivo; el servidor exige esa entrada al operador que no es miembro; `GET /admin/auditoria` (une `PlatformAiKeyChange`) y `/admin/auditoria/equipo`.
- Web: pantalla «Auditoría» (tarjetas en celular), diálogo de motivo en «Entrar» y en el selector de la barra lateral.

## Checklist
- [x] Vitest: servicio de auditoría, entrada de operador, guard, tenancy con autor, consulta unida
- [x] Vitest: solo operador en las rutas nuevas (panel-solo-operador)
- [x] e2e backend (base redzy_e2e_g3): no operador y otra cuenta no entran; sin motivo el operador no pasa; consulta por cuenta, persona, llaves y cursor
- [x] Playwright 375, 360, 1366 y 1440: pantalla, filtros, «Entrar» con motivo, cancelar, menú, propietario sin acceso
- [x] lint, test y build en backend y frontend

## Evidence
- Backend: `vitest run src` 3436 pruebas verdes (el reloj de difusiones solo falla si se exporta BROADCASTS_CLOCK_ENABLED=false; sin eso pasa 51/51); `vitest.config.e2e` de auditoria-admin, soporte, app e ia-llaves-plataforma: 18 verdes tras la migración; `nest build` ok; oxlint sin errores.
- Web: `tsc --noEmit` y `eslint` sin errores; `next build` ok; Playwright auditoria-admin en los 4 anchos verde; admin-celular, control-de-cuentas, soporte-admin e ia-plataforma verdes (una prueba de planes de A6 falló una vez y pasó al repetirla: edita datos compartidos).
- Capturas: `02-DOCS/wiki/ftd/g3-auditoria-admin/` (375 px y 1366 px).
- Sin migración.

## Next
Revisión y fusión por la persona responsable. G2 debe excluir `ACCIONES_DEL_EQUIPO`.
