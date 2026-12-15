---
author: RedzyMaster
branch: fix/u2-frases-precalificacion
status: in-progress
---
# U2 · Precalificación con frases reales

## Intent
La ficha del contacto mostraba como frase del cliente el texto interno «[Contexto del CRM]…». Solo debe mostrar lo que el cliente dijo.

## Scope
- Dentro: validar cada cita contra los mensajes entrantes, quitar el texto interno de lo que devuelve la IA, corregir la IA de prueba, ocultar citas vacías en las dos fichas y limpiar lo ya guardado (migración, aprobada por la persona responsable el 2026-12-14).
- Fuera: cambiar proveedores o el prompt (tarea D4). No se detectan citas viejas inventadas que no tengan texto interno.
- Regla: una cita vacía no pisa una buena si la respuesta es la misma; si la respuesta cambia, la cita vieja no se arrastra.

## Checklist
- [ ] Servidor: la cita solo se guarda si está en un mensaje del cliente (Vitest).
- [ ] Servidor: la IA de prueba ignora el contexto; resumen y respuesta sin texto interno (Vitest).
- [ ] Migración: limpia citas, resúmenes y notas de paso a asesor (e2e en base limpia).
- [ ] Fichas: sin «» vacías ni texto interno, legibles a 375 y 1366 px (Playwright).
- [ ] Controles de la constitución y revisión.

## Evidence

## Next
Escribir las pruebas del servidor.
