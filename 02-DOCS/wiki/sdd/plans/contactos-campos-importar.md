---
type: plan
title: Plan — Contactos: campos personalizados, importar desde archivo y quién ve cada contacto
description: CÓMO se construye la entrega 7 — modelo de campos, regla única de visibilidad de contactos, importador en Contactos y difusiones solo por filtros con datos de campos.
tags: [sdd, plan, contactos, difusiones, campos-personalizados]
timestamp: 2026-12-07T17:00:00Z
topic: sdd
slug: contactos-campos-importar
status: draft
---

# Plan — Contactos: campos personalizados, importar y visibilidad

Spec: `../specs/contactos-campos-importar.md` (C1 a C35). Punto de partida del código: `bd67c15`.

## 0. Restricciones globales (valen para toda tarea, textuales)

- Nunca ejecutar comandos que creen, borren o vacíen bases o tablas, ni `pnpm db:seed`, ni `prisma migrate dev` / `reset`. Migraciones: SQL aditivo escrito a mano + `pnpm exec prisma migrate deploy`. Nada con DROP: si algo lo exige, parar y preguntar.
- No leer, imprimir ni pasar secretos de `backend/.env`.
- Ningún envío real: Meta siempre con doble; nunca `POST /api/broadcasts` sin `at` a un servidor real.
- Sin `git push`, PR ni merge por agentes. Commits con gitmoji en español, sin firma ni pie de IA. Base de toda PR: `desarrollo`.
- No ejecutar `pnpm build` del backend con el servidor de vista previa encendido. No correr e2e del backend y Playwright a la vez.
- Aislamiento entre empresas: toda consulta nueva filtra por `accountId` del contexto. Toda tabla nueva lleva `accountId`.
- Topes de la spec: nombre de campo 60, descripción 200, valor de texto 1 000, 50 campos por empresa, archivo 5 MB y 5 000 filas.
- Textos de fila al importar (exactos): «Creado», «Actualizado», «Este contacto ya está registrado y asignado a otra persona», «Sin teléfono», «El teléfono no es válido», «Repetido en el archivo».

## 1. Contexto y restricciones

- Roles: `OWNER, ADMIN, MANAGER, ADVISOR, VIEWER` (`users.prisma`). «Jefes» = los tres primeros.
- Hoy el recorte del asesor es `ownerId = userId` (`identity.service.ts:476`, `findPersonIds :303`) y el observador ve todo (`tenant-context.ts:48`). La spec lo cambia solo para contactos y audiencia (C8 a C13, C27, C28).
- `Person.customFields` (JSON libre) existe, sin definiciones, y sale por la API pública: no se toca.
- El importador vive en `broadcasts/` (`imports.service.ts`, `imports.controller.ts`, `import-reader.ts`, `import-queue.ts`, `import-rate.ts`) con tablas `ContactImport` / `ContactImportRow`.
- Los valores de los datos variables se calculan al crear la difusión y se guardan en `BroadcastRecipient.values`; una programada ya creada no vuelve a leer el archivo. No hay ninguna programada con archivo (confirmado 2026-12-07).

## 2. Arquitectura

```text
            ┌──────────────┐   definiciones    ┌───────────────────┐
 Campos ───▶│ contact-fields│◀─────────────────│ contacts (API)     │
 (pantalla) │  (módulo nuevo)│  valores por     │  lista / ficha /   │
            └──────┬───────┘   contacto        │  escrituras        │
                   │ valores                    └─────────┬─────────┘
                   ▼                                      │ alcance
            ┌──────────────┐  alcance de contactos  ┌─────▼─────────┐
 Importar ─▶│ contacts/import│──────────────────────▶│ contact-scope  │ (función pura)
 (pantalla) │ (movido)      │                        └─────▲─────────┘
            └──────────────┘                              │
                                                    ┌─────┴─────────┐
 Difusiones ───────────────────────────────────────▶│ broadcasts     │
 (asistente: solo filtros, dato «campo»)            │ audience/vars  │
                                                    └───────────────┘
```

- **contact-fields** (nuevo módulo interno): dueño de las definiciones de campos y de sus valores. Único que escribe esas tablas.
- **contact-scope** (función pura en `common/context`): dado el rol y el usuario devuelve el recorte de contactos. Único lugar donde vive la regla de la spec.
- **contacts/import**: el importador movido de `broadcasts/`. Reutiliza lector, fila de espera y límites tal cual.
- **broadcasts**: deja de conocer archivos; pide valores de campos a contact-fields.

**Decisión principal: los valores van en tabla propia, no en el JSON `Person.customFields`.** Motivo: la spec pide contar cuántos contactos tienen un campo (C5), borrarlos todos al eliminar el campo, tipos por campo y unicidad; en un JSON eso son barridos de toda la tabla y no hay integridad. Coste: una tabla más y una unión al leer la ficha. El JSON viejo queda intacto para la API pública.

**Segunda decisión: la regla nueva NO cambia `isAdvisorScoped`.** Bandeja, embudo y tareas siguen usándola. Contactos y audiencia pasan a usar `contactScope`. Así el cambio no se filtra a secciones fuera de alcance; la entrega posterior solo tendrá que reemplazar usos.

## 3. Interfaces y contratos

```text
contactScope(scope) -> { all: true } | { ownerIn: [null, userId] } | { ownerIn: [null] }
  - OWNER/ADMIN/MANAGER -> all
  - ADVISOR -> públicos y suyos
  - VIEWER -> solo públicos
canWriteContact(scope, person) -> boolean   // lo ve y no es VIEWER
canAssignContact(scope) -> boolean          // solo jefes
```

Campos (`/api/contact-fields`):
```text
GET    /                -> [{id,name,type,description,contacts}]        cualquier rol
POST   / {name,type,description?} -> 201 campo                           jefes y asesor
PATCH  /:id {name?,description?}  -> campo                               jefes
DELETE /:id                       -> 204                                 jefes
  errores: 409 FIELD_NAME_TAKEN · 422 FIELD_LIMIT_REACHED (50) · 409 FIELD_IN_USE {broadcasts:[nombre]} · 404
  type: TEXT | NUMBER | DATE | BOOLEAN, inmutable
PUT    /api/contacts/:id/fields {values:{[fieldId]: string|number|boolean|null}} -> valores del contacto
  - exige canWriteContact; null o '' borra el valor; valor no vacío que no cumple el tipo -> 400 `FIELD_VALUE_INVALID` {fields:[{fieldId,name}]} con todos los culpables, todo o nada (la importación, en cambio, lo deja vacío y avisa)
```
Forma guardada de un valor: texto canónico (`NUMBER` como lo escribió, normalizado; `DATE` `AAAA-MM-DD`; `BOOLEAN` `true|false`). Función pura `coerceFieldValue(type, raw) -> string | null`.

Contactos:
```text
GET /api/contacts            aplica contactScope; cada item trae fields:{[fieldId]:valor}
GET /api/contacts/:id        fuera de alcance -> 404
POST /api/contacts {..., ownerId?: string|null}   jefe elige; asesor siempre él mismo
PATCH y demás escrituras     exigen canWriteContact; ownerId solo con canAssignContact
tags.tagPerson/untagPerson   exigen canWriteContact
```

Importar (`/api/contacts/imports`, sin permiso de difusiones; VIEWER 403):
```text
POST /read (multipart file) -> {importId,fileName,columns,sample,rows,suggested:{phoneColumn?,nameColumn?}}
POST /:id/confirm {phoneColumn,nameColumn?,fields:[{column,fieldId}|{column,create:{name,type,description?}}],
                   tag?:{id}|{name}, ownerId?: string|null}
  -> {created,updated,rejectedCount,rejected:[{row,reason}](≤500),truncated,
      emptied:[{fieldId,name,count}], tag?:{id,name}}
  reason: NO_PHONE | INVALID_PHONE | DUPLICATE | ASSIGNED_TO_OTHER
  - asesor: ownerId se ignora (queda él); contacto existente con otro responsable -> ASSIGNED_TO_OTHER
  - existente visible: no cambia nombre ni responsable; guarda campos (celda vacía no borra) y etiqueta
  - idempotente: repetir no duplica
DELETE /:id -> 204 (solo sin confirmar)
```
Se conservan los códigos de error del lector y los límites (10/min, 20 pendientes, fila 3/2, 24 h).

Difusiones:
```text
variable: {kind:'FIELD',field:'firstName'|'name',fallback} | {kind:'CUSTOM',fieldId,fallback} | {kind:'TEXT',text}
audience: {filters?, all?}            // importId y kind COLUMN -> 400 en crear y en preview
audiencia y cuenta previa usan contactScope de quien crea
```
Las rutas `/api/broadcasts/imports/*` se retiran.

## 4. Modelo de datos y flujo

Migración aditiva `…_campos_de_contacto`:
- enum `ContactFieldType { TEXT NUMBER DATE BOOLEAN }`.
- `ContactField(id, accountId, name, nameKey, type, description?, createdById, createdAt, updatedAt)`; único `(accountId, nameKey)`; `nameKey` = nombre sin espacios sobrantes, en minúsculas.
- `ContactFieldValue(id, accountId, personId, fieldId, value, updatedAt)`; único `(personId, fieldId)`; índices `(accountId, fieldId)`; borrado en cascada desde campo y desde persona.
- `ContactImport`: columnas nuevas opcionales `fieldMap Json?`, `ownerId String?`, `created Int?`, `updated Int?`. Nada se borra; `ContactImportRow` sigue igual.

Flujo de importar: leer → guardar filas (como hoy) → confirmar: clasificar teléfonos → resolver existentes con su responsable → crear nuevos por lotes de 500 con el responsable elegido → escribir valores por lotes (`createMany` + actualización por conflicto) → etiqueta por lotes → auditoría. Publica `contact.created` por lotes; no emite `lead.tagged`.

Fusión de contactos: al fusionar, los valores del absorbido pasan al que queda solo donde este no tenga valor.

## 5. Estrategia de pruebas

| Criterios | Nivel | Qué afirma | Qué finge |
|---|---|---|---|
| C1–C6, C2b | e2e servidor, base real | permisos por rol, unicidad, tope, borrado en cascada con conteo, bloqueo por difusión programada | nada |
| `coerceFieldValue`, `contactScope` | unidad | tabla de casos por tipo y por rol | — |
| C8–C13 | e2e servidor, base real | lista, ficha y cada escritura por rol; dos empresas | nada |
| C14–C24, C2c | e2e servidor, base real, archivo CSV fabricado | cada fila de la tabla de resultados, etiqueta, responsable, idempotencia, valores vaciados | nada |
| C25–C29 | e2e servidor, base real | rechazo de archivo/COLUMN, valor de campo y reserva en lo que recibe Meta, audiencia por rol | Meta (doble existente) |
| C2d, C7, C23 y flujos | Playwright, 5 anchos | sección Campos, importar, nuevo contacto, asistente sin archivo | Meta; envíos reales cortados por `red-de-envios.ts` |
| C31–C33 | e2e servidor, base real; Playwright para C33 | borrar etiqueta, etapa o canal en uso por una programada da 409 y no borra nada; tras cancelar, se borra | nada |
| C30 | suites completas | nada se rompe | — |
| prueba real | manual en servidor de desarrollo | filtros + campo, programada por reloj real, respuesta que reabre | nada |

Cada prueba nueva demuestra su rojo (mutación revertida).

## 6. Secuencia y dependencias

1. **PR A — servidor: campos y visibilidad** (T1–T3). Base de todo.
2. **PR B — servidor: importar en Contactos y difusiones** (T4–T6). Depende de A.
3. **Bocetos de pantalla aprobados por la persona responsable** (T7). Puede ir en paralelo con B.
4. **PR C — pantallas** (T8–T10). Depende de B y de T7.
5. **PR D — cierre y prueba real** (T11).

## 7. Riesgos y decisiones abiertas

| # | Riesgo | Disparador | Impacto | Mitigación |
|---|---|---|---|---|
| 1 | Fuga entre roles: una ruta de contactos queda sin el recorte nuevo | Escrituras que hoy solo miran la cuenta (`ensure()`), etiquetas, sugerencias, fusión | Un asesor edita o ve lo ajeno | Una sola función de alcance; prueba e2e por CADA ruta de `contacts.controller` y `tags.controller`; lente de seguridad en la revisión |
| 2 | El asesor gana alcance en difusiones (públicos) | C27 | Envíos a más gente de la esperada | Cuenta previa visible; prueba con públicos, suyos y ajenos |
| 3 | Retirar el archivo rompe difusiones viejas en la lista | Difusiones enviadas con `audience.importId` guardado | Error al listar | Lectura tolerante de lo guardado; prueba con una fila antigua |
| 4 | Importar 5 000 filas × varios campos satura conexiones | Confirmación grande | Lentitud, 503 | Lotes de 500, fila 3/2 existente, prueba con 5 000 × 5 campos |
| 5 | Visibilidad incoherente Contactos ↔ Bandeja | Contacto público con chat sin asignar | Confusión del asesor | Declarado en la spec; entrega posterior obligatoria |
| 6 | Reasignar un chat cambia el responsable del contacto (`routing.service.ts:67`) | Uso diario | Un contacto público deja de serlo sin que nadie lo decida | No se toca aquí; anotado en la cola de decisiones |

Rollback: las migraciones son aditivas; volver atrás es desplegar la versión anterior. Las tablas nuevas quedan sin uso.

## Tareas

| T | Tarea | Hecho cuando | Cubre | Riesgo | Depende |
|---|---|---|---|---|---|
| T1 | Migración y módulo `contact-fields`: definiciones (CRUD, permisos, tope, unicidad) y `coerceFieldValue` | e2e C1–C3, C5, C6 verdes; unidad de `coerceFieldValue` por tipo; `prisma migrate deploy` aplica | C1–C3, C5, C6 | 2 (migración) | — |
| T2 | `contactScope` y su uso en lista, ficha y TODAS las escrituras de contactos y etiquetas; `ownerId` al crear | e2e por ruta y rol, dos empresas | C8–C13 | 2 (permisos) | — |
| T3 | Valores de campos por contacto (`PUT /contacts/:id/fields`, en lista y ficha, fusión) | e2e C4, C7, C2b | C4, C7, C2b | 1 | T1, T2 |
| T4 | Mover el importador a `contacts/imports`, sin permiso de difusiones; motivos nuevos por fila | e2e C17, C23, C24; las pruebas del lector siguen verdes | C17, C23, C24 | 2 | T2 |
| T5 | Confirmar con campos, etiqueta elegida o nueva y responsable; resumen creados/actualizados/vaciados | e2e C14–C16, C18–C22, C2c; 5 000 × 5 campos | C14–C22, C2c | 2 | T3, T4 |
| T6 | Difusiones: variable `CUSTOM`, quitar archivo y `COLUMN`, audiencia con `contactScope`, bloqueo de borrar campo en uso | e2e C25–C29; lista tolera difusiones viejas | C25–C29, C6 | 2 | T3 |
| T6b | Bloqueo de borrar etiqueta, etapa o canal que usa el filtro de una difusión programada: consulta única en `broadcasts` (`scheduledUsing(accountId, {tagId|stageId|channelId})`) que llaman los tres borrados; error 409 `IN_USE_BY_BROADCAST {broadcasts:[nombre]}` | e2e C31, C32: rechaza, nombra la difusión, no borra; tras cancelar, borra; otra empresa no interfiere | C31, C32 | 1 | — |
| T3b | Decisiones de revisión: `coerceNumber` con formato colombiano y fusión por sugerencia solo con el mismo responsable para asesores | unidad por cada fila de C34; e2e C35 con rojo demostrado | C34, C35 | 1 | T3 |
| T7 | Bocetos de Campos, Importar, Nuevo contacto y paso Datos; aprobación de la persona responsable | aprobación escrita en el progreso | referencia | 0 | — |
| T8 | Pantalla «Campos» en el menú lateral y campos en la ficha del contacto | Playwright 5 anchos | C2d, C7 | 1 | T3, T7 |
| T9 | «Importar contactos» en Contactos; «Nuevo contacto» con público/asignado; lista con alcance | Playwright 5 anchos | C14–C24 (pantalla) | 1 | T5, T7 |
| T10 | Asistente de difusiones sin archivo y con dato «campo personalizado» | Playwright 5 anchos; se retiran las pruebas de archivo | C25, C26, C33 | 1 | T6, T7 |
| T11 | Cierre: suites completas en 0, verificación C1–C35, prueba real con Meta | documento de verificación; panel de 3 lentes | C30 y todos | 2 | todo |
