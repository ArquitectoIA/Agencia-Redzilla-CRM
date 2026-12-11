---
type: analysis
title: Análisis — IA que aprende de las correcciones
timestamp: 2026-12-11T21:20:00Z
slug: ia-entrenamiento
---

# GATE: PASS (0 críticos, 0 altos, 2 medios aceptados)

## Mapa de cobertura

| REQ | Requisito (spec) | Plan | Tareas | Estado |
| --- | --- | --- | --- | --- |
| AC1 | Guardar cada propuesta | §3 `create`, §4 | T001, T004, T006, T007 | cubierto |
| AC2 | Enviada igual → SENT_AS_IS | §3 `onUserSent`, `classify` | T002, T003, T004 | cubierto |
| AC3 | Editada → EDITED con parecido | §3, §0 constantes | T002, T004 | cubierto |
| AC4 | Entrenamiento: no envía, propone | §2, §5 | T005, T009 | cubierto |
| AC5 | Sin entrenamiento: igual que hoy | §5 | T005 | cubierto |
| AC6 | Mensaje nuevo reemplaza la pendiente | §2 `onReceived` | T004, T005 | cubierto |
| AC7 | No usada / descartar | §3 `discard`, umbral 0.3 | T002, T004, T009 | cubierto |
| AC8 | Indicador y recomendación, sin cambio automático | §3 `stats`, `summarize` | T002, T004, T006, T010 | cubierto |
| AC9 | Aislamiento y permisos | §0 roles, §5 | T006, T007 | cubierto |
| AC10 | IA caída en entrenamiento | §5 | T005 | cubierto |

Sin tareas sin criterio (T008, T011, T012 son de interfaz, pruebas y cierre y trazan a AC4, AC7, AC8).

## Hallazgos

| # | Severidad | Tipo | Conflicto | Resuelve en |
| --- | --- | --- | --- | --- |
| 1 | MEDIA | Contradicción menor | La spec decía que la gerencia cambia el modo; la configuración existente solo lo permite a dueño y administración. | **Resuelto**: spec y plan alineados (cambia dueño/administración; gerencia lo ve). |
| 2 | MEDIA | Ambigüedad | «Entrena la primera respuesta de cada chat» por la pausa de la IA al responder una persona: no estaba dicho en la spec. | **Resuelto**: decisión diferida registrada en la spec y en §1/§7 del plan. |

## Constitución

- Regla 4 (módulos y ciclos): la IA lee mensajes por `InboxService` y escucha eventos; Inbox no importa a IA. Sin hallazgos.
- Regla 7 (aislamiento por cuenta): `accountId` en toda consulta y pruebas de otra cuenta, observador y asesor en T007.
- Regla 2 (controles): T012 corre `vitest`, `tsc`, `oxlint`, `eslint`, `next build`.
- Migración: nivel 2; panel de tres revisores y aprobación humana (T012).

## Portadores para implementadores aislados
§0 (valores literales) y bloques Interfaces en T001, T004 y T005. Suficiente.
