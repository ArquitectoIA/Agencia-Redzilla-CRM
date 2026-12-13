---
author: RedzyMaster
branch: fix/ficha-encabezado-1366
status: in-progress
---
# Bandeja: chat angosto con la ficha abierta y menú lateral siempre contraído

## Intent
A 1366 px, con la ficha abierta, el chat quedaba de ~330 px (nombre cortado, barra de abajo montada sobre la ficha). Además, la persona pidió que en la Bandeja el menú negro de la izquierda entre siempre contraído.

## Scope
- Con un chat abierto y su ficha desplegada, por debajo de 1536 px la columna de filtros se esconde (los filtros pasan al desplegable de la lista); al cerrar la ficha vuelve.
- En la Bandeja el menú lateral principal entra siempre contraído, sin importar el Modo Compacto, con su botón para abrirlo mientras se está ahí. Fuera de la Bandeja cuenta el Modo Compacto.
- Pruebas: la de la flecha mide contra el borde del chat.
- Fuera: celular, inicio de sesión.

## Checklist
- [x] T1 Filtros se esconden con la ficha abierta (< 1536 px).
- [x] T2 Menú de la Bandeja siempre contraído al entrar, con botón.
- [x] T3 Pruebas adaptadas y nuevas.

## Evidence
- `tsc` y ESLint sin errores.
- `ficha-y-menu` y `barras-por-defecto` pasan en 1366 y 1440 px (36 pasan, 8 saltadas); incluye las dos que fallaban antes.
- Regresión a 1366 px (filtros, ficha, notas, siguiente mensaje, compositor, fila): 70 pasan, 1 falla (`compositor.spec.ts:25`, categorías de emojis, no relacionada).
- No probado: celular, modo oscuro.

## Next
Abrir la PR hacia `desarrollo`.
