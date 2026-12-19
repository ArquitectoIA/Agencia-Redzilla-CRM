---
author: RedzyMaster
branch: feat/e4-boton-web
status: ready-for-pr
---

# E4 · Botón de WhatsApp para la web

## Intención
El cliente genera un botón de WhatsApp con el número de su cuenta y un mensaje inicial, copia el código para pegarlo en su sitio y descarga un QR para imprimir.

## Alcance
- Dentro: generador en Ajustes → Canales («Crear mi botón»), vista previa, código HTML para copiar, enlace `wa.me` con el mensaje y QR descargable (PNG), todo por cuenta y en celular.
- Fuera: botón flotante con script (decisión de la persona responsable: enlace con forma de botón), estadísticas de clics.
- Sin migración.

## Decisiones
- El código es un enlace sencillo con forma de botón, sin script: lo pega el cliente donde quiera (decisión 2026-12-19).
- El servidor arma y escapa el código: lleva solo el número y el mensaje (nada de llaves, tokens ni identificadores). El mensaje va codificado en el enlace y el enlace escapado en el HTML; un texto con comillas o etiquetas no rompe el código.
- Se ofrecen solo canales de WhatsApp conectados con un número que sirva; en producción tampoco los de prueba (`settings.simulated`), porque no reciben.
- Varios números: el cliente elige. Ninguno: la pantalla lo explica y no ofrece código ni QR.
- El QR es el de B3, ahora un componente común (`codigo-qr.tsx`); se dibuja en el navegador.
- Verde oscuro `#075e54` con letra blanca (contraste alto) y mínimo 44 px de alto en el botón del cliente.

## Lista
- [x] Reglas puras (escapar, normalizar mensaje, armar código) — Vitest `boton-web.spec.ts` (probado que falla si se quita el escape de comillas).
- [x] Servicio y rutas con prueba de que otra cuenta no entra — Vitest `channels.service.boton-web.spec.ts`, `channels.controller.boton-web.spec.ts`; Playwright (404 otra cuenta, 403 asesor, 401 sin sesión).
- [x] Pantalla: número, mensaje, vista previa, copiar, QR, sin número — Playwright `boton-web.spec.ts`, 13 casos, en 375 y 1366 px (capturas en `e4-capturas/`).
- [x] Controles de la constitución limpios.

## Evidencia
- Backend: `vitest run` 315 archivos / 3594 pruebas verdes; `oxlint` sin errores; `nest build` limpio.
- Frontend: `eslint` 0 errores, `tsc` y `next build` limpios. Playwright: `boton-web.spec.ts`, `probar-numero.spec.ts` (B3, tras extraer el QR) y `canales.spec.ts`, 54 de 54 en 375 y 1366 px.
- Entorno propio: base `redzy_e2e_e4`, Redis 6380 base 14, API 4505, web 3505.
- Sin comprobar: guardar el QR en las fotos desde un celular real (se comprobó que la descarga es un PNG válido con nombre).

## Siguiente
Abrir el PR hacia `desarrollo`; lo fusiona la persona responsable.
