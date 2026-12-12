---
type: plan
title: Plan — La IA aprende de verdad (lecciones aprobadas y «Corregir»)
description: Cómo se construye la memoria de la cuenta: lecciones propuestas por la IA interna, aprobadas por una persona y usadas por la IA de atención, más el botón «Corregir» y la mejora medible.
tags: [sdd, plan, ia, aprendizaje]
timestamp: 2026-12-12T16:30:00Z
topic: sdd
slug: ia-aprende-de-verdad
---

# Plan — La IA aprende de verdad

Spec: [ia-aprende-de-verdad](../specs/ia-aprende-de-verdad.md).

## 0. Restricciones globales (valen para todas las tareas)

- Backend NestJS ESM: los imports relativos terminan en `.js`; pruebas con Vitest (`vi.fn()`).
- Todo filtra por cuenta con `TenantContext.current()` o con el `accountId` que recibe el servicio; una cuenta ajena recibe 404.
- Un módulo no toca las tablas de otro (regla 4). Las lecciones viven en el módulo `ai`.
- Roles en rutas: aprobar/descartar/desactivar/proponer = `OWNER`,`ADMIN`; ver lecciones y mejora = `OWNER`,`ADMIN`,`MANAGER`; «Corregir» = `OWNER`,`ADMIN`,`MANAGER`,`ADVISOR`.
- Una lección **solo** influye si su estado es `ACTIVE`. Tope: 20 lecciones activas y 2 000 caracteres en total.
- Nada de datos personales del cliente se envía al proponer lecciones (solo texto propuesto, texto final y frase de corrección).
- Frontend: el texto de pantalla en español simple; sin términos técnicos (ni «mock», ni «prompt»).

## 1. Contexto y restricciones

Existe `AiSuggestion` (registro y acierto), `AiProviderStep` por papel (el trabajo interno cae a la cadena de atención), `buildAgentSystem` que arma el prompt de atención y la tarea `AiTask` que define el papel (`roleOfTask`). Falta: dónde guardar lecciones, quién las propone, cómo entran al prompt y cómo se corrige una propuesta.

## 2. Arquitectura

- **`AiLesson`** (tabla nueva): una lección con texto, estado (`PENDING`, `ACTIVE`, `DISABLED`, `DISCARDED`), origen (`AUTO` de la IA o `CORRECTION` de una persona), correcciones de origen, quién y cuándo decidió.
- **`AiLessonsService`** (módulo `ai`): lista, propone (con la IA interna), aprueba/edita/descarta/desactiva, y entrega `activeForPrompt(accountId)` ya recortado al tope. También calcula la **mejora** (acierto antes y después de la primera lección activa).
- **`AiTask.LESSONS`** (valor nuevo): tarea del papel INTERNO para proponer lecciones; así su costo y su cadena son los del trabajo interno.
- **`buildAgentSystem`**: acepta `lessons` y, solo si hay, agrega la sección «Lecciones aprobadas por el equipo». `AgentService` las pasa en `runTurn`, `suggest` y `preview`.
- **«Corregir»**: `AgentService.correct(conversationId, {feedback, asLesson})` regenera la propuesta con la frase, la anterior queda `SUPERSEDED` (ya lo hace `create`) y, si `asLesson`, crea una lección `PENDING` de origen `CORRECTION`.
- **Trabajo diario**: un `@Cron` diario por cuenta (con correcciones nuevas) llama a `propose`; también hay botón.
- Una decisión pesa más que las demás: **las lecciones entran como contexto adicional**, no reescriben las instrucciones. Es reversible al instante (desactivar) y no exige modelo propio.

## 3. Interfaces y contratos

```text
AiLessonsService
  list(): { pending: Lesson[], active: Lesson[], capacity: {used, max, chars, maxChars} }
  propose(): { created: number }                         // dueño/admin o trabajo diario; usa task LESSONS
  decide(id, action: 'approve'|'discard'|'disable', text?): Lesson   // 404 si no es de la cuenta; approve respeta el tope (409)
  addFromCorrection(accountId, text, suggestionId): Lesson           // PENDING, origen CORRECTION, sin duplicar
  activeForPrompt(accountId): string[]                   // solo ACTIVE, más recientes primero, tope 20 y 2000 caracteres
  improvement(accountId): { before: Rate|null, after: Rate|null, needed: 20 }

HTTP
  GET   /ai/lessons                  → list()            OWNER ADMIN MANAGER
  POST  /ai/lessons/propose          → propose()         OWNER ADMIN   (@Throttle)
  PATCH /ai/lessons/:id {action,text?} → decide()        OWNER ADMIN
  POST  /ai/conversations/:id/correct {feedback, asLesson?} → nueva propuesta   OWNER ADMIN MANAGER ADVISOR
  GET   /ai/training (existente) agrega { improvement }
```

## 4. Datos y flujo

`AiSuggestion` gana `correction` (frase de «Corregir», opcional). Flujo: correcciones → `propose` → lecciones `PENDING` → persona aprueba → `ACTIVE` → entran al prompt de atención. Mejora: se parte el tiempo por la fecha de activación de la primera lección activa de la cuenta (`activatedAt`).

## 5. Estrategia de pruebas

| Criterio | Nivel | Qué comprueba | Qué se simula |
| --- | --- | --- | --- |
| AC1 | unidad + e2e base real | propone, sin duplicar, de esa cuenta | proveedor de IA simulado |
| AC2, AC3, AC4 | unidad | el texto del prompt contiene/omite lecciones según estado y respeta el tope | — |
| AC5, AC9 | e2e base real | permisos por rol y 404 entre cuentas | — |
| AC6, AC7 | unidad + e2e | «Corregir» no envía nada, reemplaza la propuesta, crea lección solo si se marca | proveedor simulado |
| AC8 | unidad | mejora antes/después y «faltan datos» | — |
| AC10 | unidad | sin servicio o sin presupuesto no se crea nada | gateway que falla |
| Pantalla | Playwright (escritorio y celular) | tarjeta Lecciones, botón Corregir, línea de mejora, permisos | respuestas de la API simuladas |

## 6. Orden y dependencias

T001 (datos) → T002 (servicio de lecciones) → T003 (usar lecciones en el prompt) y T004 (corregir) → T005 (rutas) → T006 (pantalla) → T007 (controles, panel, PR).

## 7. Riesgos

1. **Una lección mala empeora las respuestas** → solo aprobadas, tope, desactivar en un clic, línea de mejora medible.
2. **Dato personal en una lección** → se redacta general; la persona que aprueba lo ve; solo texto mínimo viaja a la IA.
3. **Costo diario por cuenta** → cuenta contra el tope mensual; el trabajo diario corre solo si hay correcciones nuevas.
4. **Migración de nivel 2** (tabla nueva, columna y valor de enumeración) → panel de 3 revisores y aprobación humana.

## Tasks

| ID | [P] | Tarea | Done-check | Depende de | Traza | Riesgo |
| --- | --- | --- | --- | --- | --- | --- |
| T001 |  | Tabla `AiLesson`, columna `AiSuggestion.correction`, valor `AiTask.LESSONS` y migración | migración aplica; prueba e2e inserta y lee una lección con su estado | — | AC1, AC5 | 2 |
| T002 |  | `AiLessonsService`: listar, proponer, decidir, tope, deduplicar | vitest del servicio en rojo y luego verde (AC1, AC4, AC5, AC10) | T001 | AC1, AC4, AC5, AC10 | 1 |
| T003 |  | Lecciones activas entran al prompt de atención (`buildAgentSystem`, `runTurn`, `suggest`, `preview`) | vitest: con ACTIVE el texto las contiene; PENDING/DISABLED no (AC2, AC3) | T002 | AC2, AC3 | 1 |
| T004 | [P] | «Corregir»: regenerar la propuesta con la frase y opción de lección | vitest: no envía al cliente, anterior SUPERSEDED, lección solo si se marca (AC6, AC7) | T002 | AC6, AC7 | 1 |
| T005 |  | Rutas, roles, límite de uso, trabajo diario y mejora en `/ai/training` | e2e base real: permisos y aislamiento entre cuentas (AC5, AC8, AC9) | T003, T004 | AC5, AC8, AC9 | 2 |
| T006 |  | Pantalla: tarjeta «Lecciones», botón «Corregir», línea de mejora | Playwright en escritorio y celular, y capturas | T005 | AC1–AC8 (UI) | 1 |
| T007 |  | Batería completa, build, `rsc risk`, panel de 3 revisores, evidencia y PR | todo en verde; PR con base `desarrollo` | T006 | todos | 2 |

**T001 — Interfaces**
- Produces: `model AiLesson { id, accountId, text, textKey, status AiLessonStatus, origin AiLessonOrigin, sourceSuggestionIds String[], createdById?, decidedById?, decidedAt?, activatedAt?, createdAt }`, índice único `(accountId, textKey)`; `AiSuggestion.correction String?`.

**T002 — Interfaces**
- Consumes: `AiGatewayService.run({accountId, task:'LESSONS'}, {system, messages, schema, maxTokens})`.
- Produces: las firmas de la sección 3.

**T003 — Interfaces**
- Consumes: `AiLessonsService.activeForPrompt(accountId): Promise<string[]>`.
- Produces: `PromptContext.lessons?: string[]`; sección «Lecciones aprobadas por el equipo» solo si no está vacía.

## Review Workload Forecast

| Dimensión | Pronóstico | Por qué |
| --- | --- | --- |
| Líneas | 1 200 – 1 700 | migración, servicio, rutas, pantalla, pruebas |
| Áreas | backend `ai`, esquema de datos, frontend `ai-agent` y chat | |
| Riesgo | máximo nivel 2 (T001 y T005) | migración y rutas de permisos |
| Entrega | una sola PR | cambio sustancial que se nota al probar; panel de 3 revisores |
