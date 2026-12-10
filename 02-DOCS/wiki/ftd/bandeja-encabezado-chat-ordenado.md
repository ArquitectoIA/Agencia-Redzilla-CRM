---
author: claude
branch: feat/bandeja-encabezado-chat
status: done
---

# Encabezado del chat más ordenado

## Intención

La persona vio el encabezado del chat desordenado: con «IA atendiendo» y la ventana, la fila se amontonaba y no se entendía; el ID decía «ID» de más; la estrella estaba «volando» y favoritos ya está en el menú ⋮. Pidió el canal junto al nombre, el ID empezando por «CO», sin la estrella, y todo alineado y estético.

## Decisiones de la persona (2026-12-09)

- El símbolo del canal va **antes del nombre**.
- La pastilla del ID no dice «ID»: empieza directamente por el código (CO…).
- Se quita la estrella suelta; favoritos queda en el menú ⋮.
- Rama nueva desde `desarrollo`.

## Decisiones mías (a revisar)

- Las insignias de plazo, «IA atendiendo» y «Ventana» pasan **siempre** a su propia franja bajo el encabezado (antes, en pantallas de 1700 px o más, iban en la fila de arriba y la saturaban).
- El chat favorito muestra una estrellita fija junto al nombre (no es botón), para no perder esa señal al quitar el botón.

## Alcance

- Dentro: `chat-panel.tsx`, `datos-del-cliente.tsx` y las pruebas que describían el diseño viejo.
- Fuera: el menú ⋮, el selector de asesor, la franja «Programe la siguiente acción».

## Checklist (cómo se prueba cada punto)

- [x] El canal va antes del nombre, en su línea; teléfono e ID debajo. Prueba: `encabezado-del-chat.spec.ts`.
- [x] La pastilla del ID no dice «ID». Prueba: `encabezado-del-chat.spec.ts`.
- [x] No hay botón de estrella; favoritos desde ⋮ y la estrellita junto al nombre sale y se quita. Prueba: `encabezado-asesores.spec.ts`, `menu-del-encabezado.spec.ts`, `silenciar-favoritos.spec.ts`.
- [x] «IA atendiendo» y «Ventana» en su franja, sin amontonar. Prueba: captura a 1440, 1366 y 1024 px; `encabezado-asesores.spec.ts`.
- [x] El encabezado no crece ni desborda en ningún ancho. Prueba: `encabezado-del-chat.spec.ts`.
- [x] Controles: `tsc`, lint.

## Evidencia

- Pantalla: especificaciones del encabezado, favoritos, menú ⋮ y ficha en los 5 anchos: 211 pasan, 4 omitidas por diseño, 0 fallos.
- Otras 9 especificaciones que tocan insignias (en 1440 y 390 px): 203 pasan. 2 de recordatorio fueron intermitentes (pasan al repetir).
- Capturas con «IA atendiendo» y ventana a 1440, 1366 y 1024 px: la fila de arriba queda despejada y alineada.
- `tsc` y lint sin errores.

## Fallos previos que no son de este cambio

5 pruebas fallan igual con el encabezado original de `desarrollo`: `ficha-y-menu.spec.ts` (3, sobre el menú lateral que se contrae) y `plantillas.spec.ts` / `plantillas-selector-ux.spec.ts` (1 cada una, buscan un chat «Jorge Ramírez» que no está en la base de prueba). Tarea aparte.

## Siguiente

PR a `desarrollo`; la persona la revisa y la fusiona.

## Sin confirmar

No se probó con el chat de Edwom de la captura de la persona (ID real largo); se cubrió con IDs de prueba largos.
