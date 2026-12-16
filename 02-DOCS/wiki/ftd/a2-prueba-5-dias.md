---
author: RedzyMaster
branch: feat/a2-prueba-5-dias
status: in-progress
---

# A2 · Prueba de 5 días

## Intención
Toda cuenta nueva nace «en prueba» con 5 días, muestra cuántos le quedan y recibe avisos el día 4 y el día 5.

## Alcance
- Dentro: 5 días al crear la cuenta, pastilla «Te quedan N días», aviso dentro de la app (día 4 y 5), aviso push al equipo.
- Fuera: el bloqueo real al llegar a cero (A4, Juan Pablo); no se cambia la fecha de las cuentas demo existentes; `DIAS_DE_AVISO = 3` es la gracia de los planes de pago y no se toca.
- Falta A1 (registro público): la prueba con una cuenta que se registra sola queda para cuando A1 se fusione.

## Decisiones
- Día 4 = quedan 2 días; día 5 = queda 1 día (mismo conteo de la pastilla).
- Los avisos push van a todo el equipo de la cuenta (decisión de la persona responsable, 2026-12-15).
- En celular se crea un encabezado propio con la pastilla; dentro de una conversación no se muestra, para no quitar espacio a la barra de escribir.

## Lista
- [x] Servidor: `DIAS_DE_PRUEBA = 5`, `vencimientoDePrueba`, `diaDeLaPrueba` y `createAccount` los usan — Vitest `suscripcion.spec.ts`.
- [x] Pastilla «Te quedan N días» en barra de arriba (computador) y encabezado del celular — Playwright `prueba-de-5-dias.spec.ts`, 6 tamaños.
- [x] Aviso dentro de la app día 4 y 5, se puede cerrar — mismo archivo.
- [ ] Push al equipo el día 4 y 5 sin repetir (necesita anotar lo enviado: migración, pendiente de aprobación).
- [ ] Prueba con cuenta registrada sola (espera A1).

## Evidencia
- Backend: lint sin errores, `pnpm test` 2945 pruebas pasan (clock.spec pasa con el reloj encendido), `pnpm build` limpio.
- Frontend: lint sin errores, Playwright de la tarea: pastilla 57 pasan y aviso 30 pasan (celular 360/375/390 y escritorio 1024/1366/1440).

## Siguiente
Aprobar la migración del push, volver a levantar Docker y correr `pnpm build` y toda la suite del frontend antes del PR.
