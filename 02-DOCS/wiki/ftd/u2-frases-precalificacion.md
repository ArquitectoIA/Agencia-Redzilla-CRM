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
- [x] Servidor: la cita solo se guarda si está en un mensaje del cliente (Vitest).
- [x] Servidor: la IA de prueba ignora el contexto; resumen y respuesta sin texto interno (Vitest).
- [x] Migración: limpia citas, resúmenes y notas de paso a asesor (e2e en base limpia).
- [x] Fichas: sin «» vacías ni texto interno, legibles a 375 y 1366 px (Playwright).
- [x] Controles de la constitución y revisión.

## Evidence
- 2026-12-14 · Backend: `vitest run` 2874/2874; `oxlint` sale 0; `nest build` limpio. Las pruebas nuevas fallaban antes del arreglo (11 de 12).
- Base limpia `redzy_e2e_u2_limpia`: migraciones aplicadas y e2e `ia-*` 86/86. e2e completo: 547/550; los 3 fallos (difusiones y avisos) se repiten sin el cambio en la IA.
- Frontend: `eslint` 0 errores (5 avisos que ya estaban), `tsc` limpio, `pnpm build` limpio. Playwright `precalificacion-frases` 12/12 en los seis anchos (sin el arreglo fallaba); fichas y sugerencias de IA relacionadas: 75 pasan, 17 omitidas. La batería completa de pantalla no se corrió.
- Mensaje simulado de punta a punta: la ficha quedó con las palabras del cliente.
- Revisión (tres revisores): corregidos el congelamiento por un mensaje enorme, el borrado de más ante una mención suelta de la marca, el motivo de paso a asesor, las comillas a medias y los huecos de pruebas. Queda: los eventos ya guardados de paso a asesor conservan su resumen (ninguna pantalla los lee).

## Next
La persona responsable revisa y fusiona el PR; después avisa a Juan Pablo (D4).
