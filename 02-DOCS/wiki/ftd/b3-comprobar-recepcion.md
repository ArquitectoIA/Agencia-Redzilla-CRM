---
author: RedzyMaster
branch: feat/b3-comprobar-recepcion
status: ready-for-pr
---

# B3 · Comprobar recepción

## Intención
El cliente confirma que su número de WhatsApp recibe mensajes y obtiene un enlace de chat y un código QR para compartir.

## Alcance
- Dentro: botón «Probar mi número» (Redzy da un «hola» con código; confirma que llegó por ese canal después de pulsar), enlace `wa.me` y QR del número, tiempo límite con ayuda si no llega, todo por cuenta y en celular.
- Fuera: tutorial y conexión (B1), coexistencia (B2); el botón para la web y su QR (otra tarea).
- Sin migración: la prueba pendiente vive en los ajustes del canal.

## Decisiones
- El «hola» de prueba queda en silencio (decisión de la persona responsable, 2026-12-19): no crea contacto, chat ni venta, y no despierta a la IA ni a los flujos. Se reconoce por el código y se descarta antes de resolver la identidad.
- El QR se dibuja en el navegador con una librería local; el número nunca sale de Redzy.
- El número del enlace sale de `displayIdentifier` limpio (solo cifras, 8 a 15); si falta o no sirve, no hay enlace ni QR y se avisa.

## Lista
- [x] Reglas puras (limpiar número, enlace, reconocer el «hola») — Vitest `recepcion.spec.ts`.
- [x] Servicio y rutas (iniciar, consultar, compartir) con prueba de que otra cuenta no entra — Vitest `channels.service.recepcion.spec.ts`, `channels.controller.recepcion.spec.ts`; y Playwright (404 con otra cuenta, 403 con asesor).
- [x] El procesador de entrantes descarta el «hola» de prueba sin crear nada — Vitest `inbound.processor.prueba.spec.ts`; Playwright comprueba que no queda contacto.
- [x] Pantalla: botón, espera, éxito, sin respuesta, enlace y QR — Playwright `probar-numero.spec.ts`, 9 casos, en 375 y 1366 px (capturas en `b3-capturas/`).
- [x] Controles de la constitución limpios.

## Evidencia
- Backend: `pnpm lint` sin errores; `vitest run` 300 archivos, todas pasan (dos fallaron una vez por mi `.env` de pruebas y por lentitud, y pasaron al repetir); `pnpm build` limpio.
- Frontend: `tsc`, `eslint` (0 errores) y `next build` limpios. Playwright: `probar-numero.spec.ts` 18 de 18 (9 casos × 375 y 1366 px) más `canales`, `canales-ux`, `conectar-whatsapp` y `llamadas-horario`: 101 de 102; la que falló (`conectar-whatsapp`, altura de la hoja de B1 en 375 px, archivo no tocado) pasó 2 de 2 al repetirla.
- Entorno propio: base `redzy_e2e_b3` (migrada y sembrada limpia), Redis 6380 base 8, API 4504, web 3504.
- Sin migración: la prueba en curso vive en los ajustes del canal.

## Siguiente
Abrir el PR hacia `desarrollo`; lo fusiona la persona responsable.
