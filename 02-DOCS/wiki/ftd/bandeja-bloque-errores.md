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
- [x] Función pura `erroresDeLaConversacion` con prueba (falla primero)
- [x] e2e: la ficha muestra el bloque «Errores» con el motivo, y ya no tiene el bloque «Etiquetas»
- [x] Bloque «Errores» en `contact-sidebar.tsx`; quitar «Etiquetas» y lo que quede sin uso
- [x] Pruebas viejas que tocaban el bloque «Etiquetas» al día
- [x] Controles: tsc, eslint, e2e en varios anchos
- [x] Revisión independiente: sin defectos graves; aceptados: el título pasa a «Errores recientes» (solo cuenta los últimos 60 mensajes cargados, no un total), comentario viejo corregido y la prueba «sin errores» espera a que carguen los mensajes. Anotado: el observador ya no ve las etiquetas de la persona en la ficha (no podía cambiarlas)
- [ ] PR con base `desarrollo`

## Evidence
- Pruebas nuevas: `errores-de-la-conversacion.spec.ts` (5, función pura) y `errores-ficha.spec.ts` (2, en pantalla) fallaron antes con el esqueleto/sin el bloque; ahora 35 pasan en 1440, 1366, 1024, 390 y 360. `tsc` y `eslint` limpios.
- Pruebas existentes que usan la ficha o «Etiquetas» en 1440 y 390: 120 pasan, 18 saltadas; la única que fallaba (`ficha-y-menu`, comprobaba las etiquetas en la ficha) se actualizó y pasa en los 5 anchos (54).
- Riesgo: `rsc risk` → nivel 1 (un revisor).

## Next
PR abierto con base `desarrollo`; la persona lo fusiona, borra la rama y avisa. Después: actualizar `desarrollo`. Pendiente aparte: el video pesado del cliente que no llega (registrar lo que manda Meta).
