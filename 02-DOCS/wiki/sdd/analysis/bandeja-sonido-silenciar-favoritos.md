---
type: analysis
title: Análisis de consistencia — Sonido, silenciar y favoritos
description: Lectura cruzada de constitución, spec, plan y tareas antes de implementar.
tags: [sdd, analysis]
timestamp: 2026-12-04T02:00:00Z
topic: sdd
slug: bandeja-sonido-silenciar-favoritos
---

# Análisis — bandeja-sonido-silenciar-favoritos

**GATE: PASS** — 0 críticos, 0 altos, 5 medios, 4 bajos.

## Mapa de cobertura (spec → plan → tareas)

| Criterio | Plan | Tareas | Estado |
|---|---|---|---|
| C1 suena al llegar | §3, §4 | T009, T010 | cubierto |
| C2 chat abierto no suena | §3 | T009, T010 | cubierto (ver F4) |
| C3 chat silenciado sin tono ni push | §4 | T002, T003, T005, T010 | cubierto |
| C4 vence a las 8 h / siempre | §4 | T002, T003 | cubierto |
| C5 silenciar y activar todo | §4 | T005, T008, T010 | cubierto |
| C6 silencio por persona | §4 | T002, T003 | cubierto |
| C7 aislamiento por cuenta/persona | §5 | T002, T003 (falta contador, ver F3) | cubierto |
| C8 solo lectura no ve ni cambia | §3 | T002, T003, T006 | cubierto |
| C9 estrella y contador | §3 | T004, T006, T007 | cubierto |
| C10 filtro Favoritos | §3 | T004, T007 | cubierto |
| C11 un solo tono en ráfaga | §3 | T009, T010 | cubierto |
| C12 sin permiso del navegador | §3 | T009, T010 | cubierto |
| C13 falla al guardar | §3 | T006 | cubierto |
| C14 persiste al recargar | §4 | T001, T003, T006 | cubierto |

Sin huecos (GAP) y sin trabajo sin criterio (DRIFT). Constitución: sin violaciones (módulos por servicio exportado, `accountId` en consultas, textos en español, migración marcada como nivel 2).

## Hallazgos

| # | Gravedad | Tipo | Dónde | Hallazgo | Resolver en |
|---|---|---|---|---|---|
| F1 | MEDIA | Ambiguo | Spec «What result they get» · Tareas | La spec exige una referencia visual aprobada por la persona y ninguna tarea la produce. | `tasks`: añadir en T006/T008 capturas para aprobar antes de fusionar (review-after) |
| F2 | MEDIA | Ambiguo | Plan §5 / T009 · Constitución 2 | «Prueba de unidad» de `debeSonar` en la interfaz: no hay Vitest en `frontend/`; la constitución fija Playwright. | `tasks`: precisar que corre como prueba de Playwright sin navegador |
| F3 | MEDIA | Cobertura | Constitución 7 · T004 | El endpoint nuevo `counts/favorites` no trae la prueba de otra cuenta que pide la constitución. | `tasks`: ampliar el done-check de T004 |
| F4 | MEDIA | Ambiguo | Spec C2 · T009 | «Chat abierto» no dice qué pasa si el chat está abierto pero la pestaña está en segundo plano (la persona no está mirando). | `clarify`: propuesta, suena si la pestaña no está visible |
| F5 | MEDIA | Portadores | T006, T008, T010 | Consumen contratos de otras tareas (forma de `favorite`/`muted`, preferencia `silencio`, `debeSonar`) sin bloque «Interfaces» para el implementador aislado. | `tasks`: añadir los bloques |
| F6 | BAJA | Cobertura | Spec «What it must respect» · T005 | Nada prueba que silenciar no cambie el número de no leídos ni el del ícono de la app. | `tasks`: añadir al done-check de T005 |
| F7 | BAJA | Cobertura | Spec «Edge cases» · T003 | Nada prueba que un chat archivado o fijado conserva silencio y favorito. | `tasks`: añadir a T003 |
| F8 | BAJA | Ambiguo | Spec «What it must respect» · plan | «El tono no debe duplicar el aviso en pantalla de manera molesta»: el plan no dice si el tono suena junto al aviso emergente (toast) existente. | `plan`: propuesta, el tono es independiente del aviso emergente |
| F9 | BAJA | Constitución 13 | T006–T008 | Ninguna tarea comprueba contraste y áreas táctiles de lo nuevo. | `tasks`: revisión en cada pantalla nueva, anotada en T012 |

## Notas de proceso (no son hallazgos)
- **T001 es nivel 2** (`rsc risk`): la rama que la contiene no sale de la máquina sin spec que pase el filtro (pasa) **y** un panel de tres revisores registrado, y el merge del PR A necesita tu aprobación expresa.
- El PR B (interfaz y tono) no incluye migración; es nivel 1.

## Ruteo recomendado
- A `tasks` (F1, F2, F3, F5, F6, F7, F9): son ajustes de una línea en la lista de tareas.
- A `clarify`/`plan` (F4, F8): dos suposiciones a registrar en la spec.
- Ninguno bloquea `implement`.
