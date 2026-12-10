---
author: RedzyMaster
branch: feat/embudo-sin-ultimo-mensaje
status: done
merged: 2026-12-10
pr: #221
---

# Bandeja: columna de filtros con secciones que se abren y se cierran

Lane: FTD. Rama: `feat/bandeja-columna-secciones` (sale de `desarrollo`; base del PR: `desarrollo`).

## Intención
La persona responsable pidió ponerle jerarquía a la columna: «Todas» primero y siempre abierta; luego Canales, Asesores, Atención, Reparto y Etiquetas; y al final una categoría con Archivadas, Bloqueados y Favoritos, todas como filas iguales a las demás (sin flechas). Los números van en círculo negro con la cifra en blanco. Cada sección empieza abierta, se puede cerrar y abrir, y se recuerda por persona. Sin mini-scroll por sección: la columna ya tiene su scroll.

## Qué cambia
- Orden: **Todas** (sin título, nunca se cierra) · **Canales y números** · **Asesores** · **Atención** · **Reparto** · **Etiquetas** · **Otros** (Favoritos, Archivadas, Bloqueados).
- Cada título abre y cierra su sección (flecha a la derecha). Cerrada con algo marcado, muestra cuántos hay marcados; abierta con algo marcado, ofrece «Quitar».
- Lo cerrado se recuerda por persona en el navegador (`redzy:filtros-cerrados:<id de la persona>`), también al recargar y al volver.
- Archivadas y Bloqueados ya no llevan flecha: son filas como las otras, con su número.
- Números: círculo negro con la cifra en blanco; rojo en «Vencidas»; en el filtro activo, del color de la marca.

## Alcance
`panel-de-filtros.tsx`, `panel-de-filtros-base.tsx` (la fila, el número y la sección que se abre y se cierra), `secciones-de-filtros.tsx` y las pruebas de filtros. Fuera: el desplegable de etiquetas de otra persona (`barra-de-listas.tsx`).

## A saber
- Se recuerda en el navegador de cada persona; si cambia de computador, vuelven a empezar abiertas.
- «Favoritos» pasó de estar bajo «Todas» a la sección «Otros».

## Checklist
- [x] tsc y lint limpios
- [x] Captura real a 1440 px
- [x] Pruebas nuevas `secciones-de-filtros.spec.ts`; adaptadas las de filtros, etiquetas, canales y favoritos
- [ ] Pruebas en 1440, 1024 y 390 px
- [ ] PR con base `desarrollo`

## Next
Fusionado en desarrollo el 2026-12-10 (1f4f212).
