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
