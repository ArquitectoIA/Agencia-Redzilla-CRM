---
author: RedzyMaster
branch: feat/embudo-sin-ultimo-mensaje
status: done
merged: 2026-12-10
pr: #221
---

# Bandeja: encabezado con estrella, cronómetro claro y selector de asesores

Estado: en curso · Rama: `feat/bandeja-encabezado-asesores` · Base del PR: `desarrollo` · Carril: FTD

## Intención
Pedido de la persona responsable al ver el encabezado: sacar lo de favoritos afuera, que el cronómetro diga que es la ventana de 24 horas, y rehacer el desplegable de asesores para que se vea claro: asignarme a mí, ver quién tiene chats, y poder dejar sin asignar, con datos reales.

## Decisiones
- Favoritos: botón de estrella a la vista (`aria-pressed`); sustituye al icono junto al nombre. El menú ⋮ sigue teniéndolo.
- Cronómetro: «Ventana · 22 h 36 min» y ayuda «Ventana de 24 h de WhatsApp…».
- Selector (`selector-de-asesor.tsx`): yo arriba («Quedármela yo»), equipo (asesores y gerentes activos) con foto, punto de estado, rol y chats abiertos, marca en el actual, y «Sin asignar» al final.
- Datos reales: endpoint nuevo `GET /conversations/counts/assignees` (chats `OPEN` por asesor, solo lo que la persona puede ver; antes se enseñaba el puntaje interno de atención, que no es eso). Se pide solo al abrir el selector.
- Permisos sin cambios: el servidor obliga a un asesor a asignarse a sí mismo; asignar a otros y quitar asignación solo se muestra a propietario, administrador y gerente.
- «Sin asignar» se activa según el id del chat, no según que el equipo ya haya cargado (hallazgo de la revisión).

## Alcance
- Servidor: `inbox.service.ts` (`countsByAssignee`), `inbox.controller.ts` (ruta antes de `:id`), pruebas en `inbox.service.listas.spec.ts`.
- Pantalla: `selector-de-asesor.tsx` (nuevo), `chat-panel.tsx`, `window-countdown.tsx`, servicio y hook `useConteoPorAsesor`.
- Fuera: reparto automático, mostrar propietarios/administradores como asignables (siempre fue así).

## Checklist
- [x] Servidor: 835 pruebas de inbox y routing pasan; tsc sin errores nuevos (los de `broadcasts/clock.spec.ts` ya existían)
- [x] Pruebas de pantalla nuevas (`encabezado-asesores.spec.ts`) y adaptadas
- [x] 5 anchos; las repeticiones por carga pasaron solas
- [x] Mutantes: conteos inventados, sin la palabra «Ventana», estrella que no marca → los tres detectados (el primero tras reforzar la prueba)
- [x] Revisión independiente: 1 defecto menor corregido (+ prueba); el resto, avisos
- [ ] PR con base `desarrollo`

## Avisos aceptados
- Mientras llega el conteo, la fila no muestra insignia (no hay «Sin chats» falso).
- La cifra de chats de la prueba se compara con los valores del servidor, no con el asesor concreto.
- Si el dueño actual es propietario/administrador, la prueba de restaurar no lo encuentra en la lista (en los datos de prueba es un asesor).

## Next
Fusionado en desarrollo el 2026-12-10 (1f4f212).
