---
author: RedzyIAjuanpablo
branch: feat/a6-control-cuentas
status: ready-for-pr
---

# A6 · Control de cuentas y pagos

## Intención
El equipo de Redzy ve en «Empresas» el estado de cada cuenta (en prueba, activa, vencida, suspendida), los días que le quedan, su fecha de renovación y sus pagos de Bold, y puede extender la prueba, activar y suspender anotando el motivo. Precio y límites de cada plan se editan desde aquí; el tope diario de IA sigue en «IA de la plataforma».

## Alcance
- Estado y días calculados en el servidor (una sola regla: `estado-de-cuenta.ts`, apoyada en la de A4).
- Historial de pagos por cuenta, leído de `SubscriptionPayment` (A3). No hay tabla nueva.
- Tres acciones con motivo obligatorio. Dejan en `AuditLog` quién (operador), qué cuenta y por qué (`logPlatform`), para G3.
- «Activar» a mano deja la cuenta activa **hasta la fecha que se escribe** (decidido por la persona responsable el 2026-12-17).
- «Vencida» = bloqueada por falta de pago (A4): puede entrar a pagar. «Suspendida» = cortada a mano (`status = SUSPENDED`): cierra la app y la API pública.
- Celular: cada empresa es una tarjeta con su estado y sus botones; ventanas que suben desde abajo. Computador: tabla de 6 columnas.
- Fuera de alcance: el tope diario de IA (`PlanAiCap`, ya editable en «IA de la plataforma»; aquí solo hay un enlace).

## Checklist
- [x] Estado y días por cuenta: `estado-de-cuenta.spec.ts` (7 pruebas) y e2e «cada empresa muestra su estado…».
- [x] Extender prueba, activar hasta una fecha y suspender, con motivo y auditoría con autor y cuenta: `acciones-de-cuenta.spec.ts` y e2e de cada acción.
- [x] Historial de pagos por cuenta, solo del operador: `historial-de-pagos.spec.ts` y e2e «historial de pagos».
- [x] Toda ruta nueva rechaza a quien no es operador (403): `panel-solo-operador.spec.ts` (cada ruta, con el guardia real) y e2e por API con el gerente.
- [x] Celular 375 px y computador 1366 px, sin desplazar de lado, botones de 44 px, texto sin cortar: e2e `control-de-cuentas.spec.ts`.
- [x] Límites de cada plan editables (`PlanLimit`, de A5) en el bloque «Planes»: `plan-catalog.service.spec.ts` y e2e «se edita el precio y los topes…».
- [x] Precio de cada plan editable: columna `PlanLimit.monthlyPriceCop` (migración `20270103090000_a6_precio_del_plan`, aprobada el 2026-12-17, probada en base limpia: el Básico queda en 80.000). «Pagar» y «Suscripción» leen el precio de ahí (`precio-del-plan.spec.ts`); un plan sin precio no se cobra.
- [x] Controles de la constitución: servidor `lint` (0 errores), `test` (3.279 pruebas), `build`; web `lint` (0 errores), `build`.
- [ ] PR a `desarrollo` (lo fusiona la persona responsable).

## Evidence
- Vitest backend completo: 288 archivos, 3.279 pruebas en verde.
- Playwright `control-de-cuentas.spec.ts` (22 pruebas) y `admin-celular.spec.ts` en `movil-375` y `escritorio-1366`: pasan. También pasan `cuenta-bloqueada` y `suscripcion-cobro`.
- `prueba-de-5-dias.spec.ts` › «vencida dice Prueba vencida y sigue llevando a pagar» falla (espera ir a `/suscripcion` y se queda en `/bandeja`). A6 no toca esa redirección, solo el precio; no se comprobó contra `desarrollo` limpio.
- Capturas: `frontend/e2e/capturas/control-cuentas/` (no van a git; se adjuntan al PR).

## Next
Abrir el PR hacia `desarrollo`. Después: que Diego (G3) lea la auditoría (`account.suspended | trial_extended | activated`, `plan.updated`) y que se aplique la migración en el servidor.
