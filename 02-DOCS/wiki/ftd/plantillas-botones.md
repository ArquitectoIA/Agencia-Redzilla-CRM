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
- [x] Controles: unidad 719/719, servidor con base 145/145, navegador de plantillas y documentos en 1366 y 360, lint y build limpios
- [x] Revisión independiente (riesgo nivel 1): sin fallos de datos. Corregido: contraste de los botones en tema oscuro y botones en el mensaje provisional
- [x] Unir a `desarrollo` (PR 73), desplegar y comprobar con una plantilla real

## Evidence
- 2026-12-03, prueba real de las plantillas (parte 1), informada por la persona responsable: con el ID de la cuenta de mensajes 2333366284060313, «Actualizar plantillas» funcionó y se envió una plantilla. Después creó en Meta una con dato y botón, la envió y le llegó al celular con el botón. En la Bandeja no se veía el botón: de ahí este cambio.
- 2026-12-04, informado por la persona responsable: el toque del botón «Recibido» en el celular sí apareció en la Bandeja.
- 2026-12-03, tras unir `desarrollo` (PR 68 y 72): unidad 744/745, servidor con base 145/145, migraciones sin diferencias, lint y build limpios, navegador de plantillas, documentos y bloquear 46/46. La que falla es `inbox.service.bloquear.spec` (contadores): `resolutionHours` consulta `prisma.account` y la prueba no lo simula; viene de la unión de las dos PR en `desarrollo`, no de esta rama.
