---
type: plan
title: Plan — IA que aprende de las correcciones (registro + modo entrenamiento)
description: Cómo se guarda cada propuesta de la IA con su resultado, cómo funciona el modo entrenamiento y cómo se mide el acierto, con contratos, datos, pruebas, tareas y riesgos.
tags: [sdd, plan, ia, arm, entrenamiento]
timestamp: 2026-12-11T21:00:00Z
topic: sdd
slug: ia-entrenamiento
---

# Plan — ia-entrenamiento

Spec: [ia-entrenamiento](../specs/ia-entrenamiento.md) · Constitución: [constitution](../constitution.md)

## 0. Global constraints (valores literales que toda tarea respeta)

- Toda consulta filtra por `accountId`; un id de otra cuenta responde **404** (regla 7).
- Un módulo **no toca las tablas de otro** ni importa a quien depende de él (regla 4): el módulo de IA lee mensajes y chats **solo por métodos públicos de `InboxService`**; Inbox no sabe nada de las sugerencias. Los avisos entre módulos van por los eventos de dominio (`message.received`, `message.sent`).
- Rutas bajo `/api` con prefijo `ai`. Validación con zod (`@Body({ schema })`). Roles: ver y resolver propuestas = `OWNER, ADMIN, MANAGER, ADVISOR` (el asesor solo en sus chats); estadísticas = `OWNER, ADMIN, MANAGER`; cambiar el modo = `OWNER, ADMIN` (es la ruta de configuración que ya existe).
- Constantes del servidor (en `suggestion-metrics.ts`): `SIMILARITY_AS_IS = 1` (tras normalizar), `SIMILARITY_EDITED_MIN = 0.3`, `SIMILARITY_HIT_MIN = 0.8`, `HIT_WINDOW = 50`, `MIN_RESOLVED = 30`, `HIT_TARGET = 0.9`.
- Texto de la sugerencia: 1 a 4096 caracteres (el mismo tope que un mensaje).
- Ningún envío al cliente en modo entrenamiento sin que una persona lo envíe: **`sendAsAi` no se llama** cuando `trainingMode` está activo.
- Migración: un solo archivo `20261216100000_ia_sugerencias`; el valor de enum nuevo se crea en el mismo archivo que el tipo (es un tipo nuevo, no un `ALTER TYPE ADD VALUE`).
- Archivos del repo con CRLF; la edición con scripts de Node normaliza y restaura saltos de línea. Comandos de verificación en el equipo: `node node_modules/vitest/vitest.mjs run …`, `node node_modules/typescript/bin/tsc --noEmit`, `node node_modules/oxlint/bin/oxlint --type-aware …`, `node node_modules/eslint/bin/eslint.js …`, e2e de navegador contra `redzy_e2e_embudos` con las variables de `$TEMP/redzy_mp_env.sh`, puertos 3300/4300 (nunca 3000/4000 ni 3100/3200/4100/4200).

## 1. Contexto y restricciones

- Hoy `AgentService` responde solo si `cfg.autoReply` y la conversación está en `BOT` + `aiEnabled` + `ATTENDING`; si no, solo analiza (`kind = 'analyze'`). El botón «Sugerir» llama a `POST ai/conversations/:id/suggest` y devuelve `{ text, model, isFallback }` sin guardar nada.
- Cuando una persona responde en un chat atendido por la IA, `sendFromUser` pausa la IA y deja la conversación en `OPEN`; publica `message.sent` con `senderType: 'USER'`.
- La configuración del agente (`AiAgentConfig`) se edita con `PUT ai/config` (`OWNER`, `ADMIN`) y se muestra en la página del agente.
- **Limitación aceptada y registrada:** tras aprobar una propuesta, la persona «tomó» el chat (se pausa la IA como hoy), así que en ese chat ya no habrá más propuestas de entrenamiento; se entrena con **la primera respuesta de cada chat** y con el botón «Sugerir» en cualquier momento. Seguir proponiendo en chats ya tomados es una entrega posterior.

## 2. Arquitectura

```text
cliente ─► message.received ─┬─► AiSuggestionsService.onReceived  (reemplaza la propuesta pendiente)
                             └─► AgentService.onMessage           (agenda la respuesta; con entrenamiento: propone, no envía)

AgentService.runTurn(reply, trainingMode) ─► gateway.run ─► AiSuggestionsService.create(TRAINING)
Botón «Sugerir»  ─► AgentService.suggest ─► gateway.run ─► AiSuggestionsService.create(BUTTON)

persona envía ─► InboxService.sendFromUser ─► message.sent(USER) ─► AiSuggestionsService.onUserSent
                                                    └─► InboxService.messageForSystem (lee el texto enviado)
                                                    └─► resuelve: SENT_AS_IS | EDITED | UNUSED

Pantallas: composer (propuesta pendiente) ◄─ GET ai/conversations/:id/suggestion
           página del agente (tarjeta «Entrenamiento») ◄─ GET ai/training
```

Piezas nuevas en `backend/src/modules/ai/`: `suggestion-metrics.ts` (funciones puras: normalizar, parecido, clasificar, acierto), `ai-suggestions.service.ts` (guardar, resolver, estadísticas). Cambios: `agent.service.ts`, `ai.controller.ts`, `ai.module.ts`, `InboxService.messageForSystem`.

**Decisión central:** la sugerencia se enlaza al envío **por conversación** (hay a lo sumo una pendiente por chat, garantizado por un índice único parcial) y **no por un id en el cuerpo del envío**. Evita tocar el contrato de envío del Inbox y que Inbox conozca a la IA; el costo es que un texto sin relación se clasifica como «no usada» por parecido (umbral 0.3).

## 3. Interfaces y contratos

```text
AiSuggestionsService
  create(accountId, conversationId, input: { text: string; model: string; source: 'BUTTON'|'TRAINING'; createdById?: string }) -> AiSuggestion
      transacción: marca la pendiente anterior como SUPERSEDED y crea la nueva PENDING; P2002 por carrera → reintenta una vez
  pending(accountId, conversationId) -> AiSuggestion | null
  discard(accountId, conversationId, userId) -> void          // PENDING → UNUSED; sin pendiente: no falla
  supersedePending(accountId, conversationId) -> number
  @OnEvent(message.received)  → supersedePending
  @OnEvent(message.sent)      → si senderType==='USER': resuelve la pendiente contra el texto enviado
  stats(accountId) -> { resolved: number; hits: number; accuracy: number|null; ready: boolean; windowSize: number; counts: {SENT_AS_IS,EDITED,UNUSED,SUPERSEDED,PENDING} }

suggestion-metrics (puras)
  similarity(a: string, b: string) -> number            // 0..1, coeficiente de Dice sobre bigramas de caracteres, texto normalizado
  classify(proposed: string, sent: string) -> { status: 'SENT_AS_IS'|'EDITED'|'UNUSED'; similarity: number }
  isHit(row: { status; similarity }) -> boolean         // SENT_AS_IS, o EDITED con similarity >= SIMILARITY_HIT_MIN
  summarize(rows) -> { resolved, hits, accuracy, ready }

InboxService (nuevo, lectura)
  messageForSystem(accountId, messageId) -> { id, conversationId, type, direction, senderType, body: string|null } | null

HTTP (prefijo /api)
  GET    ai/conversations/:id/suggestion  -> 200 { id, text, model, source, createdAt } | 200 {}     (OWNER, ADMIN, MANAGER, ADVISOR; chat visible para esa persona, si no 404)
  DELETE ai/conversations/:id/suggestion  -> 204                                                      (descartar: PENDING → UNUSED)
  POST   ai/conversations/:id/suggest     -> 200 { id, text, model, isFallback }                        (ya existe; ahora guarda la sugerencia)
  GET    ai/training                      -> 200 stats                                                  (OWNER, ADMIN, MANAGER)
  PUT    ai/config  { trainingMode?: boolean }                                                          (OWNER, ADMIN; ya existe)
```

## 4. Datos y flujo

`backend/prisma/schema/platform.prisma` (módulo de IA):

```text
enum AiSuggestionSource { BUTTON TRAINING }
enum AiSuggestionStatus { PENDING SENT_AS_IS EDITED UNUSED SUPERSEDED }

model AiSuggestion {
  id String @id @default(cuid())
  accountId String
  conversationId String
  source AiSuggestionSource
  status AiSuggestionStatus @default(PENDING)
  text String            // lo que propuso la IA
  finalText String?      // lo que se envió (EDITED / SENT_AS_IS)
  similarity Float?      // 0..1 contra lo enviado
  model String
  messageId String?      // mensaje enviado
  createdById String?    // quien pidió «Sugerir» (null en entrenamiento)
  resolvedById String?
  createdAt DateTime @default(now())
  resolvedAt DateTime?
  @@index([accountId, status, resolvedAt])
  @@index([accountId, conversationId, createdAt])
}
AiAgentConfig.trainingMode Boolean @default(false)
```

Migración `20261216100000_ia_sugerencias`: los dos enums, la tabla, llaves foráneas con borrado en cascada por cuenta y conversación, la columna `trainingMode`, y el **índice único parcial** `AiSuggestion_un_pendiente_idx` sobre `(conversationId) WHERE status = 'PENDING'` (uno pendiente por chat; Prisma no lo expresa, va en el SQL de la migración).

Flujo de resolución (`onUserSent`): lee el mensaje con `messageForSystem`; solo si es `TEXT` con cuerpo; busca la pendiente de esa conversación y cuenta; `classify`; `updateMany where { id, status: 'PENDING' }` (idempotente: dos eventos no resuelven dos veces); guarda `finalText`, `similarity`, `messageId`, `resolvedById`, `resolvedAt`.

Datos sensibles: el texto propuesto y el enviado son datos de la conversación (mismo trato que `Message`); no se escriben en los registros del servidor.

## 5. Estrategia de pruebas (por criterio)

| AC | Nivel | Qué prueba | Qué finge |
| --- | --- | --- | --- |
| AC1 | unitaria (servicio) + e2e HTTP | `create` guarda conversación, texto, modelo, origen; reemplaza la pendiente; `suggest` guarda | el proveedor (`MockProvider`) |
| AC2 | unitaria (métricas y servicio) | texto igual tras normalizar → `SENT_AS_IS` con `messageId` | `InboxService.messageForSystem` |
| AC3 | unitaria | texto editado → `EDITED` con `finalText` y `similarity`; frontera 0.3 y 0.8 | idem |
| AC4 | unitaria (agente) | con `trainingMode`: **`sendAsAi` no se llama**, se crea una `TRAINING` pendiente, y el chat la expone por `GET suggestion`; navegador: el cuadro trae la propuesta con la etiqueta | gateway, cola |
| AC5 | unitaria (agente) | sin `trainingMode`: `autoReply` responde con `sendAsAi`; sin `autoReply` solo analiza | gateway, cola |
| AC6 | unitaria + e2e | `message.received` marca la pendiente `SUPERSEDED`; en entrenamiento se genera una nueva | — |
| AC7 | unitaria + navegador | texto sin relación (<0.3) → `UNUSED`; «Descartar» → `UNUSED` | — |
| AC8 | unitaria (`summarize`) + navegador | acierto sobre las últimas 50; `ready` con ≥30 resueltas y ≥90 %; la tarjeta lo muestra; cambiar el modo no es automático | API simulada en el navegador |
| AC9 | e2e HTTP contra la base de pruebas | otra cuenta → 404; observador 403; asesor sin ese chat → 404; asesor no ve estadísticas (403) | — |
| AC10 | unitaria (agente) | `AiUnavailableError`/`AiBudgetExceededError` en entrenamiento: sin propuesta ni envío, y entrega a una persona como hoy | gateway |

Mutantes que las pruebas deben atrapar: quitar el filtro `accountId` en `pending`/`stats`; llamar a `sendAsAi` en entrenamiento; contar `UNUSED` como acierto; invertir `>=`/`>` en los umbrales; resolver una sugerencia de otra conversación.

## 6. Secuencia

T001 migración y modelo → T002 métricas puras → T003 `messageForSystem` → T004 servicio de sugerencias y oyentes → T005 agente (modo entrenamiento y `suggest` que guarda) → T006 rutas → T007 e2e HTTP → T008 cliente (API, hooks, tipos, tiempo real) → T009 composer → T010 tarjeta «Entrenamiento» → T011 pruebas de navegador → T012 regresión y cierre.

## 7. Riesgos y decisiones abiertas

1. **Cliente en espera en modo entrenamiento** (alto, aceptado): sin envío automático de respaldo. Mitigación: la etiqueta del chat y «Sin responder» ya cuentan; recomendar el horario con equipo.
2. **Parecido por bigramas** puede sobrevalorar textos cortos (alto parecido por poco texto). Mitigación: umbrales como constantes y pruebas de frontera; se ajusta con datos.
3. **Un solo envío por chat entrena** (limitación §1): la muestra crece solo con chats nuevos. Mitigación: botón «Sugerir» sigue registrando.
4. **Migración (nivel 2):** tabla e índice nuevos; panel de tres revisores y aprobación humana del merge.
5. **Privacidad:** textos de clientes guardados en la tabla nueva y enviados al proveedor de IA elegido (decisión de la persona sobre proveedores gratis, registrada en la spec).
6. **No probado con un modelo real:** las pruebas usan `MockProvider`.

## Tasks

<!-- generated by tasks on 2026-12-11; IDs are stable, do not renumber -->

| ID | [P] | Task | Done-check | Depends-on | Trace | Risk |
| --- | --- | --- | --- | --- | --- | --- |
| T001 |  | Añadir `AiSuggestion`, enums, `trainingMode` y la migración con índice único parcial | `backend/test/ia-sugerencias-schema.e2e-spec.ts` verde contra `redzy_e2e_embudos` tras `prisma migrate deploy` (un solo pendiente por chat, valores de estado, columna por defecto `false`, borrado en cascada) | — | AC1 | 2 |
| T002 | [P] | Funciones puras de métricas (`similarity`, `classify`, `isHit`, `summarize`) | `vitest run src/modules/ai/suggestion-metrics.spec.ts` verde incl. fronteras 0.3 / 0.8 / 0.9 / 30 | — | AC2, AC3, AC7, AC8 | 1 |
| T003 | [P] | `InboxService.messageForSystem` | `vitest run src/modules/inbox/inbox.service.mensaje-sistema.spec.ts` verde (filtra por cuenta; null si no existe) | — | AC2 | 1 |
| T004 |  | `AiSuggestionsService`: crear/reemplazar, pendiente, descartar, resolver por `message.sent`, supersede por `message.received`, estadísticas | `vitest run src/modules/ai/ai-suggestions.service.spec.ts` verde (AC1, AC2, AC3, AC6, AC7, idempotencia, filtro de cuenta) | T001, T002, T003 | AC1–AC3, AC6, AC7, AC8 | 1 |
| T005 |  | Agente: modo entrenamiento (no envía, propone) y `suggest` que guarda | `vitest run src/modules/ai/agent.service.entrenamiento.spec.ts` verde: `sendAsAi` no llamado con entrenamiento (AC4), comportamiento actual sin él (AC5), IA caída (AC10) | T004 | AC4, AC5, AC10 | 1 |
| T006 |  | Rutas `GET/DELETE suggestion`, `GET training`, `suggest` con id y `trainingMode` en la configuración | `vitest run src/modules/ai/ai.controller.spec.ts` verde (roles, esquema) | T004, T005 | AC8, AC9 | 1 |
| T007 |  | Prueba de punta a punta HTTP del backend | `vitest run --config ./vitest.config.e2e.ts test/ia-entrenamiento.e2e-spec.ts` verde (otra cuenta 404, observador 403, asesor sin chat 404, estadísticas) | T006 | AC1, AC8, AC9 | 1 |
| T008 |  | Cliente: tipos, API, hooks y refresco en tiempo real | `tsc --noEmit` del frontend sin errores nuevos; `eslint` limpio | T006 | AC4, AC8 | 1 |
| T009 |  | Composer: propuesta pendiente precargada con etiqueta, «Descartar» y botón «Sugerir» registrando | `playwright test e2e/ia-propuesta.spec.ts` verde en 1440 y 390 | T008 | AC4, AC7 | 1 |
| T010 |  | Tarjeta «Entrenamiento» en la página del agente | `playwright test e2e/ia-entrenamiento.spec.ts` verde en 1440 y 390 | T008 | AC8 | 1 |
| T011 |  | Pruebas de navegador de los criterios de interfaz y capturas | ambas specs verdes en los 5 tamaños; capturas revisadas | T009, T010 | AC4, AC7, AC8 | 1 |
| T012 |  | Regresión y cierre: backend completo, lint, build, e2e relacionados, `spec gate`, verify y review | `vitest run` completo verde, `tsc`/`oxlint`/`eslint`/`next build` limpios, panel de tres revisores registrado | todas | todos | 2 |

**T001 — Interfaces**
- Produces: tabla `AiSuggestion` (columnas de §4), enums `AiSuggestionSource`, `AiSuggestionStatus`, columna `AiAgentConfig.trainingMode`.

**T004 — Interfaces**
- Consumes: `InboxService.messageForSystem(accountId, messageId) -> { id, conversationId, type, direction, senderType, body } | null`; `suggestion-metrics.classify`.
- Produces: contrato de `AiSuggestionsService` de §3.

**T005 — Interfaces**
- Consumes: `AiSuggestionsService.create`; `gateway.run`.
- Produces: con `trainingMode`, `runTurn('reply')` no llama a `inbox.sendAsAi`.

## Review Workload Forecast

| Dimension | Forecast | Why |
| --- | --- | --- |
| Estimated changed lines | 1 400–1 900 | servicio, métricas, agente, rutas, cliente y pruebas |
| Files / areas | ~24: backend `ai/`, `inbox/` (1 método), prisma + migración, frontend `ai-agent` e `inbox`, pruebas | tres áreas, un solo dominio |
| Risk | máximo nivel 2 (migración); una tarea nivel 2 | tabla nueva e índice parcial |
| Suggested delivery | single-pr | un solo dominio; el revisor de nivel 2 va al final |

## Revisions

- 2026-12-11 — Quién cambia el modo: se usa la ruta de configuración del agente que ya existe (`OWNER`, `ADMIN`); `MANAGER` lo ve y ve el acierto. La spec decía «dueño, administración y gerencia»; esto lo acota a lo que ya permite la configuración. Registrado en `decisions.md`.
