---
author: RedzyMaster
branch: feat/d1-asistente-redzy
status: ready-for-pr
---

# D1 · Asistente Redzy, versión 1

## Intención
Desde cualquier pantalla se le pide a Redzy una tarea en una frase (escrita o dictada). Redzy muestra qué hará y a cuántos afecta, y solo tras el «Sí, hazlo» la ejecuta, con los permisos de quien se lo pide y usando solo funciones que la plataforma ya tiene.

## Alcance
- Dentro: botón fijo de Redzy, panel (escribir o dictar), vista previa con «Sí, hazlo» y «Cancelar», lista cerrada de acciones, puesto de Redzy en la barra del celular (donde estaba Resumen; Resumen queda alcanzable desde «Perfil»), botón pequeño en la cabecera del chat en celular.
- Acciones: etiquetar contactos, mover de etapa, crear un seguimiento, resumir el día; programar un mensaje de texto para un contacto; sugerir una plantilla aprobada; abrir ya llena la pantalla de difusión o la de flujos.
- Fuera: borradores reales de difusión (no existen; Redzy solo deja el asistente lleno), transcribir audio en el servidor (se usa el dictado del navegador o del teclado), registro y deshacer (D2).
- No se mueve «Ayuda» ni se renombra «Perfil» ni se reordena el resto de la barra: eso es U9 (Fabián).

## Decisiones (2026-12-17, persona responsable)
- Difusión en borrador = el asistente de difusión ya lleno. No hay tabla nueva.
- Voz = dictado del navegador/teclado. Sin migración.
- Consumo = se reusa la tarea de IA «Resumir» (`SUMMARIZE`, papel interno). Sin migración. Su gasto se mezcla con el de los resúmenes.
- Dentro de un chat en celular Redzy es un botón redondo pequeño en la cabecera.
- Poses: se reusan las que ya existen (`saluda`, `trabaja`, `celebra`, `atiende`, `guia`); no se generan nuevas.
- Pendiente con Juan Pablo: confirmar que lo que gasta Redzy cuenta contra el tope diario del plan.

## Lista
- [x] Servidor: la IA propone una lista cerrada, el servidor la resuelve, la ejecuta tras el «sí» y repite los roles de las rutas — Vitest `redzy.service.spec.ts` (17 pruebas).
- [x] Otra cuenta no entra: sin sesión 401; con la sesión de otra empresa, mover etapa 404 y etiquetar sin efecto — Playwright `redzy.spec.ts`.
- [x] «Tope agotado» y «sin IA» con los textos que ya existen — Vitest.
- [x] Panel, botón de arriba, puesto en la barra del celular (Resumen queda en «Perfil»), botón del chat en celular y dictado — Playwright `redzy.spec.ts`, 6 anchos (78 pasan, 6 se omiten por ser solo de celular).
- [x] Difusión y flujo: Redzy abre la pantalla con el nombre (y la etiqueta de audiencia) ya puestos y no envía nada — Playwright.
- [x] Programar un mensaje (solo a un chat con la ventana de 24 h abierta, con la hora antes de que cierre; reemplaza al que ya hubiera en ese chat) y sugerir plantilla (solo aprobadas; no envía nada) — Vitest (11 pruebas nuevas) y Playwright (4 nuevas, otra cuenta incluida).

## Evidencia
- Servidor: `pnpm lint` sin errores nuevos, `pnpm build` limpio, `pnpm test` 3236 pruebas pasan (con las variables de prueba puestas).
- Web: `pnpm lint` 0 errores, `tsc --noEmit` limpio, `pnpm build` limpio, `redzy.spec.ts` 102 pasan en los 6 anchos (6 se omiten por ser solo de celular), `ayuda-whatsapp.spec.ts` 78 pasan.
- Cuatro pruebas viejas fallan igual sin mis cambios (comprobado sobre origen/desarrollo): `prueba-de-5-dias:55`, `difusiones-menu-celular:15` (a 375 y 390 px), `menu-del-encabezado:120` (a 1024 px).
- Capturas a 375 y 1366 px en `d1-capturas/` (incluye `programar-*` y `plantilla-*`).
- La cabecera del chat a 375 px ya recortaba el teléfono (39 px); con el botón de Redzy recorta 89 px.

## Siguiente
Abrir el PR hacia `desarrollo`; avisar a Fabián (C4 y U9) del puesto de Redzy en la barra y a Juan Pablo del tope diario.
