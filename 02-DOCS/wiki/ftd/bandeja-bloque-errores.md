---
author: RedzyMaster
branch: feat/bandeja-bloque-errores
status: in-progress
---

# Bandeja: bloque «Errores» en la ficha y fuera el bloque «Etiquetas»

## Intent
Cuando un mensaje falla (por ejemplo un audio con «Media upload error») el motivo solo se ve debajo de la burbuja, perdido entre el chat. La persona pidió un bloque en la barra de la derecha (la ficha), como Resumen o Origen, que junte los errores y muestre el motivo. Y pidió quitar el bloque «Etiquetas» de esa barra: no le es útil (las etiquetas se siguen manejando desde el botón «Etiquetas» del chat y desde la lista).

## Scope
- Bloque nuevo «Errores» en la ficha, solo cuando el chat tiene errores. Lista, del más nuevo al más viejo: los mensajes enviados que fallaron (con el motivo guardado) y los mensajes recibidos que Meta marcó como «no compatibles» (con el aviso de Meta). Cada uno con su hora.
- Se quita el bloque «Etiquetas» de la ficha.
- Sin tabla nueva ni cambios en el servidor: los mensajes fallidos ya guardan su error.
- Fuera: el video pesado del cliente que **no llega** (no hay mensaje que mostrar; queda por investigar qué manda Meta), un registro histórico de errores, ir al mensaje al tocar el error.

## Checklist
- [ ] Función pura `erroresDeLaConversacion` con prueba (falla primero)
- [ ] e2e: la ficha muestra el bloque «Errores» con el motivo, y ya no tiene el bloque «Etiquetas»
- [ ] Bloque «Errores» en `contact-sidebar.tsx`; quitar «Etiquetas» y lo que quede sin uso
- [ ] Pruebas viejas que tocaban el bloque «Etiquetas» al día
- [ ] Controles: tsc, eslint, e2e en varios anchos
- [ ] Revisión y PR con base `desarrollo`

## Evidence

## Next
Escribir las pruebas que fallan.
