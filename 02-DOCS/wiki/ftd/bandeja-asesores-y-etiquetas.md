---
author: RedzyMaster
branch: feat/embudo-sin-ultimo-mensaje
status: done
merged: 2026-12-10
pr: #221
---

# Bandeja: asesores, etiquetas y canales en la columna de filtros

Lane: FTD. Rama: `feat/bandeja-asesores-y-etiquetas` (sale de `desarrollo`, base del PR: `desarrollo`).

## Intención
La persona responsable pidió que los asesores salgan del botón «Filtrar» de arriba y pasen a la columna de filtros, de primeros después de «Todas»; que las etiquetas sean una sección de la columna (las etiquetas que se van a filtrar), con «Favoritos» suelto, aparte; que en el hueco de arriba quede lo de las etiquetas (administración, no filtro); y que la columna sea más ancha y la lista de chats un poco más angosta.

## Qué cambia
- Columna, de arriba abajo: **Todas**, **Favoritos** (sueltos), **Asesores**, **Atención**, **Reparto**, **Etiquetas** (cada una con su color y cuántos chats tiene), **Canales y números**, y aparte Archivadas y Bloqueados.
- Asesores, etiquetas y canales se marcan de a varios; cada sección tiene «Quitar». El asesor (rol) no ve la sección de asesores.
- «Todas» vuelve al punto de partida: además de la vista, suelta asesores, etiquetas, favoritos y canales (la búsqueda se queda).
- El botón «Filtrar» de arriba desaparece. En su lugar, el botón **Etiquetas** (solo quien administra) abre «Administrar etiquetas» (crear, renombrar, colorear, borrar).
- Los canales pasan a la columna para no perder ese filtro.
- Columna de 224 a 272 px; la lista de chats pasa de 380 a 340 px (1280–1535 px) y de 440 a 400 px (desde 1536 px). En 1280–1535 px el botón «Añadir» queda solo con el ícono.
- En pantallas chicas el desplegable «Filtrando por» trae las mismas secciones.

## Alcance
`panel-de-filtros.tsx`, `panel-de-filtros-base.tsx` (nuevo), `secciones-de-filtros.tsx` (nuevo), `conversation-list.tsx`, y las pruebas. Se borra `menu-de-filtros.tsx` (ya sin uso).
Fuera: `barra-de-listas.tsx` (el desplegable de etiquetas de otra persona) queda sin uso pero **sin tocar** para no chocar con su trabajo; se puede borrar cuando ella lo termine.

## A saber
- «Nueva etiqueta» ahora se alcanza desde dentro de «Administrar etiquetas».
- La etiqueta por chat (la ventana «Etiquetas» del encabezado del chat) no cambia.

## Checklist
- [x] tsc limpio
- [x] Pruebas adaptadas: `panel-de-filtros`, `filtros-canales-asesores`, `listas-etiquetas`, `administrar-etiquetas`, `etiqueta-color-personalizado`, `silenciar-favoritos`
- [x] Captura real a 1440 px
- [ ] Pruebas en 1440, 1366, 1024, 390 y 360 px
- [ ] PR con base `desarrollo`

## Next
Fusionado en desarrollo el 2026-12-10 (1f4f212).
