---
author: CCRC-98
branch: feat/plantillas-botones
status: active
---

# Ver en la Bandeja los botones de una plantilla enviada

## Intent
Que el chat muestre lo mismo que le llega al cliente.

## Scope
Guardar los nombres de los botones en el mensaje (`payload`) y mostrarlos bajo la burbuja, solo como información. Sin cambios en la base de datos. Los mensajes ya enviados no cambian.

## Checklist
- [x] Pruebas que fallan antes y pasan después (servidor)
- [ ] Controles y prueba de navegador
- [ ] Revisión independiente
- [ ] Unir a `desarrollo`, desplegar y comprobar con una plantilla real

## Evidence
- 2026-12-03, prueba real de las plantillas (parte 1), informada por la persona responsable: con el ID de la cuenta de mensajes 2333366284060313, «Actualizar plantillas» funcionó y se envió una plantilla. Después creó en Meta una con dato y botón, la envió y le llegó al celular con el botón. En la Bandeja no se veía el botón: de ahí este cambio.
- No confirmado todavía: que el toque del botón en el celular aparezca en la Bandeja.
