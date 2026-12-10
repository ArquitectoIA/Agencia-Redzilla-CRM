---
author: RedzyMaster
branch: feat/embudo-sin-ultimo-mensaje
status: done
merged: 2026-12-10
pr: #221
---

# Bandeja: menú ⋮ en el encabezado del chat

Estado: en curso · Rama: `feat/bandeja-menu-del-encabezado` · Base del PR: `desarrollo` · Carril: FTD

## Intención
Pedido de la persona responsable al ver el encabezado nuevo: quitar la campana, y poner un botón de tres puntos (⋮) cuyo menú sea **el mismo** que el de la fila de la lista. Además, quitar el icono grande de «@» de la pastilla del usuario de WhatsApp, porque se confundía con la «@» del texto.

## Decisiones
- El menú vive en un solo sitio (`menu-del-chat.tsx`) y lo usan la fila y el encabezado: no pueden desfasarse.
- En el encabezado el menú no trae «Archivar chat»: el botón rojo «Archivar» ya está a la vista, al lado. Lo demás es idéntico.
- Lo que decía la campana (silenciado, favorito) pasa a iconos pequeños junto al nombre (`role="img"`: «Chat silenciado», «Chat en favoritos»).
- Etiquetas, asignado, plazo y Archivar no se tocan (las etiquetas las está trabajando otra persona).
- El ⋮ no aparece para el rol de solo lectura.

## Alcance
- `components/menu-del-chat.tsx` (nuevo): menú y ventanas (silenciar a medida, bloquear, vaciar, eliminar, etiquetas, recordatorio).
- `components/conversation-item.tsx`: usa el componente compartido (−290 líneas).
- `components/chat-panel.tsx`: quita la campana, añade ⋮ e iconos junto al nombre.
- `components/datos-del-cliente.tsx`: la pastilla de usuario sin icono.
- Fuera: el botón «Etiquetas» del encabezado.

## Checklist
- [x] Fila y encabezado compilan y pasan lint
- [x] Pruebas nuevas (`menu-del-encabezado.spec.ts`) y adaptadas (`silenciar-favoritos`, `encabezado-del-chat`)
- [x] Escritorio 1440, 1366 y 1024; móvil 390 y 360 (ficha-y-menu incluida)
- [x] Mutantes: «Archivar chat» reaparece en el ⋮ → detectado; icono de vuelta en el usuario → detectado
- [x] Captura real del encabezado
- [ ] Revisión independiente
- [ ] PR con base `desarrollo`

## Notas de prueba
- El submenú «Silenciar notificaciones» abre hacia la izquierda en el encabezado; las pruebas llegan a él moviendo el ratón paso a paso (el salto instantáneo de Playwright lo cierra).
- En móvil la fila se abre con pulsación larga, así que la comparación fila↔encabezado solo corre en pantallas anchas.

## Next
Fusionado en desarrollo el 2026-12-10 (1f4f212).
