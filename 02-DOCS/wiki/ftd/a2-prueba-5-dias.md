---
author: RedzyMaster
branch: feat/a2-prueba-5-dias
status: ready-for-pr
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
- [x] Push al equipo el día 4 y 5 sin repetir: campo `pruebaAvisoDia` en la cuenta (migración `20261230090000_a2_aviso_de_prueba`, aprobada 2026-12-16), reclamo atómico y reloj cada 15 min de 8:00 a 19:59 (Bogotá) — Vitest `aviso-de-prueba.spec.ts` y `trial-notice.service.spec.ts`.
- [ ] Prueba con cuenta registrada sola (espera A1).

## Evidencia
- Backend: lint sin errores, `pnpm test` pasan todas las pruebas (panel de 3 revisores: seguridad sin hallazgos; corrección y pruebas atendidos, con mutantes que ahora mueren), `pnpm build` limpio. Migración aplicada en una base limpia (`redzy_e2e_a2_limpia`) y `prisma migrate diff` sin diferencias.
- Frontend: lint sin errores, Playwright de la tarea: pastilla 57 pasan y aviso 30 pasan (celular 360/375/390 y escritorio 1024/1366/1440).

- Capturas: `docs/capturas/a2-prueba-5-dias/` (375 y 1366 px, días 2, 4 y 5). Contraste de la pastilla: texto blanco sobre franja oscura.
- Frontend: lint y tsc sin errores, `pnpm build` limpio; Playwright de la tarea en 6 tamaños (105 corridas, 2 intermitentes por compilación en frío que pasan al repetir); 7 archivos vecinos (ayuda, barras, suscripción, apertura, menú) pasan en 375 y 1366. No corrí los ~cientos de archivos restantes del frontend.
- Sin verificar con envío real: el push de extremo a extremo (sin claves VAPID ni dispositivo en el entorno de prueba); lo cubren las pruebas con envío simulado.

## Siguiente
Revisión y fusión por la persona responsable. Después de A1: probar con una cuenta que se registra sola. Avisar a Juan Pablo (A3, A4) de los archivos tocados y confirmar el tope de IA de «Demo».
