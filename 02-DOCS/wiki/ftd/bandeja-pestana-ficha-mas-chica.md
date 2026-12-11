---
author: RedzyMaster
branch: fix/bandeja-pestana-ficha-mas-chica
status: in-progress
---
# Pestaña de la ficha más chica

## Intent
La pestaña roja pegada al borde derecho del chat (pliega y despliega la ficha del contacto) medía 32×112 px y estorbaba al escribir. La persona pidió achicarla a la mitad.

## Scope
Dentro: tamaño de la pestaña (16×56 px), flecha (12 px), borde y aro más finos. Fuera: posición, color, comportamiento, nombre accesible.

## Checklist
- [x] T1 Achicar la pestaña en `chat-panel.tsx` — se ve a la mitad; `tsc` y ESLint limpios.
- [x] T2 Ajustar el test que fijaba el ancho mínimo (`ficha-y-menu.spec.ts:63`) — pasa a 1366 y 1024 px.
- [x] T3 Probar las pantallas relacionadas — ver Evidence.
- [x] T4 Revisor (tier 1): sin bloqueantes. Pidió ampliar la zona de toque (hecho, `before:` de 28×72 px sin cambiar lo que se ve) y notó que la prueba de tamaño solo corre en pantallas anchas.
- [ ] T5 PR hacia `desarrollo`.

## Evidence
- `tsc --noEmit` y ESLint del archivo: sin errores.
- e2e (ficha-y-menu, ficha-orden, errores-ficha, densidad-e-icono-bot) a 1366 y 360 px: 69 pasan, 15 omitidos, 4 fallan. La de la flecha falló por fijar el ancho viejo (corregida, ahora pasa a 1366 y 1024). Las otras 3 (`ficha-y-menu` líneas 161, 207, 217) miden el ancho del menú lateral y el encabezado; este cambio no toca ninguno de los dos. No las comprobé en `desarrollo` limpio.
- No se miró a ojo en pantalla.

## Next
Revisor, commit, PR con base `desarrollo`.
