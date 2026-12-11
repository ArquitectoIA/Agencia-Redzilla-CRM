---
type: progress
title: Avance — IA que aprende de las correcciones
timestamp: 2026-12-11T21:20:00Z
slug: ia-entrenamiento
---

# Avance — ia-entrenamiento

Spec aprobada en autopilot (2026-12-11). Plan y 12 tareas en [el plan](../plans/ia-entrenamiento.md). Análisis: PASS. Riesgo: nivel 2 por la migración.

## Decision queue

- [review-after] Q1 — En modo entrenamiento el cliente espera sin respuesta automática de respaldo; confirmar que es lo que la persona quiere en horario sin equipo. Spec «Points to clarify». — T005
- [review-after] Q2 — Umbrales: acierto = enviada igual o editada con parecido ≥ 80 %; «listo» con ≥ 30 resueltas y ≥ 90 % sobre las últimas 50. Constantes ajustables. — T002
- [review-after] Q3 — La propuesta se muestra en el cuadro de escribir, no en una bandeja aparte de aprobaciones. — T009
- [review-after] Q4 — Cambiar el modo: solo dueño y administración (gerencia lo ve). — T006
- [review-after] Q5 — Se usará proveedores gratis de terceros con conversaciones de clientes, decisión de la persona; revisar antes de producción real. — spec
