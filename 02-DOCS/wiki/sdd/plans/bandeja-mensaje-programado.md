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
   InboxService.ingestInbound ──aviso───►│ cancelTextOnInbound   │ cada minuto: runDue
                                                            ▼
                                       InboxService.sendScheduledText ──deliver──► canal (WhatsApp…)
```

Componentes y responsabilidad única:

- **`ScheduledReminder` con `kind = TEXT`** (interno): guarda el mensaje, la hora y el estado; reutiliza `PENDING/SENDING/SENT/FAILED/CANCELED`.
- **`RemindersService`** (interno): crea/reemplaza/cancela el texto programado, calcula el tope y, en `runDue`, ejecuta el nuevo tipo.
- **`InboxService.sendScheduledText`** (interno, nuevo): envía un texto **como lo haría la persona** (mismos efectos que una respuesta humana: pausa del bot, `awaitingSince`, no leído) y revalida ventana y respuesta del cliente al momento de enviar.
- **Aviso de entrada**: `ingestInbound` cancela el texto pendiente de esa conversación al llegar un mensaje del cliente.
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
  - en una sola operación: cancela el TEXT activo anterior de la conversación, crea el nuevo, cierra la tarea siguiente-acción abierta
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
- Flujo de cancelación por respuesta: `ingestInbound` ya actualiza `lastInboundAt`; justo después llama a `cancelTextOnInbound`. Además, el envío revalida (por si el aviso se perdió).
- Reasignación: no cambia nada del mensaje. Si quien lo programó ya no puede enviar (desactivado o sin acceso), el envío falla con nota y el chat queda como no leído para el responsable actual.

## 5. Testing strategy

| Criterio | Nivel | Qué afirma | Qué se simula |
| --- | --- | --- | --- |
| 1 hora tope | Unitaria (servicio, reloj fijo) + navegador | Rechaza `runAt` > cierre − 2 min con `AFTER_WINDOW`; el selector no deja pasar | Reloj; la ventana abierta en el navegador |
| 2 envío único | Integración con base de pruebas | `runDue` entrega una vez y deja `SENT`; segundo `runDue` no repite | Canal falso que cuenta envíos |
| 3 cliente responde | Integración | `ingestInbound` cancela el pendiente, deja nota; `runDue` no envía | Canal falso |
| 4 ventana cerrada | Unitaria + navegador | 422 `WINDOW_CLOSED`; la franja explica | Reloj |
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
4. Enganche en `ingestInbound`.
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
