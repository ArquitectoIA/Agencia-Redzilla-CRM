---
author: RedzyMaster
branch: feat/c3-primer-contacto
status: in-progress
---
# C3 · Aviso de primer contacto

## Intent

Hoy quien nunca escribió se ve igual que quien tiene la ventana de 24 h cerrada. El chat debe decir «aún no te ha
escrito» y dejar iniciar con una plantilla o con un flujo (ficha C3, módulo M6).

## Scope

- Dentro: aviso distinto por conversación (aunque haya escrito a otro número); botón de plantilla; «Iniciar con un
  flujo» que lanza al momento (decisión de la persona, 2026-12-13: «Lanzar ya»); solo flujos cuyo primer mensaje al
  cliente es una plantilla que se puede enviar sola por ese canal.
- Fuera: cambios en la base de datos; lanzar flujos al momento en chats que ya escribieron; volver a comprobar los pasos
  de texto libre que un flujo tenga más adelante (si fallan, queda en el historial como hoy).

## Checklist

- [x] Servidor: lista y lanzamiento de flujos de primer contacto — prueba: Vitest unitario y e2e (incluye otra cuenta).
- [x] Chat: «Aún no te ha escrito» distinto de «Ventana cerrada», plantilla y flujo — prueba: Playwright.
- [x] 375 px y 1366 px — prueba: Playwright y capturas (`c3-capturas/`).
- [x] Estándar por tarea (lo pidió la persona): sin desplazamiento lateral; botones táctiles nuevos de 44 px o más; la
  ventana emergente sube desde abajo en celular; nada tapa la barra de escribir; textos que bajan de línea; prueba en
  celular y escritorio. El contraste usa los colores ya existentes y no se midió aparte; los 400 ms no se midieron.
- [ ] Controles de la constitución — pasan en el servidor y en lint/build de la web. `test:e2e` completo **no pasa ni se
  completó**: ver Evidence.
- [x] Revisión según `rsc risk` (nivel 1, un revisor).

## Evidence

- Servidor: `vitest run` 235 archivos, 2788 pruebas en verde; `nest build` sin errores; `oxlint` solo avisos previos.
- Servidor e2e (HTTP): primer contacto, plantillas y mensaje programado, 30 en verde.
- Web: `eslint` 0 errores (4 avisos previos); `next build` correcto.
- Playwright de primer contacto, citar, reenviar, compositor y humo (1366 y 390): 95 en verde, 7 omitidas.
- Playwright del resto de pruebas del chat (1366 y 390): quedan fallos en plantillas, gestión de plantillas, «Sugerir»,
  soltar archivos y stickers. Se corrieron las mismas contra `desarrollo` (f96291c) con una base recién sembrada y
  **fallan igual sin este cambio** (23 en 1366; las de 390 coinciden una a una).
- Batería completa (4775 pruebas, 5 anchos): se intentó y se detuvo en la 1140. La sesión de prueba caduca a los 15
  minutos, así que de una sola corrida no sirve.
- Revisor: encontró doble envío si un paso posterior fallaba, «enviado» sin envío con una espera antes, ramas sin
  plantilla e idioma ambiguo. Corregido con pruebas. Ningún fallo de acceso entre cuentas.
- Capturas: sin desplazamiento lateral a 375; a 1366 el valor -15 es la barra de desplazamiento vertical.

- Auditoría de dependencias: no ejecutada (el cambio no añade ni actualiza paquetes).

- Tras unir `desarrollo` (con Seguimientos): `vitest` 237 archivos, 2808 pruebas en verde; builds correctos; 95 pruebas de pantalla del chat en verde y 5 e2e de primer contacto.

- 2026-12-14: se arreglaron las pruebas que seguían rojas (solo `frontend/e2e/`). `plantillas`, `ia-sugerir`, `ia-propuesta`, `soltar-archivos` y `stickers` a 1366 y 390: 181 en verde; los 3 fallos de esa corrida: dos corregidos (51 en verde al repetir `ia-sugerir` y `stickers`) y C33 inestable (3 de 3 al repetirlo).
- Pendiente de decidir: en celular, con la ventana cerrada, no hay botón para pedir la sugerencia de la IA (una prueba se omite ahí).

## Next

PR a `desarrollo`; la persona la fusiona. Aparte queda arreglar las pruebas de pantalla que ya fallaban.
