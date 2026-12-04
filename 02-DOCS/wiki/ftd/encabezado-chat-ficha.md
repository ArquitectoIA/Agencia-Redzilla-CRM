---
author: RedzyMaster
branch: fix/encabezado-chat-ficha
status: in-progress
---

# Encabezado del chat: que no corte el nombre ni la cuenta

## Intent
La prueba «Encabezado del chat» (`ficha-y-menu`) fallaba: con la ficha abierta en pantallas de 1366 px el nombre del contacto o la línea de la cuenta se cortaban por 2 px. Venía de antes de la parte de sonido y favoritos.

## Scope
Solo el aire entre los botones del encabezado: de 12 px a 8 px entre 640 y 1535 px (igual que antes desde 1536 px). Sin cambios en botones, textos ni servidor.

## Checklist
- [x] Ver el fallo: `ficha-y-menu` falla en 1366 (2 px de sobra) y pasa en 1440, 1024, 390 y 360
- [x] Reducir el aire entre botones hasta 1536 px
- [x] La prueba pasa en los cinco anchos
- [x] Pruebas relacionadas (silenciar y favoritos, archivar, plazos del chat, atajos) en 1366 y 390
- [x] Revisión independiente: sin defectos; su única duda (si bastaba) la contesta la prueba
- [ ] PR con base `desarrollo`

## Evidence
- Antes: `playwright test e2e/ficha-y-menu.spec.ts` → 2 fallan en 1366 («no corta el nombre ni la cuenta», «tampoco con la ficha abierta»), `Received: 2`.
- Después: mismo comando en 1440, 1366, 1024, 390 y 360 → 49 pasan.
- Relacionadas: `silenciar-favoritos`, `archivar`, `plazos-chat`, `atajos-pantalla` en 1366 y 390 → 56 pasan. `tsc` y `eslint` limpios.
- Riesgo: `rsc risk` → tier 1 (un revisor).

## Next
PR abierto con base `desarrollo`; la persona lo fusiona y avisa. Después: actualizar `desarrollo` y borrar la rama.
