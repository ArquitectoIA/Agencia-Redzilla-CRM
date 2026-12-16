---
author: RedzyMaster
branch: fix/8-pruebas-pantalla
status: in-progress
---
# Arreglar 8 pruebas de pantalla que ya fallaban en `desarrollo`

## Intent
Esas pruebas dejaron de avisar de algo útil: la pantalla cambió con otras tareas y ellas se quedaron con lo viejo.
Se corrigen las pruebas; la pantalla no cambia. Se suma `filtros.spec.ts:44`, que falla a veces.

## Scope
Dentro: archivos de `frontend/e2e/` de las 9 pruebas.
Fuera: cualquier cambio en `frontend/src` o `backend`; otras pruebas.

## Checklist (qué falla, por qué, y cómo se arregla)
- [x] `nombre-del-asesor`: el botón «Enviar» coincidía también con «Reenviar este mensaje» → nombre exacto.
- [x] `secciones-de-filtros` (375): «Sin responder» está ahora también en la fila de atajos del celular → se busca dentro de la sección Atención.
- [x] `fila-lista` (375): la fila 2 mostraba «Borrador:» porque otra prueba dejó un texto escrito → la prueba pone sin borrador esas filas.
- [x] `etiquetas-del-sistema` (375): «Etiquetas» ya no está en el menú ⋮ del chat, es un icono de la franja → se pulsa ese botón.
- [x] `filtros:44` (1366): la Bandeja abre sola el primer chat; la prueba hacía clic antes y «atrás» salía de la app → espera esa apertura y el chat exacto de Carlos.
- [x] `embudo:459` y `:800` (1366): el clic en la esquina de `main` caía en su curva redondeada, donde hay otro elemento → se hace más adentro.
- [x] `embudo:721` (1366): los paneles se deslizan al abrir y se medía antes de terminar → se espera a que el ancho se estabilice.
- [x] `embudo:780` (1366): el diseño es `min(700px, 50vw)` (683 px a 1366) y la prueba pedía 700 → se mide contra lo que el diseño pide.
- [x] Prueba, tipos y lint limpios; sin cambios en la pantalla.

## Evidence
Entorno propio: base `redzy_e2e_p8`, Redis `/4`, API 4204, web 3204, sobre `origin/desarrollo` (67e3bf8).
- Antes: las 9 fallaban (6 a 1366 px, 3 a 375 px).
- Después: las 9 pasan; `filtros:44` 8 de 8 en cada ancho; el ancho del chat 5 de 5.
- Archivos completos de las seis pruebas a 1366 y 375: 174 pasan, 34 omitidas (de un solo ancho), 0 fallan.
- `tsc` sin errores; `eslint` 0 errores y 5 avisos que ya estaban. `frontend/src` y `backend` sin cambios, así que sus pruebas y su build no se repitieron.
- Riesgo (`rsc risk`): nivel 1. Revisor independiente: sin hallazgos graves. Aceptó el piso del ancho con ajuste a `-1` px (aplicado), y notó que `draft: null` tapa que `nombre-del-asesor` deja un borrador escrito; `borrador.spec.ts` ya prueba que «Borrador:» aparece.
- No ejecutado: la batería completa de Playwright.

## Next
Revisar y fusionar el PR hacia `desarrollo`.
