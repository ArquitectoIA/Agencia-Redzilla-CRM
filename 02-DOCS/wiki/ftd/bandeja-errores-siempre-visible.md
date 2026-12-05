---
author: RedzyMaster
branch: feat/bandeja-errores-siempre
status: in-progress
---

# Bandeja: el bloque «Errores recientes» se ve siempre

## Intent
El bloque «Errores recientes» de la ficha se escondía cuando el chat no tenía errores. La persona abrió un chat sano, no lo vio y creyó que el cambio no estaba desplegado. Ahora el bloque está siempre; sin errores dice «Sin errores recientes».

## Scope
- Solo `contact-sidebar.tsx`: el bloque se pinta siempre. Con errores, igual que antes. Sin errores, texto «Sin errores recientes» y el icono en gris (no en rojo).
- Prueba en pantalla actualizada: sin errores el bloque está y dice «Sin errores recientes».
- Fuera: registrar lo que manda Meta para el video pesado que no llega (siguiente rama), cualquier cambio del servidor.

## Checklist
- [x] Prueba cambiada primero y vista fallar contra el código viejo
- [x] Bloque siempre visible en `contact-sidebar.tsx`
- [x] Controles: tsc, eslint, e2e de la ficha en 5 anchos
- [x] Revisión independiente (nivel 1): hallazgo medio aceptado y corregido (mientras cargan los mensajes decía «Sin errores» sin saberlo: ahora «Cargando…», y si fallan «No se pudieron cargar los mensajes», con prueba nueva). Aceptados sin cambio: `aria-expanded` del bloque plegable ya existía antes
- [ ] PR con base `desarrollo`

## Evidence
- `errores-ficha.spec.ts` «sin errores…»: falló con el código viejo (1 failed en 1440) y pasa con el cambio.
- `errores-ficha`, `ficha-y-menu` y `errores-de-la-conversacion` en los 5 anchos: 89 pasan, 36 saltadas (las de ficha que no aplican en móvil). `tsc` limpio. `eslint`: 0 errores (1 aviso viejo de `<img>`).
- Riesgo: `rsc risk` → nivel 1 (un revisor).

- Prueba nueva «mientras los mensajes cargan…»: pasa en los 5 anchos (15 pruebas del archivo en verde); `tsc` limpio.

## Next
Resultado del revisor, commit y PR con base `desarrollo`. Después: registrar lo que manda Meta con el video pesado.
