---
author: RedzyMaster
branch: fix/u11-etapas-ficha-celular
status: in-progress
---
# U11 · Etapas en la ficha del celular

## Intent
En celular, la ficha (hoja de vida) pinta todas las etapas con nombre y no caben: los textos se montan.
Debe verse escrita solo la etapa actual, y las demás como círculos numerados.

## Scope
- Dentro: `embudo-contacto.tsx` (con embudo), `progreso-cliente.tsx` (sin embudo), la pieza común `paso-a-paso.tsx` y la ventana de venta ganada/perdida en celular.
- Fuera: la ficha del chat (`contact-sidebar.tsx`), el backend y los demás botones de la hoja (Chat, Llamar, pestañas).
- Decidido por la persona (2026-12-13): círculos numerados, no un contador «+N». El panel del Embudo en computador conserva los nombres.

## Checklist
- [x] Prueba a 375 px y 1366 px, vista fallar antes del cambio.
- [x] Vista angosta: solo el nombre de la etapa actual; botones de 44 px; sin desplazamiento de lado; Perdido y varios embudos contemplados.
- [x] Controles de la constitución (con las salvedades anotadas abajo).
- [x] Capturas a 375 px y 1366 px y PR a `desarrollo` (PR 273).

## Evidence
- Antes del cambio las pruebas nuevas fallaban: nombres visibles en celular, sin aviso al mover y ventana centrada.
- Revisión (`rsc risk` nivel 1, un revisor): encontró que el panel del Embudo en computador se quedaba sin nombres. Corregido con la variante `con-nombres` y una prueba.
- Servidor: `vitest` 2758/2758, `oxlint` sin errores, `nest build` correcto.
- Web: `tsc` sin errores, `eslint` 0 errores (4 avisos en archivos que no tocó esta tarea en esos puntos), `next build` correcto.
- Playwright de la ficha y el embudo en los cinco anchos: todo pasa salvo 4 pruebas de `embudo.spec.ts` (líneas 459, 721, 780, 800) en los tres anchos de computador. Fallan igual sin este cambio (comprobado en 1366).
- La suite completa de Playwright (4780 pruebas, una a la vez) **no se corrió entera**. En el tramo corrido fallaron 3 de archivar chats (`archivar-y-eliminar.spec.ts:25` y `:50`, `archivar.spec.ts:19`), que también fallan sin este cambio.
- No verificado: el teclado de iPhone sobre la ventana que sube desde abajo, en un aparato real.

- 2026-12-14: se resolvió dos veces un conflicto en `decisions.md` al juntar `desarrollo`. Después: `tsc` y `next build` correctos; ficha en 375 y 1366, 17 de 17 cada una. `ficha-y-menu.spec.ts:109` falló en una base de pruebas reutilizada y pasa en una base limpia (14 de 14 en 1366 y 1440).

## Next
La persona revisa y fusiona el PR 273.
