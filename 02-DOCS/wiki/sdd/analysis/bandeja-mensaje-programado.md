---
type: analysis
title: Análisis cruzado — Bandeja, siguiente mensaje programado
description: Lectura cruzada de constitución, spec, plan y tareas antes de programar.
tags: [sdd, analysis, inbox]
timestamp: 2026-12-11T15:00:00Z
topic: sdd
slug: bandeja-mensaje-programado
---

# Análisis — bandeja-mensaje-programado

**Primera lectura: GATE: BLOCKED** (1 CRÍTICO, 1 ALTO, 2 MEDIOS, 1 BAJO). **Segunda lectura, tras corregir el plan y las tareas: GATE: PASS** (0 críticos, 0 altos; quedan 1 medio y 1 bajo aceptados).

## Mapa de cobertura

| Criterio | Plan | Tareas | Estado |
| --- | --- | --- | --- |
| AC1 hora tope | §3 `scheduleText` | T005–T006, T010–T012 | cubierto |
| AC2 envío único | §3–4 | T003–T004, T007–T008 | cubierto |
| AC3 cliente responde | §2, §4 (oyente) | T009 | cubierto |
| AC4 ventana cerrada | §3 | T003–T006, T011–T012 | cubierto |
| AC5 reemplazo/cancelar | §3–4 índice único | T001–T002, T005–T006, T011–T012 | cubierto |
| AC6 solo lectura | §5 | T005, T011–T012 | cubierto |
| AC7 fallo con nota | §4 | T007–T008 | cubierto |
| AC8 reinicio | §4 | T001–T004, T007–T008 | cubierto |
| AC9 tareas viejas | §2 decisión secundaria | T005, T009, T011–T012 | cubierto |
| Canal sin ventana (comportamiento) | §3 | T005 (añadido) | cubierto |

Sin trabajo sin criterio (no hay desvío): retirar `next-action-bar.tsx` y reservar el prefijo `sm:` son consecuencias directas de AC1–AC5 y AC8.

## Hallazgos

| # | Gravedad | Tipo | Dónde | Conflicto | Resuelto en |
| --- | --- | --- | --- | --- | --- |
| 1 | CRÍTICO | Constitución, regla 4 | Plan §2 y §4, T009 | `InboxService` llamaría a `RemindersService`, pero Reminders ya depende de Inbox: ciclo entre módulos. Además, Reminders cerraba tareas tocando la tabla de otro módulo. | Plan (hecho): oyente de `message.received` y `TasksService.dismissNextAction` |
| 2 | ALTO | Constitución, regla 7 | Plan §5, T005–T006 | Endpoints nuevos sin la prueba de que otra cuenta no puede acceder. | Tareas (hecho): añadida en §5 y en T005 |
| 3 | MEDIO | Contradicción | Spec (reasignación) vs Plan §4 | La spec dice «se cancela con nota»; el plan lo deja como fallido con nota. | Plan (hecho): se explica la equivalencia; la spec no cambia |
| 4 | MEDIO | Ambigüedad | Plan §5 | El comportamiento «canal sin ventana» no tenía prueba nombrada. | Tareas (hecho): T005 |
| 5 | BAJO | Ambigüedad | Plan §3 | El tope de 4096 caracteres no está en la spec. | Aceptado: es el límite de WhatsApp para texto; se anota al implementar |

Los hallazgos 1–4 se corrigieron en el plan y en las tareas (ver `## Revisions` del plan); el análisis no editó nada por sí mismo. Se aceptan el 3 y el 5.

## Portadores para quien implementa a ciegas

§0 de restricciones globales presente. Bloques de interfaz en T002, T004 y T006; T010/T011 consumen el contrato de T006 (citado en el plan). Suficiente.

```json result-envelope
{ "status": "complete", "executive_summary": "Primera lectura bloqueada por la regla 4 y la 7; corregido y releído: PASS.", "artifact": "02-DOCS/wiki/sdd/analysis/bandeja-mensaje-programado.md", "next_recommended": "implement", "risk": "medium", "evidence": ["mapa de cobertura", "5 hallazgos, 4 corregidos"] }
```
