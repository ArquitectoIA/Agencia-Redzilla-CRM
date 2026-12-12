---
type: analysis
title: Análisis — Llamadas de WhatsApp que entran (fase 1)
description: Lectura cruzada de constitución, spec, plan y tareas antes de implementar.
tags: [sdd, analysis, llamadas]
timestamp: 2026-12-12T09:00:00Z
topic: sdd
slug: llamadas-fase-1-entrantes
---

# Análisis — Llamadas de WhatsApp que entran (fase 1)

Artefactos leídos: [constitución](../constitution.md) v1.1.0 · [spec](../specs/llamadas-fase-1-entrantes.md) (aprobada) · [plan y tareas](../plans/llamadas-fase-1-entrantes.md) (aprobado; tareas T001 a T032).

**GATE: PASS** — 0 críticos, 0 altos, 4 medios, 3 bajos. Se puede implementar; los medios conviene cerrarlos antes de empezar el código de las partes que tocan.

## Mapa de cobertura

| Criterio | Qué pide | Plan | Tareas | Estado |
|---|---|---|---|---|
| AC1 | Aviso en menos de 3 s | §3, §4 | T003, T007, T012, T016, T023 | covered |
| AC2 | Contestar con audio en los dos sentidos | §2, §4 | T011, T014, T024, T025, T031 | covered |
| AC3 | Fila «contestada · mm:ss» | §4 | T006, T007, T013, T025, T026, T030 | covered |
| AC4 | Rechazar | §3 | T006, T011, T014, T023, T026 | covered |
| AC5 | No atendida | §4 | T003, T013, T026 | covered |
| AC6 | Dos personas, una contesta | §3 | T006, T014, T022 | covered |
| AC7 | Aviso repetido | §4 | T001, T004, T012 | covered |
| AC8 | Ficha «Llamadas» | §3 | T014, T027 | covered |
| AC9 | Observador | §3 | T010, T014, T028 | covered |
| AC10 | Chat sin acceso | §3 | T010, T012, T014 | AMBIGUOUS (hallazgo 1) |
| AC11 | Persona asignada | §3 | T008, T010, T012 | covered |
| AC12 | Sin asignada | §3 | T008, T010, T012 | covered |
| AC13 | Horario guardado en Meta | §4 | T017 a T020 | covered |
| AC14 | Dos cuentas, horarios distintos | §4 | T017 a T020 | covered |
| AC15 | Nadie conectado | §3 | T010, T029 | covered |

Sin tareas huérfanas con alcance nuevo. T015, T021 y T032 son de soporte y cierre, sin criterio propio (hallazgo 7).

## Hallazgos

| # | Severidad | Tipo | Artefacto A | Artefacto B | Conflicto | Resolver en |
|---|---|---|---|---|---|---|
| 1 | MEDIUM | Ambigüedad | Spec, criterio «chat al que la persona no tiene acceso» (AC10) y «Quién puede hacerlo» | Plan §3 «acceso al chat», T010 | El código solo distingue por cuenta y por rol (`WRITE_ROLES`, `VIEWER`); no existe acceso por chat. Hoy AC10 solo se puede probar con una persona de otra cuenta. La función de destinatarios (T010) no recibe ningún dato de acceso por chat | `clarify`: precisar AC10 como «persona de otra cuenta» o decir qué acceso por chat existe |
| 2 | MEDIUM | Ambigüedad | T026 y T027 marcadas `[P]` | T026, T027 y T028 comparten `llamadas-registro.spec.ts` | Dos tareas «en paralelo» escribirían el mismo archivo y chocarían al unir | `tasks`: separar en dos archivos de prueba o quitar `[P]` |
| 3 | MEDIUM | Ambigüedad | T029 (push a asignados y gerencia) | `notification-catalog`: lista cerrada de avisos con preferencias (`message`, `silencio`…) | No dice qué preferencia gobierna este aviso ni si respeta «Silenciar todos los avisos»; las personas podrían silenciarla sin saberlo o recibirla contra su ajuste | `plan`: decidir si usa una preferencia nueva o la de mensajes, y que respete el silencio general |
| 4 | MEDIUM | Ambigüedad | Plan, tareas T007 y T008 sin bloque de interfaces | T012 consume sus firmas | T012 depende de las funciones exactas de `InboxService` y de `RealtimeService`, pero esas tareas no las nombran; quien implemente T012 aislado tendría que adivinarlas | `tasks`: añadir `Produces` a T007 y T008 |
| 5 | LOW | Cobertura | Spec, «Qué resultado obtiene»: la persona aprueba un boceto del aviso, la fila y la ficha antes de dar el trabajo por terminado | T031 (capturas) | El criterio de aprobación está en la spec pero ninguna tarea lo pide explícito; T031 solo exige capturas y confirmar el audio | `tasks`: añadir a T031 «la persona responsable aprueba las capturas» |
| 6 | LOW | Contradicción menor | Plan §6: «un PR por rebanada» (6) | Review Workload Forecast: 3 PR | El forecast agrupa por qué se nota al probar; el plan sigue hablando de 6 PR | `plan`: ajustar §6 o dejar el forecast como lo que manda |
| 7 | LOW | Trazabilidad | T015, T021, T032 | Spec | Sin criterio propio por ser soporte o cierre | Ninguna; aceptado |

### Notas de la lectura

- **Constitución 5 (webhooks):** T004 toca `webhooks.controller.ts` solo para encolar llamadas; no cambia la verificación de la firma. `rsc risk` lo da como nivel 1. Para no cruzar la línea, su revisión debe confirmar que las pruebas de firma existentes siguen en verde. Ya está en su done-check.
- **Constitución 7:** cada endpoint nuevo (T014, T019 y la lista de la ficha) tiene su prueba de «otra cuenta no entra».
- **Constitución 11:** T004 y T012 cubren la idempotencia con `jobId` y estado final inmutable.
- **Constitución 12:** solo Cloud API; sin Baileys ni WhatsApp Web.
- **Portadores de contexto:** el plan trae §0 «Global Constraints» y las tareas T001, T003, T006, T010, T011, T014, T018, T022 y T024 traen su bloque de interfaces. Faltan T007 y T008 (hallazgo 4).

## Dónde se arregla cada cosa

- `clarify` (spec): hallazgo 1.
- `plan`: hallazgos 3 y 6.
- `tasks`: hallazgos 2, 4 y 5.

Ninguno bloquea. Los hallazgos 1, 3 y 4 conviene cerrarlos antes de las tareas que tocan (T010, T029 y T012).

## Cierre de hallazgos (2026-12-12)

Hallazgos 1 a 5 cerrados por la persona responsable («dale como tú sepas mejor»): AC10 pasó a «persona de otra cuenta» con su suposición escrita; T026, T027 y T028 usan archivos de prueba distintos; T029 respeta «Silenciar todos los avisos»; T007 y T008 traen su bloque de interfaces; T031 pide la aprobación de las capturas. Hallazgos 6 y 7 aceptados (el forecast de 3 PR prevalece sobre el §6).
