---
author: RedzyIAjuanpablo
branch: feat/c2-primeros-pasos
status: ready-for-pr
---

# C2 · Primeros pasos

## Intención
Que una cuenta nueva sepa qué hacer en su primer minuto: una lista corta en el Resumen que se marca sola y desaparece al completarse (módulo M4).

## Alcance
- Dentro: lista de cinco pasos (conectar WhatsApp, revisar la IA, invitar al equipo, enviar el primer mensaje, conocer a Redzy), barra de avance, un paso por fila con su botón en celular, desaparece al completarse.
- Fuera: el tour (C4). Mientras no exista, «conocer a Redzy» se cumple al abrir la pantalla de IA, igual que «revisar la IA» (decisión de la persona responsable, 2026-12-18).
- Solo la ven propietario y administrador de cuentas nuevas. Un asesor o observador no; las cuentas que ya existían tampoco.

## Decisiones
- Interruptor `primerosPasosActivos` en la cuenta (falso por defecto): se enciende al crear una cuenta (registro propio o desde el panel). Las actuales no cambian.
- Un solo campo `iaRevisadaAt` para los dos pasos que se cumplen al abrir la IA.
- WhatsApp conectado = canal WHATSAPP en estado CONNECTED que no sea de práctica (`settings.simulated`).
- Equipo = otra persona activa o una invitación vigente que no sea del propietario.
- Primer mensaje = mensaje `senderType USER` que no sea nota.
- Migración `20270105090000_c2_primeros_pasos` (aprobada por la persona responsable el 2026-12-18).
- Opción B (2026-12-18): al completarse, se anota `primerosPasosCompletadosAt` y la lista no vuelve a salir aunque un paso deje de cumplirse. Migración `20270105100000_c2_primeros_pasos_completados` (aprobada por la persona responsable).

## Lista
- [x] Migración y campos de cuenta — aplicada en base limpia, `prisma migrate diff` sin diferencias.
- [x] Servidor: `GET /ayuda/primeros-pasos` y `POST /ayuda/primeros-pasos/ia` — Vitest `primeros-pasos.service.spec.ts`, `primeros-pasos.datos.spec.ts` y `test/primeros-pasos.e2e-spec.ts` (otra cuenta recibe 403 y no cambia nada).
- [x] Tarjeta en el Resumen, marca sola, desaparece — Playwright `primeros-pasos.spec.ts`.
- [x] Celular 375 px y computador 1366 px — mismo archivo y capturas en `docs/capturas/c2-primeros-pasos/`.

## Evidencia
- Backend: lint sin errores, `pnpm test` 295 archivos y 3389 pruebas pasan, `pnpm build` limpio; e2e de la tarea y de bienvenida (8) pasan.
- Frontend: lint sin errores, `pnpm build` limpio; Playwright de la tarea 14 pasan (375 y 1366) y 42 junto a bienvenida; 189 pasan en los archivos vecinos de IA, ayuda y Redzy.
- No corrí los cientos de archivos restantes de Playwright en los seis tamaños.

## Revisión
Panel de tres revisores (corrección, seguridad y pruebas) sobre el primer commit. Atendido después: bucle de reintentos si falla el aviso de la IA (un intento por pantalla); el operador o la agencia que entra a una cuenta ajena ya no ve ni cumple los pasos (se pide membresía real de propietario o administrador); pruebas nuevas del alta de cuenta con el interruptor, del filtro de personas activas y de las consultas contra la base real. Después, la persona responsable pidió que la lista no reaparezca (opción B): se añadió la fecha de completada. Segundo panel sobre ese cambio: sin hallazgos de código; pidió una prueba con la base real del ciclo completo (4 de 5, completar, no repetir fecha, desconectar el WhatsApp sin que vuelva la lista) y un caso de 4 de 5, ya añadidos. Sin atender, a propósito: una difusión cuenta como mensaje de persona; la fecha de completada se anota la primera vez que alguien con permiso abre el Resumen y la ve completa (si un paso se deshace antes, la lista sigue); queda para decidir con la persona responsable.

## Siguiente
Revisión y fusión por la persona responsable. Cuando exista el tour (C4), «conocer a Redzy» debe cumplirse al terminarlo o saltarlo y separarse de `iaRevisadaAt`.
