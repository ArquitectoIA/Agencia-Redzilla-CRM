---
type: plan
title: Plan — Bandeja, «siguiente mensaje» programado
description: CÓMO se construye el siguiente mensaje de texto programado al cliente, reutilizando el programador de recordatorios y respetando la ventana de 24 horas.
tags: [sdd, plan, inbox, scheduled-message]
timestamp: 2026-12-11T14:00:00Z
topic: sdd
slug: bandeja-mensaje-programado
status: draft
branch: feat/bandeja-mensaje-programado
---

# Plan — Bandeja: «siguiente mensaje» programado

> Spec: [bandeja-mensaje-programado](../specs/bandeja-mensaje-programado.md) (aprobada 2026-12-11). Constitución: [constitution](../constitution.md).

## 0. Global constraints (literales)

- La ventana de texto libre es `SERVICE_WINDOW_MS` = 24 h desde `lastInboundAt` (`inbox.service.get` → `window {applies, expiresAt, isOpen}`). Margen de seguridad del tope: **2 minutos** (`MARGEN_DE_VENTANA_MS = 2 * 60 * 1000`).
- Un solo mensaje programado **activo** (PENDING o SENDING) por conversación.
- Un envío interrumpido a la mitad **no se repite** (regla ya existente del programador: pasa a FAILED con nota).
- El prefijo `clientId` del envío programado es `sm:<id>`; se añade a los reservados para que ninguna persona ni la API pública lo use (hoy solo `bc:`).
- Observador (`VIEWER`) no programa. Un asesor solo ve y programa en las conversaciones que ya puede ver (`inbox.get`).
- Textos de la interfaz en español, sin tecnicismos. Archivos con CRLF; imports relativos con `.js`; pruebas con Vitest y Playwright en puertos aparte (3300/4300, base `redzy_e2e_*`).

## 1. Context & constraints

- Spec: criterios 1–9 (hora tope, envío único, cancelación al responder el cliente, ventana cerrada, reemplazo y cancelación, solo lectura, fallo con nota, reinicio sin duplicar, tareas viejas visibles).
- Ya existe un programador por minuto con reclamo atómico, estados y recuperación de interrumpidos: `RemindersService.runDue` (`ScheduledReminder`). Reutilizarlo evita un segundo reloj que mantener.
- Hoy la franja amarilla (`next-action-bar.tsx`) crea una `Task` con `isNextAction`; la IA crea una igual al entregar un chat (`routing.service`, con `suggestedByAi` y `reason`). Nada más la lee (revisado en la aclaración).

## 2. Architecture

```text
 Chat (franja nueva) ──HTTP──► RemindersController ──► RemindersService
                                         │                 │ crea/reemplaza/cancela
                                         │                 ▼
                                         │          ScheduledReminder (kind = TEXT, body)
                                         │                 ▲
   evento «message.received» ─────────►│ cancelTextOnInbound   │ cada minuto: runDue
                                                            ▼
                                       InboxService.sendScheduledText ──deliver──► canal (WhatsApp…)
```

Componentes y responsabilidad única:

- **`ScheduledReminder` con `kind = TEXT`** (interno): guarda el mensaje, la hora y el estado; reutiliza `PENDING/SENDING/SENT/FAILED/CANCELED`.
- **`RemindersService`** (interno): crea/reemplaza/cancela el texto programado, calcula el tope y, en `runDue`, ejecuta el nuevo tipo.
- **`InboxService.sendScheduledText`** (interno, nuevo): envía un texto **como lo haría la persona** (mismos efectos que una respuesta humana: pausa del bot, `awaitingSince`, no leído) y revalida ventana y respuesta del cliente al momento de enviar.
- **Aviso de entrada**: `RemindersService` escucha el evento de dominio `message.received` (ya lo publica `ingestInbound`) y cancela el texto pendiente de esa conversación. `InboxService` **no** llama a `RemindersService` (sería un ciclo entre módulos: Reminders ya depende de Inbox).
- **Franja del chat** (`next-message-bar.tsx`, reemplaza a `next-action-bar.tsx`): cuatro estados — invitar a programar, mostrar el pendiente (Cambiar/Cancelar), ventana cerrada, y tarea heredada o sugerida por la IA.

**Decisión principal: reutilizar `ScheduledReminder` en vez de un modelo nuevo.** Alternativa: tabla `ScheduledMessage` aparte. Cuesta duplicar reclamo, recuperación de interrumpidos y limpieza, y dejaría dos relojes por minuto. Con el modelo existente solo se suma un tipo, una columna y una regla de unicidad. Recomendación: reutilizar. Contra: la lista de recordatorios mezcla tipos; se filtra por `kind`.

**Decisión secundaria: la IA y las tareas viejas no cambian de forma.** La entrega de la IA sigue creando su `Task` sugerida; la franja la muestra como «Sugerido por la IA» con el botón «Usar este texto», que rellena el formulario. Programar un mensaje cierra esa tarea (como hoy reemplazar una). Las tareas abiertas de antes se muestran igual, con «Hecha» y «Programar mensaje». Así no se migra nada y se cumple el criterio 9.

## 3. Interfaces & contracts

Servicio de recordatorios (contrato, sin sintaxis):

```text
scheduleText(conversationId, { body: string(1..4096), runAt: Date }) -> ScheduledReminder
  - exige: no observador; conversación visible; canal que puede enviar (mismas razones que enviar un texto)
  - runAt futura; si el canal tiene ventana: ventana abierta y runAt <= expiresAt - 2 min  (si no: 422 AFTER_WINDOW / WINDOW_CLOSED)
  - sin ventana en el canal: tope de 1 año como los recordatorios
  - en una sola operación: cancela el TEXT activo anterior de la conversación y crea el nuevo; después pide a `TasksService.dismissNextAction(accountId, conversationId)` (método nuevo y exportado) que cierre la tarea siguiente-acción abierta — Reminders no toca la tabla de tareas
  - nunca deja dos activos (también protegido en la base)
activeText(conversationId) -> ScheduledReminder | null
cancelText(conversationId, id) -> void      (idempotente; solo PENDING)
cancelTextOnInbound(accountId, conversationId) -> number   (cancela PENDING con nota «Se canceló el mensaje programado porque el cliente respondió»)
```

Rutas (nuevas, junto a las de recordatorios): `PUT conversations/:id/next-message` (crea o reemplaza), `GET conversations/:id/next-message`, `DELETE conversations/:id/next-message`. Errores con `code` estable: `WINDOW_CLOSED`, `AFTER_WINDOW` (con el tope en el mensaje), `NO_RECIPIENT`, y los de bloqueo de envío ya existentes.

`InboxService.sendScheduledText(accountId, userId, conversationId, body, scheduledId)`:

```text
  - revalida: ventana abierta (si aplica) y que el cliente no escribió después de createdAt  → si no, { sent:false, reason }
  - entrega TEXT con senderType USER, senderUserId = quien programó, clientId = "sm:<id>"  (choque único = ya se envió: éxito)
  - mismos efectos posteriores que una respuesta humana
```

La franja usa `window.expiresAt` (ya viene con la conversación) para el tope del selector y consulta `GET next-message`; se refresca con el evento de conversación que ya existe.

## 4. Data model & flow

- `ScheduledReminder`: nuevo valor de `ReminderKind` = `TEXT`; nueva columna `body` (texto, solo para `TEXT`; en `label` se guarda un extracto de 60 caracteres para las notas).
- **Unicidad:** índice único parcial en la base sobre `conversationId` cuando `kind = 'TEXT'` y estado `PENDING` o `SENDING`. (Prisma no lo expresa: va en SQL dentro de la migración.)
- Migración: aditiva (valor de enum, columna nula, índice); sin datos que mover; reversible quitando el índice y la columna.
- Flujo de envío: `runDue` toma el TEXT vencido (reclamo atómico) → `sendScheduledText` → `SENT` + nota «⏰ Mensaje programado enviado» / `FAILED` + nota con el motivo + chat como no leído para quien lo programó (las mismas rutas que ya usan los recordatorios).
- Flujo de cancelación por respuesta: `ingestInbound` actualiza `lastInboundAt` y publica `message.received`; el oyente de Reminders cancela el pendiente. Como el oyente corre aparte, el envío **revalida** siempre (si el cliente escribió después de programar, no sale): esa revisión es la garantía, el oyente solo hace que se vea al instante.
- Reasignación: no cambia nada del mensaje. Si quien lo programó ya no puede enviar (desactivado o sin acceso), el mensaje **no sale**: queda como fallido con una nota que lo dice y el chat se ve como no leído para el responsable actual. (La spec lo llama «se cancela con nota»; el resultado para el cliente y para el equipo es el mismo y se deja como fallido para que sea visible.)

## 5. Testing strategy

| Criterio | Nivel | Qué afirma | Qué se simula |
| --- | --- | --- | --- |
| 1 hora tope | Unitaria (servicio, reloj fijo) + navegador | Rechaza `runAt` > cierre − 2 min con `AFTER_WINDOW`; el selector no deja pasar | Reloj; la ventana abierta en el navegador |
| 2 envío único | Integración con base de pruebas | `runDue` entrega una vez y deja `SENT`; segundo `runDue` no repite | Canal falso que cuenta envíos |
| 3 cliente responde | Integración | `ingestInbound` cancela el pendiente, deja nota; `runDue` no envía | Canal falso |
| 4 ventana cerrada | Unitaria + navegador | 422 `WINDOW_CLOSED`; la franja explica | Reloj |
| Canal sin ventana | Unitaria | `scheduleText` no aplica tope de 24 h (solo el de 1 año) | Canal sin ventana |
| Aislamiento por cuenta (regla 7) | Integración | Otra cuenta recibe 404 en `GET/PUT/DELETE next-message` | Dos cuentas de prueba |
| 5 reemplazo/cancelar | Unitaria + integración | Un solo activo; el índice único impide dos en carrera (dos llamadas a la vez) | — |
| 6 solo lectura | Navegador | Sin franja | — |
| 7 fallo | Unitaria | `FAILED` + nota + no leído | Canal que falla |
| 8 reinicio | Integración | Un `SENDING` viejo pasa a `FAILED` sin reenviar; el choque de `clientId` cuenta como ya enviado | Reloj |
| 9 tareas viejas | Navegador | Tarea abierta visible con «Hecha»; programar la cierra | — |

Navegador en 5 tamaños de pantalla (los del proyecto), con capturas de la franja. Lo que depende de Meta de verdad queda «no probado con Meta».

## 6. Sequencing & dependencies

1. Migración (enum, columna, índice) y pruebas del esquema. → bloquea todo lo demás del servidor.
2. `InboxService.sendScheduledText` + reserva del prefijo `sm:`.
3. `RemindersService` (`scheduleText`, `activeText`, `cancelText`, ejecución en `runDue`, cancelación por respuesta) + rutas.
4. Oyente de `message.received` en Reminders (sin cambios en `ingestInbound`) y `TasksService.dismissNextAction`.
5. Franja nueva en el chat (hook, formulario con tope, estados, tarea heredada/IA) y retiro de `next-action-bar.tsx`.
6. Pruebas de navegador, regresión del chat y capturas.
7. Cierre: verificación, revisión, documentos, PR con base `desarrollo`.

2→3→4 son seguidos (mismos archivos); 5 puede ir en paralelo con 2–4 una vez fijado el contrato de la sección 3.

## 7. Risks & open decisions

1. **Mensaje duplicado o perdido (alto).** Disparador: reinicio a mitad de envío o dos servidores. Impacto: un cliente recibe dos veces el mismo texto. Mitigación: reclamo atómico existente, `clientId` único `sm:<id>`, interrumpido = fallo sin reenviar, prueba de reinicio (criterio 8).
2. **Migración con índice parcial (medio).** El índice no lo gestiona Prisma; una regeneración lo podría perder. Mitigación: queda en el SQL de la migración con una prueba que intenta crear dos activos; es **nivel 2** en `rsc risk` (esquema), así que lleva panel de revisión y la fusión la aprueba la persona, como siempre.
3. **Desfase de reloj en el tope (bajo).** El programador corre por minuto; el margen de 2 minutos lo absorbe. Si en la práctica sale tarde, el envío revalida y falla con nota (no se manda fuera de ventana).
4. **Chat que ya no puede recibir texto libre por otra razón** (número retirado, canal desconectado). Mitigación: el envío revalida las mismas razones que el envío manual y falla con nota.
5. **Dos caminos para programar** (este y «Programar recordatorio»). Aceptado en la spec; se revisa después.
6. **Abierto (no bloquea):** textos exactos de las notas y de la franja; se afinan al ver la pantalla.

## Isolation

Trabajo ya aislado en el worktree `.worktrees/feat-bandeja-mensaje-programado` (rama `feat/bandeja-mensaje-programado`, base `desarrollo`).

## Tasks
<!-- generated by tasks on 2026-12-11; IDs are stable, do not renumber. Comandos desde `backend/` o `frontend/` con `node node_modules/<paquete>/…` -->

| ID | [P] | Task | Done-check | Depends-on | Trace | Risk |
| --- | --- | --- | --- | --- | --- | --- |
| T001 |  | Escribir la prueba roja del esquema: dos textos activos en una conversación se rechazan en la base | `vitest run src/modules/reminders/reminders.esquema.spec.ts` falla por falta de columna/índice | — | AC5, AC8 | 2 |
| T002 |  | Añadir `TEXT` a `ReminderKind`, columna `body` e índice único parcial (migración) | `prisma migrate deploy` en la base de pruebas aplica limpio; T001 en verde | T001 | AC5, AC8 | 2 |
| T003 |  | Escribir pruebas rojas de `sendScheduledText` (ventana cerrada, cliente respondió después, `clientId sm:`, choque = ya enviado) | `vitest run src/modules/inbox/inbox.service.mensaje-programado.spec.ts` falla: no existe el método | T002 | AC2, AC4, AC8 | 1 |
| T004 |  | Implementar `sendScheduledText` y reservar el prefijo `sm:` | T003 en verde; `vitest run src/modules/inbox` sin regresiones | T003 | AC2, AC4, AC8 | 1 |
| T005 |  | Escribir pruebas rojas de `scheduleText`/`cancelText`/`activeText` (tope −2 min, `WINDOW_CLOSED`, `AFTER_WINDOW`, canal sin ventana, reemplazo, carrera de dos, solo lectura, otra cuenta = 404, pide cerrar la tarea siguiente-acción a `TasksService`) | `vitest run src/modules/reminders/reminders.mensaje.spec.ts` falla | T002 | AC1, AC4, AC5, AC6, AC9 | 1 |
| T006 |  | Implementar `scheduleText`/`cancelText`/`activeText` y las rutas `next-message` (la tarea se cierra por `TasksService.dismissNextAction`, que se crea aquí) | T005 en verde; `GET/PUT/DELETE` responden con los códigos de la sección 3 | T005 | AC1, AC4, AC5, AC6, AC9 | 1 |
| T007 |  | Escribir pruebas rojas de ejecución en `runDue` (envío único, segundo ciclo no repite, `SENT` + nota, fallo + nota + no leído, `SENDING` viejo → `FAILED` sin reenviar) | `vitest run src/modules/reminders/reminders.service.spec.ts` falla en los casos nuevos | T004, T006 | AC2, AC7, AC8 | 1 |
| T008 |  | Ejecutar el tipo `TEXT` dentro de `runDue` | T007 en verde; los casos FLOW/TEMPLATE de siempre siguen verdes | T007 | AC2, AC7, AC8 | 1 |
| T009 |  | Prueba roja + oyente de `message.received` en Reminders que cancela el texto pendiente y deja la nota; `TasksService.dismissNextAction` | `vitest run src/modules/reminders/reminders.respuesta-cancela.spec.ts` rojo y luego verde; `vitest run src/modules/tasks` sin regresiones | T006 | AC3, AC9 | 1 |
| T010 | [P] | Hook y cliente de la API de `next-message` en el frontend (tipos exactos de la sección 3) | `tsc --noEmit` limpio; prueba del hook | T006 | AC1–AC5 | 1 |
| T011 |  | Franja nueva `next-message-bar.tsx`: invitar, pendiente (Cambiar/Cancelar), ventana cerrada, tarea heredada o sugerida por la IA («Usar este texto»), tope en el selector; retirar `next-action-bar.tsx` | `eslint` y `tsc` limpios; capturas a 1440 y 390 revisadas | T010 | AC1, AC4, AC5, AC6, AC9 | 1 |
| T012 |  | Pruebas de navegador de la franja (5 tamaños): tope, programar, cambiar, cancelar, ventana cerrada, solo lectura, tarea heredada | `playwright test e2e/siguiente-mensaje.spec.ts` verde en los 5 proyectos | T011, T008 | AC1, AC4, AC5, AC6, AC9 | 1 |
| T013 |  | Regresión: chat, recordatorios, bandeja y conversaciones vencidas | `vitest run` de `inbox`, `reminders`, `tasks`, `routing` y los e2e de chat/recordatorio sin fallos nuevos | T012, T009 | todos | 1 |
| T014 |  | Cierre: todo en verde, wiki y decisiones al día, PR con base `desarrollo` | todas las filas anteriores marcadas; controles de la constitución limpios | todas | todos | — |

**T002 — Interfaces**
- Produces: `ReminderKind.TEXT`; `ScheduledReminder.body: string | null`; índice único `(conversationId)` donde `kind='TEXT' AND status IN ('PENDING','SENDING')`.

**T004 — Interfaces**
- Produces: `sendScheduledText(accountId: string, userId: string, conversationId: string, body: string, scheduledId: string): Promise<{ sent: true } | { sent: false; reason: string }>`; `clientId = "sm:" + scheduledId`.

**T006 — Interfaces**
- Produces: `PUT conversations/:id/next-message {body: string(1..4096), runAt: ISO} → ScheduledReminder`; `GET conversations/:id/next-message → ScheduledReminder | null`; `DELETE conversations/:id/next-message → 204`; errores `{ code: 'WINDOW_CLOSED' | 'AFTER_WINDOW' | 'NO_RECIPIENT', message }`.

## Review Workload Forecast

| Dimension | Forecast | Why |
| --- | --- | --- |
| Estimated changed lines | 900–1 300 | migración, 2 servicios, 3 rutas, franja nueva, ~6 archivos de pruebas |
| Files / areas | ~16: migración, esquema, inbox, reminders, frontend (franja, hook, API), pruebas, docs | |
| Risk | máximo nivel 2; 2 tareas de nivel 2 (T001–T002, migración) | migración ⇒ panel de tres revisores y aprobación humana |
| Suggested delivery | ask-on-risk: un solo PR, con la migración revisada primero | pasa de 400 líneas, pero las partes dependen unas de otras |

## Revisions

- 2026-12-11 · Tras `analyze` (BLOCKED, regla 4 y regla 7 de la constitución): la cancelación por respuesta pasa a un oyente del evento `message.received` (evita el ciclo Inbox↔Reminders); Reminders cierra la tarea por `TasksService.dismissNextAction` en vez de tocar la tabla; se añaden las pruebas de aislamiento por cuenta y de canal sin ventana; se aclara qué pasa si quien programó ya no puede enviar.
