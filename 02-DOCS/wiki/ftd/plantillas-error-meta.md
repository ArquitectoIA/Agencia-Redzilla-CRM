---
author: CCRC-98
branch: fix/plantillas-error-meta
status: active
---

# Meta responde «Invalid parameter» al traer las plantillas

## Intent
Que «Actualizar plantillas» traiga la lista y que, si Meta rechaza la consulta, se lea el porqué.

## Scope
La consulta de la lista (sin `fields`) y el texto del error. Fuera: envío y pantallas.

## Checklist
- [x] Prueba que falla antes del cambio y pasa después
- [x] Revisión de un lector independiente (riesgo nivel 1): sin hallazgos que bloqueen; dos detalles corregidos (código en el registro; texto en una línea y acotado)
- [ ] Unir a `desarrollo`, desplegar y actualizar plantillas contra Meta

## Evidence (2026-12-03)
- Fallo real en el servidor tras desplegar la PR 57: «Meta no entregó las plantillas: Invalid parameter».
- Causa **no confirmada**: Meta no dio detalle y su documentación no dice qué produce ese error en esta consulta.
- Que los campos por defecto incluyen `parameter_format` y `components` sale de la guía de Meta; no visto contra la cuenta real.

- Controles sobre la versión final: unidad 667/667, lint y build limpios, servidor con base 145/145. La web no cambia.

## Next
Prueba real: actualizar, enviar `hello_world` y una plantilla con un dato.
