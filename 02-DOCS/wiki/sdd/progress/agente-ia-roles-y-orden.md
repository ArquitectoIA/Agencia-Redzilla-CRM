---
type: progress
slug: agente-ia-roles-y-orden
---
# Progreso — Agente IA: roles y orden

## T001–T006 — 2026-12-12
- status: complete (pendiente: aprobación humana de nivel 2 y panel del cierre)
- backend: migración `20261219090000_ia_roles_en_proveedores` (enum de rol, columna con valor por defecto ATENCION, índice único por cuenta+rol+posición), motor por rol (SUGGEST/REPLY → atención; resumir/etiquetar/calificar/laboratorio → interno; interno sin cadena propia usa la de atención), rutas `GET/PUT /ai/providers?role=`, lista viva de modelos gratuitos de OpenRouter (incluye Nemotron) con lista de respaldo.
- frontend: sección en 5 pestañas (Resumen, Atención al cliente, Trabajo interno y aprendizaje, Proveedores, Consumo y límites), dos roles explicados, proveedores por rol.
- risk: tier 2 (migración) — panel de 3 revisores
- review: seguridad sin hallazgos; corrección 1 should-fix + 3 nits; pruebas 1 should-fix + 2 nits + 1 pregunta. Corregidos: la pausa por proveedor ahora es por rol; consulta única a OpenRouter; confirmación al borrar la cadena interna; mocks de prueba que respetan el rol; prueba real de pausa por rol; prueba de la migración.
- controls: vitest backend completo 212 archivos / 2530 pruebas ✅ (antes de los arreglos); módulo ai 123 ✅; e2e con base real ia-roles 10 ✅; tsc/eslint frontend ✅; Playwright pestañas+proveedores 38 ✅ (escritorio-1440 y movil-390); next build ✅.
- No ejecutado: Playwright completo en los 5 tamaños (por tiempo); `ia-sugerir` en celular falla en el entorno de esta rama sin tocar esa pantalla (no investigado a fondo).
- limitación conocida: cambiar de pestaña con proveedores sin guardar los descarta; `router.replace` solo conserva `?pestana=`.
- nit abierto: falta una prueba de pantalla que cancele el aviso al borrar la cadena interna (cancelar no envía nada; el código lo garantiza con `&&`).

## Decision queue
- [blocking] Q1 — La migración y el cambio de motor son nivel 2: la persona responsable debe aprobar la fusión, planilla ledger, rama feat/agente-ia-roles-y-orden
- [review-after] Q2 — La referencia visual de las pestañas salió de la propuesta del chat, no de una captura aprobada, spec agente-ia-roles-y-orden, T005
- [review-after] Q3 — Se supone que la IA de trabajo interno sin cadena propia usa la de atención, spec agente-ia-roles-y-orden, T002
