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
- [x] Corrida de esas pruebas completa en escritorio-1366 y movil-360: 147 pasan, 3 omitidas (ya lo estaban).
- [x] Revisión visual con capturas reales en escritorio y celular.
- [x] Revisión de un revisor independiente (nivel 1). Aceptado y corregido con prueba en rojo primero: el foco se perdía al cerrar; Escape con el menú de etiquetas abierto cerraba también el panel; `aria-controls` apuntaba a un panel inexistente; la prueba de desplazamiento lateral medía el elemento equivocado (ahora mide el panel a 360 px). Añadidas pruebas de tocar fuera, Escape con menú y foco. No aceptado: Favoritos/«Todas» no cierran el panel (menor; la fila ya muestra la lista activa). El revisor no pudo ejecutar nada: leyó código y pruebas.

## Evidence
`tsc` y `eslint` limpios en lo tocado. Las pruebas nuevas se escribieron antes que el componente, pero no se corrieron en rojo contra la pantalla anterior; las de la revisión sí se vieron en rojo (3) y luego en verde.

## Next
Que la persona fusione la PR (base `desarrollo`). **Rediseño a columna fija (pedido de la persona, subido sin la batería completa limpia):** desde 1280 px los filtros son una columna a la izquierda (`ColumnaDeFiltros`, 208 px) y el menú oscuro de la app va siempre recortado a iconos dentro de la Bandeja (`sidebar.tsx`: `preferido ?? pathname.startsWith("/bandeja")`); por debajo de 1280 px sigue el desplegable «Filtrando por». Evidencia: 42 pruebas de `panel-de-filtros.spec` pasan (escritorio-1366, escritorio-1024, movil-360) y captura a 1366 px; `tsc` y `eslint` limpios. **No verificado:** la tanda grande (453 pruebas) se paró a mitad con muchos fallos porque la base de pruebas quedó sin los chats Laura Gómez y Carlos Andrés Pérez (pruebas que archivan/bloquean y se interrumpen); no se pudo separar qué fallo es de este cambio. Sin confirmar: `ficha-orden` y `densidad-e-icono-bot` a 1024 px, y `anadir-contacto:43` (manita), que se cree ajena. Con la ficha abierta a 1366 px el chat queda en ~390 px; posible mejora: columna plegable.

## Ajuste posterior (PR de iconos llamativos)
Pedido de la persona: iconos más llamativos y menú oscuro SIEMPRE en iconos en la Bandeja. Hecho: cada filtro lleva su ícono en un recuadro de color (el activo va en rojo sólido), filas más altas, título «Filtros» más grande; en la Bandeja el menú de la app ignora la preferencia guardada y se quita el botón de expandir. Evidencia: 42 pruebas de `panel-de-filtros.spec` pasan (1366, 1024, 360), incluida una nueva con preferencia «expandido»; `ficha-orden` y `densidad-e-icono-bot` pasan 46 de 46 (1024 y 1366); `tsc`/`eslint` limpios; captura a 1366 px revisada. Sigue sin correrse la batería completa de toda la aplicación. Nota: otras pruebas ajenas (p. ej. `busqueda-mensajes`, `eliminar-contactos`) aún buscan el texto viejo del buscador «Buscar por nombre»; viene de otra PR y no se tocó.

Corrección: el botón de expandir/contraer NO se quita en la Bandeja. El menú arranca siempre en íconos; el botón lo expande solo mientras la persona sigue en la Bandeja (no guarda la preferencia) y al volver a entrar vuelve a íconos. Prueba actualizada; 42 pasan, tsc/eslint limpios.

## Cabecera de la lista (PR de «Filtrar»)
Pedido de la persona: quitar el título «Bandeja» de arriba y dejar el filtro como botón con su texto «Filtrar», igual que «Elegir», con la tuerca de configuración también en botón con borde. Hecho: el título queda solo para lectores de pantalla (`sr-only`), «Filtrar» y «Elegir» y la tuerca van a la izquierda y «Añadir» a la derecha. Evidencia: `tsc` y `eslint` limpios; el nombre accesible «Filtros» no cambió. **No verificado en pantalla ni con pruebas e2e:** Docker (la base de pruebas) estaba apagado; ancho calculado a mano (~300 px de 328 disponibles a 360 px).
