---
author: RedzyIAjuanpablo
branch: feat/a5-limites-plan
status: ready-for-pr
---

# A5 · Límites del plan

## Intención
El plan Básico tiene topes de números de WhatsApp, personas del equipo y contactos activos. El sistema impide pasarlos, muestra el uso en «Suscripción» y avisa al llegar al 80 %.

## Alcance
- Dentro: tabla `PlanLimit` (topes por plan), conteo de uso, topes en números, invitaciones y contactos (a mano, importación, API), barras en «Suscripción», aviso del 80 % (push al propietario y administradores), mensaje claro al llegar al tope.
- Fuera: la pantalla del administrador donde se editan los topes (A6, Edwin; lee y escribe la misma tabla `PlanLimit`). El tope diario de IA sigue en `PlanAiCap`.

## Decisiones (persona responsable, 2026-12-16)
- Básico: 1 número, 3 personas, 5.000 contactos activos.
- Contacto activo: no fusionado y con actividad (conversación o alta) en los últimos 90 días.
- Un mensaje entrante siempre crea su contacto, aunque se pase del tope; solo se impiden el alta a mano, la importación y la API.
- Personas = miembros activos + invitaciones pendientes. Los canales simulados no cuentan como número.
- Una cuenta que ya supera un tope no pierde nada: solo no puede agregar más. Reconectar el número existente no se impide.
- Migración `20261231100000_a5_limites_del_plan` (aprobada 2026-12-16): `PlanLimit` y `PlanLimitAlert`.

## Lista
- [x] Servicio de límites (conteo, tope, 80 %) — Vitest `plan-limits.service.spec.ts` (17).
- [x] Tope de números, personas y contactos (alta a mano, importación, API; el mensaje que llega nunca se frena) — Vitest `channels.service.limites`, `users.service.limites`, `identity.service.limites`.
- [x] Endpoint `GET billing/limits` y aislamiento entre cuentas — e2e `test/plan-limits.e2e-spec.ts` (5, contra la base de pruebas).
- [x] Barras en «Suscripción», aviso del 80 % y mensaje de tope — Playwright `limites-del-plan.spec.ts` (5 pruebas × 6 anchos).
- [x] Aviso del 80 % por push a propietario y administradores sin repetir — Vitest (evento una sola vez); sin envío real (ver Evidencia).

## Evidencia
- Backend: `pnpm lint` sin errores, `pnpm build` limpio, `pnpm test` 3.108 pasan (una prueba de velocidad de `import-reader` falló una vez bajo carga y pasa sola, 110/110). Migración aplicada en una base limpia (`redzy_e2e_a5`) y `prisma migrate diff` sin diferencias.
- Frontend: `pnpm lint` sin errores, `pnpm build` limpio; Playwright de la tarea en 375 y 1366 px (10 pasan) y en 360, 390, 1024 y 1440 px junto con `suscripcion-cobro` (48 pasan).
- Capturas: `docs/capturas/a5-limites-plan/` (normal, al 80 % y en el tope, a 375 y 1366 px).
- Sin verificar: el push real del aviso del 80 % (sin claves VAPID ni dispositivo); lo cubren pruebas con evento simulado. No corrí todos los archivos de Playwright del frontend, solo los de la tarea y `suscripcion-cobro`.

## Siguiente
Revisión y fusión por la persona responsable (migración y topes necesitan su aprobación). Coordinar con Edwin (A6): editar `PlanLimit`. B1 debe mostrar el mensaje de tope al conectar el número.
