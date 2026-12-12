---
type: progress
slug: ia-aprende-de-verdad
---
# Progreso — La IA aprende de verdad

## T001–T006 — 2026-12-12
- status: construido; pendiente cierre (controles completos, panel de 3 revisores, aprobación humana de nivel 2)
- datos: migración `20261220090000_ia_lecciones` (tabla `AiLesson`, columna `AiSuggestion.correction`, valor `LESSONS` en `AiTask`); aditiva, no toca filas existentes. Aplicada y sin diferencias contra el esquema en la base de pruebas.
- backend: `AiLessonsService` (proponer, aprobar/editar/descartar/desactivar, tope de 20 lecciones y 2 000 caracteres, deduplicar, mejora antes/después, trabajo diario), lecciones activas dentro del prompt de la IA de atención (responder, sugerir y probar), `AgentService.correct`, rutas `GET/POST/PATCH /ai/lessons*`, `POST /ai/conversations/:id/correct`, mejora en `/ai/training`.
- frontend: tarjeta «Lecciones» en «Trabajo interno y aprendizaje», botón «Corregir» en la propuesta del chat, línea de mejora en «Entrenamiento».
- risk: tier 2 (migración) — panel de 3 revisores
- red/green: pruebas puras y de servicio escritas antes del código (rojo por función inexistente, luego verde); pruebas de pantalla escritas antes de los componentes (no se ejecutaron en rojo: los componentes no existían).
- controls: módulo `ai` 156 pruebas ✅; e2e base real ia-lecciones 9 ✅ + entrenamiento/roles/proveedores/esquema 57 ✅; tsc y eslint ✅; Playwright ia-lecciones + ia-corregir + pestañas + proveedores + entrenamiento + propuesta (escritorio-1440 y movil-390) ✅ tras limpiar un borrador que dejaba una prueba antigua.
- cierre: backend completo 2564 ✅ y 2 en rojo (difusiones/import-reader y notificaciones/web-push) que no toca este cambio; repetidas solas pasan 111 ✅ (fallo por carga en la corrida completa). `next build` ✅.
- No probado con un modelo real: que las lecciones propuestas sean buenas y que el acierto suba de verdad (solo con proveedor simulado).
- Fuera de esta entrega (decididas en la spec): interfaz de borrador a pantalla completa estilo WhatsApp, lecciones por canal o asesor, plantillas de lecciones.

## Decision queue
- [blocking] Q1 — La migración y las rutas nuevas son nivel 2: la persona responsable debe aprobar la fusión, ledger de revisión, rama feat/ia-aprende-de-verdad
- [review-after] Q2 — La referencia visual de la tarjeta «Lecciones» y del botón «Corregir» salió de la propuesta del chat, no de una captura aprobada, spec ia-aprende-de-verdad, T006
- [review-after] Q3 — Se supone que las lecciones entran como contexto adicional (tope 20 y 2 000 caracteres) y que solo dueño y administración aprueban, spec ia-aprende-de-verdad, T002
- [review-after] Q4 — El trabajo diario de proponer lecciones corre a las 06:30 y puede duplicarse si hay varias instancias del servidor, spec ia-aprende-de-verdad, T005
