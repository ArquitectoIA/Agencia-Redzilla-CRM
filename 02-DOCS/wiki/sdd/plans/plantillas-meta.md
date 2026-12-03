---
type: plan
title: Plan — Plantillas de Meta, parte 1
description: Cómo traer las plantillas aprobadas de cada cuenta de WhatsApp y enviarlas.
tags: [sdd, plan, whatsapp, plantillas]
timestamp: 2026-12-03T00:00:00Z
topic: sdd
slug: plantillas-meta
status: approved-autopilot
branch: feat/plantillas-meta
---

# Plan — plantillas-meta

## 0. Reglas globales
- Backend ESM (imports `.js`), zod en entradas, textos en español, toda consulta filtra `accountId`.
- El token de Meta no sale en respuestas, registros ni errores guardados.
- Estructura **admitida**: sin encabezado o encabezado `TEXT`; `BODY`; `FOOTER` opcional; botones `QUICK_REPLY`, `PHONE_NUMBER` o `URL` sin `{{`. Categoría `AUTHENTICATION` y cualquier otro componente: «aún no disponible».
- Canal simulado usa las plantillas locales (`wabaId = ""`). Canal real de WhatsApp usa solo las de su WABA.

## 1. Contexto
Spec `../specs/plantillas-meta.md` (A1–A24). Constitución 2, 3, 4, 7, 10, 13.

Documentación de Meta consultada el 2026-12-03 (`/documentation/business-messaging/whatsapp/…`): `GET /{waba}/message_templates?fields=…&limit=…&after=…` responde `data[]` y `paging.cursors.after` / `paging.next`; componentes `HEADER|BODY|FOOTER|BUTTONS`; envío con `template.components[]` de tipo `header` / `body`, y `parameter_name` en cada parámetro cuando `parameter_format` es `NAMED`. **No confirmado en la documentación:** que los botones fijos no necesiten componente al enviar, y el envío de encabezado con nombre.

## 2. Arquitectura
```text
Ajustes ──POST /templates/sync──► TemplatesService (inbox, dueño de la tabla)
                                     │ pide por WABA
                                     ▼
                              ChannelsService ──► WhatsAppCloudAdapter ──► Meta
Conversación ─GET /conversations/:id/templates─► TemplatesService
Conversación ─POST /conversations/:id/messages─► InboxService ─► deliver ─► ChannelsService.send
Automatización «Enviar plantilla» ─────────────► InboxService.sendTemplateForSystem
```
Decisión principal: las plantillas se **copian** a la base (no se piden a Meta al abrir cada chat). Responde al «botón actualizar» y a la regla de 400 ms (constitución 14). La interpretación de una plantilla vive en un módulo puro, sin base ni red.

## 3. Contratos
- `template-structure.ts` (puro):
  - `parseTemplate(category, components | null, body, parameterFormat) -> { header?, body, footer?, buttons: string[], slots: {key, component: header|body, name}[], unsupported?: string }`. Huecos en orden de aparición, repetidos una sola vez; `key` = `header.<name>` / `body.<name>`.
  - `renderTemplate(structure, values) -> texto final` (encabezado, cuerpo, pie).
  - `sendComponents(structure, values, format) -> components[] | undefined`.
  - `missingSlots(structure, values) -> key[]`.
- `ChannelsService.templateScope(channel) -> { kind: local } | { kind: waba, wabaId } | { kind: none }`.
- `ChannelsService.whatsappAccounts(accountId) -> [{ wabaId | null, channelNames, channels }]` (solo canales reales conectados).
- `ChannelsService.fetchTemplates(channel) -> RemoteTemplate[]`; falla con un mensaje en español. Pagina con `after` (nunca sigue una URL recibida), tope de 50 páginas.
- `TemplatesService.sync() -> { accounts: [{ wabaId, channels, ok, count?, error? }] }`: por WABA; si falla, no toca su lista; si va bien, crea o actualiza y borra las que ya no vienen. Borra también las de WABA que ningún canal usa.
- HTTP: `GET /templates` (todas, con estructura), `POST /templates/sync` (OWNER, ADMIN), `GET /conversations/:id/templates` (solo aprobadas y admitidas de esa conversación), `POST /conversations/:id/messages` con `{ type: "TEMPLATE", templateId, values }`.
- `InboxService.sendTemplateForSystem(accountId, conversationId, name, language?) -> { sent: true } | { sent: false, reason }`.
- `OutboundMessage` de plantilla: `templateName`, `templateLanguage`, `templateComponents`.

## 4. Datos
`MessageTemplate`: nuevos `wabaId String @default("")`, `components Json?`, `parameterFormat String @default("POSITIONAL")`; `TemplateStatus` añade `PAUSED`, `DISABLED`, `OTHER`; la unicidad pasa a `[accountId, wabaId, name, language]`. Migración solo aditiva: las filas existentes quedan como locales.

## 5. Pruebas
| Criterios | Nivel | Qué se simula |
|---|---|---|
| A5–A8, A17, A23, A24 (reglas) | unidad de `template-structure` | nada |
| A1, A2, A10, A11, A19 | unidad de `TemplatesService` y del adaptador | Prisma y `fetch` |
| A3, A4, A12, A13, A15 | unidad con filtro por cuenta y WABA; e2e con base | Meta |
| A6, A8, A20, A21, A22 | unidad de `InboxService` | canal |
| A14, A18 | unidad del motor de automatizaciones | inbox |
| A5, A7, A9, A13, A16, A23 | Playwright con la base de demostración | — |
| Prueba real | número de prueba de Meta | — |

## 6. Tareas
| # | Tarea | Criterios | Riesgo | Hecho cuando | Depende |
|---|---|---|---|---|---|
| T1 | Módulo puro de estructura | A5–A8, A17, A24 | 0 | `pnpm vitest run template-structure` verde | — |
| T2 | Migración y esquema | A3, A4 | 2 | `prisma validate` y `generate` bien | — |
| T3 | Lectura en Meta y alcance por canal (`channels`) | A1, A4, A10, A12 | 1 | pruebas del adaptador y del servicio | T1 |
| T4 | `TemplatesService` y rutas | A1–A4, A10, A11, A19 | 2 | sus pruebas | T2, T3 |
| T5 | Envío desde la conversación | A6–A9, A15, A20–A22 | 1 | sus pruebas | T4 |
| T6 | Automatizaciones | A14, A18 | 1 | pruebas del motor | T5 |
| T7 | Ajustes: lista y botón | A1, A17, A23 | 0 | `pnpm build` y Playwright | T4 |
| T8 | Selector, vista previa y envío | A5, A7, A9, A13, A16 | 1 | `pnpm build` y Playwright | T5 |

## 7. Riesgos
1. Botones fijos o encabezado con nombre rechazados por Meta al enviar → se ve en la prueba real; si falla, pasan a «aún no disponible».
2. Las pruebas con base y Playwright necesitan Docker encendido en este equipo.
3. Otras sesiones cambian la Bandeja a la vez → el selector va en un componente propio; traer `desarrollo` antes de la PR.
4. La cuenta de prueba podría no permitir crear una plantilla con huecos → los huecos quedan probados solo con Meta simulado.

**Aislamiento:** worktree `.worktrees/feat-plantillas-meta`, ya creado. **Vuelta atrás:** revertir la unión; la migración solo añade columnas y valores.

## Análisis cruzado (antes de programar)
Cada criterio A1–A24 tiene tarea y nivel de prueba. A21 y A22 ya se cumplen hoy: se cubren con prueba, sin cambio. Sin contradicciones con la constitución.
