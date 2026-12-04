---
type: plan
title: Plan — Plantillas de Meta, parte 2 (crear, editar y borrar)
description: CÓMO se construye la gestión de plantillas de WhatsApp desde Redzy, con archivos en el encabezado y permiso por persona.
tags: [sdd, plan, whatsapp, plantillas]
timestamp: 2026-12-04T16:00:00Z
topic: sdd
slug: plantillas-gestion
status: approved-autopilot
branch: feat/plantillas-gestion
---

# Plan — Plantillas de Meta, parte 2

> Spec: [plantillas-gestion](../specs/plantillas-gestion.md) (aprobada el 2026-12-04, en autopiloto).

## 0. Restricciones globales (literales)
- Toda consulta lleva `accountId` (constitución 7). Cada ruta nueva tiene prueba de aislamiento.
- El token nunca sale en respuestas, errores ni registros: todo texto de Meta pasa por `replaceAll(token, '***')`, una línea, máximo 500 caracteres.
- Los bytes del archivo nunca se listan ni se registran; solo se sirven por su ruta propia.
- Límites: encabezado de texto 60 y un hueco; cuerpo 1024; pie 60 sin huecos; botón 25; 10 botones, 2 de enlace, 1 de llamada; respuestas rápidas juntas. Imagen JPG/PNG 5 MB; video MP4 16 MB; PDF 16 MB.
- Sin dependencias nuevas. La subida usa `FileInterceptor` de `@nestjs/platform-express` (memoria).
- Identificadores en inglés, textos y comentarios en español. Importaciones con `.js`.

## 1. Contexto
- Parte 1 en `desarrollo`: `MessageTemplate` por `(accountId, wabaId, name, language)`, `parseTemplate`, `TemplatesService.prepare`, `WhatsAppCloudAdapter`.
- Redzy no tiene almacén de archivos: los adjuntos recibidos se piden a Meta por `providerMediaId`.
- Roles: OWNER, ADMIN, MANAGER, ADVISOR, VIEWER. «Asesor» en la spec = MANAGER o ADVISOR.

## 2. Arquitectura
```
Pantallas (Ajustes) ──► TemplatesController ──► TemplateAdminService ──► ChannelsService ──► WhatsAppCloudAdapter ──► Meta
                                                   │        │                                  (whatsapp-template-api.ts)
                                                   │        └─► template-draft.ts (reglas puras)
                                                   └─► Prisma: MessageTemplate, TemplateMedia, Membership
Conversación ──► InboxService.sendFromUser ──► TemplatesService.prepare ──► TemplateMediaService.providerIdFor ──► Meta /media
```
- **Decisión principal:** la copia del archivo vive en Postgres (`TemplateMedia.data`, `Bytes`). Alternativa descartada: reutilizar el enlace de muestra de Meta (caduca) o pedir el archivo en cada envío (rompe automatizaciones).
- El permiso se comprueba en el servicio (`assertCanManage`), no con el decorador de roles: depende de la persona, no solo del rol.

## 3. Contratos
Rutas (todas `@AccountScoped('OWNER','ADMIN','MANAGER','ADVISOR')` salvo la lectura de archivo; las de gestión llaman a `assertCanManage`):
- `GET /templates/management` → `{ canManage, accounts: [{ wabaId, channels: string[] }] }`.
- `POST /templates` (multipart: `data` JSON, `file` opcional) → plantilla creada en estado PENDING.
- `PATCH /templates/:id` (multipart igual, sin `wabaId`, `name`, `language`) → plantilla.
- `DELETE /templates/:id` → 204. `GET /templates/:id/usage` → `{ automations, reminders }`.
- `PUT /templates/:id/media` (multipart `file`) → plantilla. `GET /templates/:id/media` → archivo (miembros que escriben).
- `POST /templates/sync` → ahora por permiso.
- `PATCH /members/:id` acepta `canManageTemplates`; `GET /members` lo devuelve.

Borrador (`template-draft.ts`):
```
TemplateDraft { category: 'UTILITY'|'MARKETING'; header?: {type:'TEXT'; text; example?} | {type:'IMAGE'|'VIDEO'|'DOCUMENT'};
                body; examples: string[]; footer?; buttons: ({type:'QUICK_REPLY'; text} | {type:'URL'; text; url} | {type:'PHONE_NUMBER'; text; phone})[] }
validateDraft(draft) -> string[]            // vacío = válido
draftComponents(draft, headerHandle?) -> components de Meta
checkFile(kind, bytes, mimeType) -> string | null   // tipo real por firma y tamaño
```
Adaptador (opcionales en `ChannelAdapter`): `createTemplate`, `editTemplate`, `deleteTemplate`, `uploadTemplateSample` (carga reanudable; el id de la app sale de `META_APP_ID` o de `GET /app`), `uploadMedia` (`POST /{phone-number-id}/media`), `templateRejection`.

## 4. Datos
Migración `plantillas_gestion` (necesita aprobación humana):
- `Membership.canManageTemplates Boolean @default(false)`.
- `MessageTemplate.metaId String?`, `rejectedReason String?`.
- `TemplateMedia { id, accountId, templateId @unique (cascade), kind AttachmentKind, mimeType, fileName, sizeBytes, data Bytes, providerIds Json @default("{}"), createdAt }`. `providerIds`: por canal, `{ id, at }`; se reutiliza 25 días.
- Sincronizar guarda `metaId` y, para las rechazadas, el motivo. Una plantilla con encabezado de archivo sin `TemplateMedia` queda `unsupported: 'Falta subir el archivo del encabezado'` con `needsMedia`.
- Envío con archivo: `prepare` añade el componente `header` con `{ image|video|document: { id } }` y el mensaje guarda un `MessageAttachment` con ese `providerMediaId` (la Bandeja ya sabe mostrarlo).
- Vuelta atrás: revertir el merge; las columnas y la tabla nuevas no afectan al código anterior. Migración inversa: borrar tabla y columnas.

## 5. Pruebas
| Criterios | Nivel | Qué finge |
|---|---|---|
| B5–B7, B9 reglas y armado | unidad (`template-draft.spec`) | nada |
| B5, B8, B10, B14–B17, B19, B20, B26 llamadas a Meta | unidad del adaptador | `fetch` |
| B1–B4, B13, B18, B21–B23 servicio | unidad con Prisma fingido + e2e con base real | adaptador |
| B11, B12, B25 envío con archivo | unidad de `prepare`/`deliver` + e2e | adaptador |
| B1, B2, B6, B8, B11, B14, B17, B22, B24 pantallas | Playwright en 1366 y 360 | canal simulado + Meta fingido en el servidor de pruebas |
| Prueba real | manual con el número de prueba | nada |

## 6. Secuencia
1. Reglas puras del borrador y lectura de encabezados con archivo.
2. Migración, permiso y miembros.
3. Llamadas a Meta en el adaptador.
4. Servicio y rutas de gestión; sincronizar con `metaId` y motivo.
5. Envío con archivo (prepare, deliver, adjunto).
6. Pantallas: Equipo, lista con acciones, formulario, subir archivo.
7. Pantalla de conversación: vista previa y burbuja con archivo.
8. Verificación de cierre y revisión de 3 lentes.

## 7. Riesgos
1. **El token no sirve para la carga reanudable o `GET /app` no responde.** Impacto: sin plantillas con archivo. Mitigación: variable opcional `META_APP_ID`; error claro; las de texto no dependen de esto. Se comprueba primero en la prueba real.
2. **Base de datos que crece con videos.** Mitigación: topes de tamaño; mudar al almacén de adjuntos cuando exista.
3. **Subidas grandes a través del proxy de Next o del servidor web.** Mitigación: probar 16 MB en local; ajustar el límite del proxy si corta.
4. **Documentación de Meta contradictoria al editar.** Mitigación: se muestra el mensaje de Meta.
5. **Otra sesión toca Ajustes o la Bandeja a la vez.** Mitigación: cambios acotados y unión con `desarrollo` antes de cerrar.

## Tareas
| # | Tarea | Criterios | Riesgo | Hecho cuando |
|---|---|---|---|---|
| T1 | `template-draft.ts` + `parseTemplate` con archivo | B6, B7, B9, B13 | 1 | `pnpm vitest run template-draft template-structure` pasa |
| T2 | Migración, permiso en miembros | B2, B3 | 2 | migración aplica en base nueva; pruebas de `users.service` pasan |
| T3 | Llamadas a Meta (crear, editar, borrar, muestra, archivo, motivo) | B5, B8, B10, B16, B19, B26 | 1 | pruebas del adaptador con `fetch` fingido pasan |
| T4 | `TemplateAdminService` y rutas; sincronizar | B1, B4, B14, B15, B17, B18, B20–B23 | 2 | unidad y e2e de aislamiento por ruta pasan |
| T5 | Envío con archivo | B11, B12, B25 | 2 | unidad y e2e pasan |
| T6 | Pantallas de Ajustes | B1, B2, B5–B9, B14, B17, B22, B24 | 1 | Playwright en 1366 y 360 pasa |
| T7 | Conversación: vista previa y burbuja | B11, B12 | 1 | Playwright pasa |
| T8 | Cierre: verificación, revisión, unión con `desarrollo` | todos | 2 | registro de verificación PASS |
