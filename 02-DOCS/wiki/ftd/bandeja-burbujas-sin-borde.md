---
author: RedzyMaster
branch: feat/bandeja-burbujas-sin-borde
status: in-progress
---
# Burbujas con punta, filas sin borde y scroll fino

## Intent
Pedido de la persona con 4 imágenes: (1) quitar el marco de color de las filas de la lista; (2) burbujas con punta como WhatsApp, hacia un lado si habla el cliente y hacia el otro si habla el equipo; (3) fila elegida o recorrida redondeada y sutil, sin borde de color, conservando el verde; (4) scroll del chat más delgado.

## Scope
Dentro: `conversation-item.tsx`, `message-bubble.tsx`, `chat-panel.tsx` (clase del scroll) y `globals.css` (`.scroll-fino`). Fuera: colores, etiquetas de fecha, pestaña de la ficha.

## Checklist
- [x] T1 Filas sin anillo ni barra lateral, redondeadas (`rounded-xl`), elegida en `bg-success/15`.
- [x] T2 Punta en las burbujas (`before:` con `clip-path`), izquierda entrante, derecha saliente.
- [x] T3 Scroll del chat de 5 px, transparente (con respaldo para Firefox).
- [x] T4 Revisor tier 1: sin bloqueantes.
- [ ] T5 PR hacia `desarrollo`.

## Evidence
- `tsc --noEmit` y ESLint de los 3 archivos: sin errores.
- Captura real del chat a 1366 px: se ven las puntas, las filas redondeadas sin marco y el scroll fino.
- e2e relacionados (1366 y 360 px): 66 pasan, 5 fallan. 4 son `fila-lista` (esperan el prefijo «IA:» pero la base de prueba tiene un borrador en ese chat; dato, no estilo) y 1 es un cierre del proceso de pruebas por falta de recursos. Docker se apagó y no pude repetirlas. Sin comprobar en `desarrollo` limpio.
- No se miró el modo oscuro.

## Next
PR con base `desarrollo`. Notas del revisor, sin bloqueo: la fila elegida solo se distingue por el fondo (más el `aria-current`); todas las burbujas seguidas llevan punta (WhatsApp solo la primera del grupo).
