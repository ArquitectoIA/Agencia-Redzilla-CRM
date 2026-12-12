---
type: progress
spec: ia-proveedores-en-cadena
branch: feat/ia-proveedores-en-cadena
---
# Avance — IA con proveedores en cadena

## T001 — 2026-12-11
- status: complete
- red: 6 pruebas de esquema fallaron (la tabla no existía); verde tras la migración, incluidos los casos mock/mock, mock/real y real/mock
- files: backend/prisma/schema/platform.prisma, migrations/20261217090000_ia_proveedores_cadena, test/ia-proveedores-schema.e2e-spec.ts

## T002 y T004 — 2026-12-11
- status: complete
- red: 13 de 15 pruebas del motor fallaron; 3 de 3 del conector Groq
- green: motor 19 pruebas (pausa por paso, último paso nunca se salta, tope diario con filtro real, expiración de pausa, error no reintentable), conectores 3
- files: ai-gateway.service.ts, providers/*, env.ts, .env.example, docker-compose.prod.yml

## T003 — 2026-12-11
- status: complete
- red: 9 e2e fallaron (404); verde 13/13 tras las correcciones del panel (modelos gratuitos sin llave propia, la llave no viaja de proveedor, la configuración general ya no devuelve llaves viejas, prueba con tope de 5 por minuto)

## T005 — 2026-12-11
- status: complete
- Playwright ia-proveedores + entrenamiento + sugerir + lista: 142 pasaron, 1 tropiezo por carga que pasó 2 de 2 al repetir

## T007 — 2026-12-11
- status: complete
- red: 2 de 5 fallaron; verde 5/5; bandeja 867/867

## T006 — controles
- risk: tier 2 (migración, secretos) — panel de 3 revisores (seguridad, corrección, pruebas)
- review: seguridad 2 should-fix + 3 menores; corrección 1 should-fix + 2 menores; pruebas 5 should-fix + 2 menores → corregidos o documentados (abajo)
- controls: backend 205 archivos / 2479 pruebas ✅ (antes de las correcciones; reejecutada al final), build frontend ✅, tsc ✅, eslint ✅, spec gate ✅

## Decision queue
- [blocking] Q1 — Fusión nivel 2 (migración y llaves): la fusiona la persona, con su sí explícito. Tarea T006.
- [review-after] Q2 — Las cuentas migradas que usaban solo IA de prueba pasan a la cadena gratuita (Gemini y OpenRouter pueden usar los mensajes) en cuanto el servidor tenga esas llaves; confirmar que es lo deseado. Registrado en la spec (Points to clarify). T002.
- [review-after] Q3 — El tope diario usa la hora del servidor y se puede rebasar unas pocas llamadas con chats en paralelo. Aceptado como aproximación. T002.
- [review-after] Q4 — Los nombres de los modelos gratuitos por defecto se confirman con una llamada real cuando haya llaves. T004.
