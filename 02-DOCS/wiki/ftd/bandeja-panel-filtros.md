---
author: RedzyMaster
branch: feat/bandeja-panel-filtros
status: in-progress
---

# Panel «Filtrando por» en la Bandeja

## Intent
Los filtros de la Bandeja estaban repartidos (fichas, «Más», un botón de etiquetas, Archivadas, Bloqueados). La persona responsable eligió la **opción A** de la maqueta: una sola fila que dice qué filtro está activo y que se abre en una lista ordenada. Etiquetas sigue siendo un desplegable.

## Scope
- Dentro: fila «Filtrando por: <vista> <cantidad>» que abre un panel con dos grupos, **Atención** (Sin responder, No leídas, Requiere asesor, Vencidas) y **Reparto** (Asignadas a mí, Sin asignar, Con la IA, Todas), iconos y números; debajo, Favoritos y Etiquetas (el desplegable de siempre, varias a la vez) y, aparte, Archivadas y Bloqueados con su burbuja. Elegir una vista cierra el panel; Escape y tocar fuera también. Si hay una etiqueta o Favoritos activos, la fila lo muestra aunque el panel esté cerrado. El asesor ve solo sus cinco vistas.
- Fuera: el embudo de canal y responsable, el orden, la densidad, las vistas guardadas, la búsqueda y la lógica de filtros (sin cambios en el servidor ni en las direcciones).

## Checklist
- [x] Pruebas de pantalla nuevas (`e2e/panel-de-filtros.spec.ts`): cerrado al inicio, orden y grupos del gerente y del asesor, vista activa marcada, elegir cierra y queda en la dirección, Escape, cantidades, Archivadas/Bloqueados, etiquetas dentro del panel, sin desplazamiento lateral. Evidencia: 20 de 20 en escritorio-1366 y movil-360.
- [x] Componente `panel-de-filtros.tsx`, grupos en `lib/filters.ts`, `BarraDeListas` con variante «en panel»; se retiran las fichas y «Más».
- [x] Pruebas anteriores adaptadas al nuevo recorrido (abrir el panel primero): filtros, listas-etiquetas, silenciar-favoritos, archivar, archivar-y-eliminar, bloquear-contacto, requiere-asesor, fila-menu, lote-pantalla.
- [ ] Corrida de esas pruebas completa en escritorio y celular.
- [ ] Revisión visual con capturas.
- [ ] Revisión de un revisor independiente (nivel 1).

## Evidence
`tsc` y `eslint` limpios en lo tocado. Las pruebas nuevas se escribieron antes que el componente, pero no se corrieron en rojo contra la pantalla anterior.

## Next
Terminar la corrida, revisar capturas y abrir la PR con base `desarrollo`.
