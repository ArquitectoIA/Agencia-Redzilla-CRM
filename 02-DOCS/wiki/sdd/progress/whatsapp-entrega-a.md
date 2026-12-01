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

## T001 — 2026-12-01
- status: complete
- red: 11 de 18 pruebas fallaron por aserción (firma ausente/errónea, producción sin secreto, registro sin contenido)
- green: las mismas pasan; 58 pruebas del backend en total
- files: backend/src/config/env.ts, env.spec.ts, backend/src/modules/webhooks/meta-signature.ts, meta-signature.spec.ts, webhooks.controller.ts, webhooks.controller.spec.ts, backend/.env.example

## T002 — 2026-12-01
- status: complete (pendiente de aprobación humana para unir: nivel 2)
- risk: tier 2 (auth, por rsc risk) — panel de 3 refutadores
- review: ronda 1 → 7 hallazgos (4 should-fix, 3 nits), todos tratados; ronda 2 → 5 hallazgos (2 should-fix, 3 nits); 3 rondas usadas de 3
- decisión humana pendiente: A5 ahora exige opt-in explícito (Q5)
- controls: tests ✅ (58) lint ✅ (solo avisos previos) build ✅ traceability ✅ (A1-A5, A30) security ✅ (panel de seguridad) e2e: NO EJECUTADO (necesita la base de datos de Docker; no hay endpoints nuevos en esta PR)
- nota del registro: advertencia de posible hueco de evidencia en A3 y A4 por objeciones distintas entre rondas; las objeciones fueron de pruebas de límites y se cerraron con pruebas nuevas, no se debilitó ningún criterio

## T003 — 2026-12-01
- status: complete
- evidencia: 17 fixtures en backend/test/fixtures/whatsapp/ con la URL de origen de cada uno; verificación en decisions.md
- hallazgos que cambian el diseño: los cambios de número y usuario llegan como mensajes `system` dentro de messages[]; la reacción quitada omite la clave emoji (spec A21 corregida); el enlace de descarga de archivos caduca a los 5 minutos y el id a los 7 días

## T004 — 2026-12-01
- status: complete (pendiente de panel de revisión nivel 2 junto con T006)
- red: 5 pruebas de esquema fallaron (modelos y valores inexistentes); green: migración aditiva aplicada, 5 pruebas pasan
- files: backend/prisma/schema/inbox.prisma, identity.prisma, prisma/migrations/20261201230615_*, backend/test/whatsapp-schema.e2e-spec.ts
- controls: unit 58 ✅, e2e 12 ✅, lint ✅, build ✅; migración solo agrega tablas y columnas (reversible quitándolas)
- [review-after] Q7 — un identificador retirado sigue reconociendo a la persona; si el operador reasigna el número viejo a otra persona, sus mensajes se unirían a la anterior. Decidir si se corta el reconocimiento tras un plazo o se avisa en la interfaz, backend/src/modules/identity/identity.service.ts, T006
- [review-after] Q8 — MessageAttachment y MessageReaction llevan accountId sin garantía de que coincida con el del mensaje; validar message.accountId === accountId al escribir en T007 en adelante, backend/prisma/schema/inbox.prisma, T004
- [review-after] Q9 — cuando T010 conecte applyChange al webhook: accountId y scope salen del canal verificado por firma, nunca del cuerpo del aviso; añadir prueba de que previous/new vienen del mensaje de sistema, T010

## T004 — T006 cierre — 2026-12-01
- status: complete (pendiente de aprobación humana para unir: nivel 2, migración)
- review: panel de 3 refutadores, 3 rondas usadas; ronda 1 → 9 hallazgos, ronda 2 → 11; todo corregido salvo 2 diseños en la cola (Q7, Q8) y 2 nits (misma hora, desempate tras reactivar)
- controls: unit 68 ✅, e2e 36 ✅ (base real), lint ✅, build ✅, frontend lint ✅ (solo avisos previos); 6 mutantes nuevos detectados por las pruebas
- limitación: applyChange todavía no tiene llamador (T010); quien lo cablee debe pasar la hora del mensaje de sistema como occurredAt, reintentar cuando devuelva Unmatched, y sacar accountId y scope del canal verificado por firma
