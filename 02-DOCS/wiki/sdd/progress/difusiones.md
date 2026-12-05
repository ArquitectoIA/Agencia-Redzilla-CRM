---
type: progress
title: Avance — difusiones
description: Estado de las tareas, evidencia y cola de decisiones de las difusiones por WhatsApp.
tags: [sdd, progress, whatsapp, difusiones]
timestamp: 2026-12-04T23:30:00Z
topic: sdd
slug: difusiones
---

# Avance — difusiones

## Ledger
- 2026-12-04 — Spec escrita y aprobada por la persona responsable punto por punto (cuatro preguntas de alcance y cuatro valores). PR 96, base `desarrollo`.
- 2026-12-04 — Lectura independiente de la spec (10 observaciones) y panel de tres lentes en tres rondas, sin bloqueos. Las mejoras de la ronda 1 se incorporaron con visto bueno de la persona.
- 2026-12-04 — Plan y tareas T001–T037 escritos; lectura cruzada independiente: pasa con ajustes, 12 hallazgos incorporados. Los 56 criterios tienen tarea. 
- 2026-12-04 — Plan aprobado por la persona responsable («Sí, apruebo»), incluido el aviso por push (P8).
- 2026-12-04 — Panel de tres lentes sobre el plan aprobado: un bloqueo (D23 sin prueba en empezar y programar) y 17 mejoras. Incorporados: D23 pasa a T024; el cupo cuenta también lo reclamado y las pruebas; se distingue «reclamada» de «enviándose» tras un reinicio; la baja se corta antes de reabrir el chat y no se repite; topes de la carga al recibir; muestras anonimizadas; el archivo subido no se guarda; cierre (T037) sin criterios «no probados».

## Decision queue
- [review-after] Q1 — Precisiones P1 a P7 y P10 a P12 del plan sobre la spec (medida de fallos, cupo con reserva gastada, estado «sin confirmar», responsable de contactos existentes, rechazos sin fuga, topes del archivo, baja por empresa, qué es «atendida», baja que abre chat, prueba sin crear contacto). No cambian decisiones; conviene pasarlas a la spec, `02-DOCS/wiki/sdd/plans/difusiones.md` §1.
- [resuelta 2026-12-04] Q2 — P8: la persona responsable aprobó que el aviso sea push más el motivo visible en la lista. Un buzón de notificaciones queda fuera.
- [review-after] Q3 — P9: quien nunca escribió recibe la difusión en un chat cerrado y silencioso que se reabre si responde en 7 días. Confirmar al ver las capturas, T009.
- [review-after] Q4 — Capturas de las pantallas: no hay boceto aprobado; las confirma la persona responsable al terminar, T032 a T036.
- [review-after] Q5 — La decisión «reciben todos salvo bajas y bloqueados» y las de este plan no están en `02-DOCS/wiki/sdd/decisions.md`, porque ese archivo choca con `rsc/knowledge`. Anotarlas cuando se resuelva el choque.
- [blocking para uso real, no para construir] Q6 — Trámites de Meta de la persona responsable: verificar el negocio, pasar la aplicación a modo real y conectar un número propio. Sin ellos la prueba real se limita a cinco números.
- [review-after] Q7 — Confirmar con un abogado la decisión de enviar a todos salvo bajas (Ley 1581) y el tope de contactos de la Ley 2300, antes de usar difusiones con clientes reales.
- [review-after] Q8 — Baja por palabra en un chat que un asesor está atendiendo: hoy el plan no le avisa al asesor. Decidir si debe recibir un aviso, T014.
- [review-after] Q9 — Quién puede pausar, reanudar o cancelar una difusión de otra persona, y si el asesor ve los totales completos del informe. El plan deja que lo haga cualquiera con permiso de difusiones y muestra totales completos; confirmar antes de T024 y T031.
- [review-after] Q10 — Festivo de Nuestra Señora de Chiquinquirá (Ley 2578 de 2026; 13 de julio de 2026 y 12 de julio de 2027): está sembrado como festivo con base en prensa, sin leer el texto oficial. Si no aplica, ese día no se envía sin necesidad. Confirmar, T002.
- [review-after] Q11 — Tarifas de Meta para Colombia sembradas en dólares (promoción 0,0125; utilidad 0,0008 hasta el 2026-12-31 y 0,002 desde el 2027-01-01), tomadas de la hoja de tarifas oficial el 2026-12-04. Si la cuenta paga en pesos el costo estimado se verá en dólares. Confirmar la moneda, T022.
- [review-after] Q12 — Los festivos sembrados terminan en 2027. El horario legal (T005) debe negar o avisar una fecha posterior al último año sembrado, en vez de tratarla como día hábil.
- [review-after] Q13 — El plan dice «otra cuenta 404» en cada ruta. El control de acceso existente responde 403 («No tienes acceso a esta cuenta») cuando alguien pide una cuenta ajena, y 404 cuando pide un dato ajeno dentro de su cuenta. Las pruebas afirman ese comportamiento real; conviene corregir la frase del plan.

## T001 — 2026-12-04
- status: complete
- red: `test/broadcasts-schema.e2e-spec.ts` falló con «falta la tabla Broadcast» y modelos inexistentes
- green: 9 pruebas; migración `20261205130000_difusiones_cimientos` aplicada desde cero en una base nueva
- files: `backend/prisma/schema/broadcasts.prisma`, `users.prisma`, `inbox.prisma`, `tenancy.prisma`, la migración, la prueba
- risk: tier 2 (migración) — tres lectores
- controls: tests ✅ build ✅ traceability ✅ (D3, D32); migración solo añade (4 tipos, 9 tablas, 2 columnas)
- decision: las referencias a tablas de otros módulos (persona, canal, conversación, mensaje, usuario) son identificadores sin llave foránea, para que `broadcasts` no toque tablas ajenas

## T002 — 2026-12-04
- status: complete
- red: 4 aserciones fallidas con la semilla vacía
- green: 7 pruebas; `pnpm db:seed` dos veces seguidas deja 5 tarifas y 38 festivos
- files: `backend/prisma/seed-broadcasts.ts`, `backend/prisma/seed.ts`, `backend/test/broadcasts-seed.e2e-spec.ts`
- risk: tier 2 (va con la migración) — tres lectores
- controls: tests ✅ build ✅ traceability ✅ (D19, D20, D22)
- decision: la semilla de referencia corre siempre, también sobre una base que ya tiene la demo; fuentes citadas en el archivo; ver Q10 y Q11

## T003 — 2026-12-04
- status: complete
- red: 10 pruebas fallidas (rutas inexistentes; el permiso se ignoraba)
- green: 12 pruebas e2e y 5 de unidad
- files: `backend/src/modules/broadcasts/*`, `backend/src/modules/users/users.service.ts`, `users.controller.ts`, `backend/src/app.module.ts`, pruebas
- risk: tier 2 (misma entrega) — tres lectores
- controls: tests ✅ build ✅ security ✅ (lente de seguridad sin hallazgos) traceability ✅ (D1, D2, D3)
- decision: `GET /api/broadcasts/access` responde a cualquier miembro (dos banderas) para que la pantalla oculte la sección; el permiso se consulta en cada acción a través de `UsersService`

## T004 — 2026-12-04
- status: complete
- red: 9 pruebas fallidas (rutas inexistentes)
- green: 10 pruebas e2e
- files: `backend/src/modules/broadcasts/broadcast-settings.service.ts`, `broadcasts.controller.ts`, `broadcasts.module.ts`, prueba
- risk: tier 2 (misma entrega) — tres lectores
- controls: tests ✅ build ✅ security ✅ traceability ✅ (D42, D36)
- decision: días de descanso entre 0 y 90; una cuenta sin fila usa 7 días y excluir atendidos, sin crear la fila al leer

## Entrega 1 — revisión y controles — 2026-12-04
- review ronda 1: corrección, seguridad y pruebas sin bloqueos; 2 mejoras de pruebas y 1 índice incorporados (administrador y gerente probados, datos aislados entre archivos, `@@index([batchId])`)
- controls: `pnpm lint` 0 errores ✅ · `pnpm build` ✅ · `pnpm test` 1144 ✅ (una prueba de avisos push falló una vez y pasó sola: intermitente, ajena) · e2e en fila 197 de 199 ✅
- no pasa, ajeno a este cambio: `test/notification-preferences.e2e-spec.ts` (2 pruebas) espera cuatro y cinco avisos y el catálogo ya trae «silencio»; al correr todos los archivos e2e a la vez varios se quedan sin tiempo al arrancar
- security: `pnpm audit --prod` informa 21 avisos en dependencias ya existentes; este cambio no añade dependencias
- frontend: no se tocó; `pnpm lint` y `pnpm build` del frontend no se corrieron
