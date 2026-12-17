---
author: RedzyMaster
branch: feat/d1-asistente-redzy
status: in-progress
---

# D1 · Asistente Redzy, versión 1

## Intención
Desde cualquier pantalla se le pide a Redzy una tarea en una frase (escrita o dictada). Redzy muestra qué hará y a cuántos afecta, y solo tras el «Sí, hazlo» la ejecuta, con los permisos de quien se lo pide y usando solo funciones que la plataforma ya tiene.

## Alcance
- Dentro: botón fijo de Redzy, panel (escribir o dictar), vista previa con «Sí, hazlo» y «Cancelar», lista cerrada de acciones, puesto de Redzy en la barra del celular (donde estaba Resumen; Resumen queda alcanzable desde «Perfil»), botón pequeño en la cabecera del chat en celular.
- Acciones: etiquetar contactos, mover de etapa, crear un seguimiento, resumir el día; abrir ya llena la pantalla de difusión o la de flujos.
- Fuera: borradores reales de difusión (no existen; Redzy solo deja el asistente lleno), transcribir audio en el servidor (se usa el dictado del navegador o del teclado), registro y deshacer (D2), programar mensajes por chat y sugerir plantilla (quedan para una segunda entrega de D1 si el tiempo no alcanza).
- No se mueve «Ayuda» ni se renombra «Perfil» ni se reordena el resto de la barra: eso es U9 (Fabián).

## Decisiones (2026-12-17, persona responsable)
- Difusión en borrador = el asistente de difusión ya lleno. No hay tabla nueva.
- Voz = dictado del navegador/teclado. Sin migración.
- Consumo = se reusa la tarea de IA «Resumir» (`SUMMARIZE`, papel interno). Sin migración. Su gasto se mezcla con el de los resúmenes.
- Dentro de un chat en celular Redzy es un botón redondo pequeño en la cabecera.
- Poses: se reusan las que ya existen (`saluda`, `trabaja`, `celebra`, `atiende`, `guia`); no se generan nuevas.
- Pendiente con Juan Pablo: confirmar que lo que gasta Redzy cuenta contra el tope diario del plan.

## Lista
- [ ] Servidor: la IA propone una lista cerrada, el servidor la resuelve, la ejecuta tras el «sí» y repite los roles de las rutas — Vitest `redzy.service.spec.ts`.
- [ ] Otra cuenta no entra a nada de Redzy — Vitest.
- [ ] «Tope agotado» y «sin IA» con los textos que ya existen — Vitest.
- [ ] Panel, botón y barra del celular a 375 y 1366 px — Playwright.

## Evidencia
(pendiente)

## Siguiente
Escribir `redzy.service.spec.ts` y el servicio.
