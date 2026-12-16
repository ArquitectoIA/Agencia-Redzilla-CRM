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
- [ ] `nombre-del-asesor`: el botón «Enviar» coincidía también con «Reenviar este mensaje» → nombre exacto.
- [ ] `secciones-de-filtros` (375): «Sin responder» está ahora también en la fila de atajos del celular → se busca dentro de la sección Atención.
- [ ] `fila-lista` (375): la fila 2 mostraba «Borrador:» porque otra prueba dejó un texto escrito → la prueba pone sin borrador esas filas.
- [ ] `etiquetas-del-sistema` (375): «Etiquetas» ya no está en el menú ⋮ del chat, es un icono de la franja → se pulsa ese botón.
- [ ] `filtros:44` (1366): la Bandeja abre sola el primer chat; la prueba hacía clic antes y «atrás» salía de la app → espera esa apertura y el chat exacto de Carlos.
- [ ] `embudo:459` y `:800` (1366): el clic en la esquina de `main` caía en su curva redondeada, donde hay otro elemento → se hace más adentro.
- [ ] `embudo:721` (1366): los paneles se deslizan al abrir y se medía antes de terminar → se espera a que el ancho se estabilice.
- [ ] `embudo:780` (1366): el diseño es `min(700px, 50vw)` (683 px a 1366) y la prueba pedía 700 → se mide contra lo que el diseño pide.
- [ ] Prueba, tipos y lint limpios; sin cambios en la pantalla.

## Evidence

## Next
Repetir las pruebas, anotar la evidencia y abrir el PR con base `desarrollo`.
