# Progreso — whatsapp-entrega-a

## Ledger
- 2026-12-01 spec escrita, revisada por lector independiente (9 observaciones, todas incorporadas) y aclarada. Aprobada en autopiloto, no punto por punto.

## Decision queue
- [review-after] Q1 — las capturas del simulador (burbujas de cada tipo de mensaje) las confirma la persona responsable al terminar, spec whatsapp-entrega-a, tarea de interfaz
- [review-after] Q2 — la spec se aprobó con un "autopiloto" global, no punto por punto; conviene releerla, 02-DOCS/wiki/sdd/specs/whatsapp-entrega-a.md, spec
- [blocking] Q3 — confirmar que el plan de Cloudinary contratado permite entrega privada de archivos; sin eso se detiene el trabajo de archivos, 02-DOCS/wiki/sdd/specs/whatsapp-entrega-a.md, tareas de archivos
- [review-after] Q4 — regla 2 enmendada a v1.1.0 (Playwright para el frontend), decisión de la persona responsable, 02-DOCS/wiki/sdd/constitution.md, T016 T017 T020
- 2026-12-01 plan, tareas (T001-T019) y análisis hechos; hallazgos 2-8 corregidos en las tareas; hallazgo 1 (crítico) pendiente de decisión humana.
- [review-after] Q5 — A5 ahora exige ALLOW_UNSIGNED_WEBHOOKS=true explícito para aceptar webhooks sin firma en desarrollo; antes bastaba con no estar en producción, spec A5 y backend/.env.example, T002
- [review-after] Q6 — WHATSAPP_VERIFY_TOKEN tiene un valor por defecto público también en producción (hallazgo C4 del revisor, fuera del alcance de T002), backend/src/config/env.ts, decidir si exigirlo en producción
