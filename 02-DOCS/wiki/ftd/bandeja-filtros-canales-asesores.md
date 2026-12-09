---
author: claude
branch: feat/bandeja-filtros-canales-asesores
status: in-progress
---

# Menú de filtros de la bandeja: canales, números y asesores

## Intención

El menú «Filtros» de la bandeja eran tres desplegables de una sola opción (canal o número, responsable, etiqueta). La persona pidió que se pueda filtrar por varios canales y números y por varios asesores a la vez, que se combinen, y que se vea bonito como el resto de la app. Las etiquetas sobran en ese menú. El icono para elegir varios chats no se entendía y sus casillas se veían poco.

## Decisiones de la persona (2026-12-09)

- Canales y números, y asesores: se marcan varios a la vez con casillas. Dentro de un grupo pasa quien cumpla cualquiera de los marcados; entre grupos se cruzan.
- Se quita «Cualquier etiqueta» del menú (las etiquetas siguen en la barra de listas del panel «Filtrando por»).
- El botón de elegir chats lleva texto: «Elegir», y cambia a «Listo» al activarlo.
- Las casillas de las filas, más grandes y visibles, y la fila marcada se pinta de verde.

## Alcance

- Dentro: `menu-de-filtros.tsx` (nuevo), `conversation-list.tsx`, `conversation-item.tsx`, `lib/filters.ts`, `use-filtros-bandeja.ts`; el servidor acepta varios `channelId` y `assigneeId` separados por coma, como ya hacía con `tagId`.
- Fuera: el panel «Filtrando por», la barra de listas de etiquetas, filtrar por «sin asignar».

## Hallazgo por el camino

`cambiar` (el que escribe los filtros en la dirección) partía del estado pintado por React. Si se marcaban dos casillas muy seguido, la segunda pisaba la primera. Ahora parte de la dirección en el momento del clic. Lo destapó la prueba con un canal y un asesor marcados sin pausa.

## Checklist (cómo se prueba cada punto)

- [ ] El servidor acepta uno o varios canales y responsables, con tope y sin comas de sobra, y los cruza. Prueba: `inbox.service.canales-asesores-varios.spec.ts`.
- [ ] El menú lista canales (con número) y asesores con casillas y ya no tiene etiquetas. Prueba: `filtros-canales-asesores.spec.ts`.
- [ ] Marcar varios suma, desmarcar resta, «Quitar» limpia un grupo, «Limpiar filtros» los dos. Prueba: `filtros-canales-asesores.spec.ts`.
- [ ] Marcar casillas seguidas sin pausa no pierde ninguna. Prueba: `filtros-canales-asesores.spec.ts`.
- [ ] El asesor no ve el grupo de asesores. Prueba: `filtros-canales-asesores.spec.ts` (rol asesor).
- [ ] «Elegir»/«Listo», casillas de al menos 24 px, fila marcada en verde. Prueba: `filtros-canales-asesores.spec.ts`.
- [ ] No se rompe lo que ya había en filtros y elegir chats. Prueba: `filtros`, `panel-de-filtros`, `listas-etiquetas`, `requiere-asesor`, `silenciar-favoritos`, `lote-pantalla`.
- [ ] Controles: Vitest, `tsc`, lint.

## Evidencia

(pendiente)

## Siguiente

Terminar la corrida, comprobar con la API real, PR a `desarrollo`.

## Sin confirmar

Los canales se simularon en el navegador para tener varios; la base de demostración trae pocos. Hay otro espacio de trabajo (`feat-bandeja-panel-filtros`) con cambios sin guardar en `conversation-list.tsx` y `panel-de-filtros.tsx`: si se retoma, habrá que resolver conflictos con este cambio.
