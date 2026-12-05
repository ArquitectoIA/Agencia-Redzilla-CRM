---
type: plan
title: Plan — Lugares guardados para enviar ubicaciones
description: CÓMO guardar lugares con nombre por cuenta y mandarlos desde «Enviar ubicación». Sigue el patrón de vistas guardadas y respuestas rápidas.
tags: [sdd, plan, bandeja, ubicacion]
timestamp: 2026-12-05T22:00:00Z
topic: sdd
slug: bandeja-lugares-guardados
status: approved-autopilot
---

# Plan — Lugares guardados

Spec: [bandeja-lugares-guardados](../specs/bandeja-lugares-guardados.md) (aprobada por la persona responsable el 2026-12-05).

## 0. Global constraints
- Tabla `SavedPlace`: `accountId`, `name` (1–60 letras, sin espacios de más), `latitude` y `longitude` (números finitos, |lat| ≤ 90, |lng| ≤ 180), `address` opcional (≤ 500). Nombre único por cuenta. Tope 30 por cuenta. Se borra en cascada con la cuenta.
- Permisos: listar `@AccountScoped()`; crear y borrar `@AccountScoped('OWNER','ADMIN','MANAGER')`.
- Todo acceso filtra por `accountId` del contexto; borrar lo ajeno responde «no encontrado».
- Migración nueva sin tocar datos; `prisma migrate diff` contra el esquema debe salir vacío.
- Mensajes de error en español claro. Commits con gitmoji, sin firma de IA. Base de PR: `desarrollo`.

## 1. Architecture
- Servidor: `SavedPlacesService` (list/create/remove), igual que `SavedViewsService`: candado por cuenta dentro de una transacción para que dos altas a la vez no pasen del tope. Rutas `saved-places` en `InboxController`.
- Pantalla: lista y guardado dentro de `EnviarUbicacion`; hooks de consulta y de cambios junto a los demás de la bandeja. Enviar sigue siendo el envío `LOCATION` existente: un lugar guardado solo llena los campos.
- Decisión principal: **no** crear un tipo de mensaje nuevo ni tocar el envío. Un lugar guardado es un atajo para llenar el formulario; así las reglas de ventana, permisos e idempotencia no se duplican.

## 2. Contracts
- `GET /saved-places` → `[{ id, name, latitude, longitude, address|null }]` ordenado por nombre.
- `POST /saved-places { name, latitude, longitude, address? }` → el lugar creado. 400 coordenadas o nombre inválidos o tope; 409 nombre repetido.
- `DELETE /saved-places/:id` → 204; 404 si no es de la cuenta.

## 3. Testing
| Criterio | Nivel | Qué prueba |
| --- | --- | --- |
| AC3, AC5, AC6, AC7, AC8 | servicio (vitest, Prisma simulado) | crear limpia el nombre, rechaza rango y vacío, tope, 409, aislamiento por cuenta, borrar ajeno |
| AC4 | esquema del controlador + decoradores | roles de crear/borrar; forma del cuerpo |
| AC1, AC2, AC3, AC4 (pantalla) | Playwright con servidor simulado | lista, tocar llena campos, «Guardar este lugar» según rol, borrar |
| migración | `prisma migrate diff` | vacío |
| servidor real | e2e en base `redzy_e2e` | crear, listar, otra cuenta no lo ve, borrar |

## 4. Sequencing y riesgos
Servidor (tabla, servicio, rutas) → pantalla. Riesgo mayor: la migración (nivel 2) → se compara con el esquema y la revisa la persona responsable. Riesgo menor: ver el rol en la pantalla → se reutiliza lo que ya usan las respuestas rápidas.

## Tasks
| ID | [P] | Tarea | Done-check | Depende | Trace | Riesgo |
| --- | --- | --- | --- | --- | --- | --- |
| T001 |  | Pruebas del servicio de lugares (rojas) | `vitest saved-places.service.spec.ts` falla: no existe el servicio | — | AC3,5,6,7,8 | 2 |
| T002 |  | Tabla `SavedPlace`, migración y servicio | pruebas de T001 en verde; `prisma migrate diff` vacío | T001 | AC3,5,6,7,8 | 2 |
| T003 |  | Rutas con roles y esquema | pruebas del controlador en verde | T002 | AC4 | 2 |
| T004 |  | Pruebas de pantalla (rojas) | `enviar-lugares.spec.ts` falla | T003 | AC1,2,3,4 | 1 |
| T005 |  | Lista, guardar y borrar en el diálogo | pruebas de T004 en verde; tsc y eslint limpios | T004 | AC1,2,3,4 | 1 |
| T006 |  | Prueba con servidor real y cierre | todo verde; PR base `desarrollo` | T005 | todos | 2 |

**T002 — Interfaces**
- Produces: `SavedPlacesService.list(): Promise<SavedPlace[]>`, `create(name: string, latitude: number, longitude: number, address?: string)`, `remove(id: string): Promise<void>`; `MAX_SAVED_PLACES = 30`.
