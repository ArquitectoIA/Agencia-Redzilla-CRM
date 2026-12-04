---
type: plan
title: Plan — Sonido, silenciar y favoritos en la Bandeja
description: Cómo se construye el tono de mensaje nuevo, el silencio por chat y general, y los favoritos con filtro en Listas.
tags: [sdd, plan, bandeja, sonido, silenciar, favoritos]
timestamp: 2026-12-04T01:00:00Z
topic: sdd
slug: bandeja-sonido-silenciar-favoritos
status: draft
branch: feat/bandeja-sonido-silenciar-favoritos
---

# Plan — Sonido, silenciar y favoritos en la Bandeja

> Spec: [../specs/bandeja-sonido-silenciar-favoritos.md](../specs/bandeja-sonido-silenciar-favoritos.md) · Constitution: [../constitution.md](../constitution.md) · Status: borrador
> Last updated: 2026-12-04

## 0. Global Constraints
- **Pila:** NestJS 12, Prisma 7, PostgreSQL 16, Socket.IO en `backend/`; Next.js 16, React 19, Tailwind 4, TanStack Query en `frontend/` (constitución 1). Sin librerías nuevas.
- **Pruebas:** todo comportamiento nuevo trae su prueba: Vitest en `backend/`, Playwright en `frontend/`; pasan `pnpm lint`, `pnpm test`, `pnpm build` (backend) y `pnpm lint`, `pnpm build`, `pnpm test:e2e` (frontend) antes del PR (constitución 2).
- **Validación y estilo:** entradas con zod, imports relativos del backend terminan en `.js`, textos de la interfaz en español, commits con gitmoji (constitución 3).
- **Módulos:** un módulo no toca las tablas de otro; usa el servicio que ese módulo exporta (constitución 4). El módulo `notifications` ya depende de `InboxService`.
- **Cuentas:** toda tabla lleva `accountId` y toda consulta lo filtra; cada endpoint nuevo trae prueba de que otra cuenta no accede (constitución 7).
- **Migraciones:** nivel 2 de `rsc risk`: necesitan aprobación humana del merge (constitución 5).
- **Autoría:** ningún commit ni PR con firma o pie de IA; PR con base `desarrollo` (constitución 6, CLAUDE.md).
- **UX:** contraste AA, áreas táctiles amplias, funciona en móvil; acción percibida en menos de 400 ms (constitución 13 y 14).
- **Duraciones de silencio:** exactamente `8h`, `1w` y `always`.
- **Topes del tono:** 5 s por chat y 2 s en general.

## 1. Context & constraints
- Ya existe el estado personal por chat, `ConversationUserState` (leído, no leído, fijado, archivado, borrador), con el patrón `savePersonalState` y los endpoints `PUT/DELETE :id/pin` y `:id/archive` (spec §What it must respect; `bandeja-arm` D6). Favorito y silencio siguen el mismo patrón.
- Ya existen las preferencias de avisos por persona y cuenta, `NotificationPreference`, con catálogo cerrado en `notification-catalog.ts` que se valida en servidor y se pinta en la pantalla «Qué avisos quiero recibir» (`avisos-configurables`).
- El envío de push vive en `push.listener.ts`, que reacciona a eventos de dominio y ya consulta `InboxService`.
- El navegador solo deja reproducir sonido tras un gesto de la persona sobre la página (spec C12).
- Tono propio sin archivo de sonido: se genera en el navegador, así no hay descarga, licencia ni ruta pública que mantener.

## 2. Architecture
```
 Persona ──(menú de la fila / chat)──► InboxController ──► InboxService ──► ConversationUserState
                                         PUT/DELETE :id/mute · :id/favorite        (favoritedAt, mutedUntil, mutedForever)
 Persona ──(interruptor general)────► PreferencesController ► NotificationPreference (clave «silencio»)

 Mensaje entrante ─► message.received ─► PushListener ──pregunta──► InboxService.silencedUsers(...)
                                                    └──pregunta──► PreferencesService.valuesFor('silencio')
                                                    ► PushService (solo a quien no está silenciado)

 message.created (Socket.IO) ─► RealtimeBridge ─► SonidoDeMensaje.suena? ─► tono (Web Audio)
                                      │             (lee: silencio general, chat silenciado, chat abierto, topes)
                                      └─ lista/detalle en caché trae `muted` y `favorite`
```
- **Estado personal del chat** (`ConversationUserState`): ahí viven `favoritedAt` y el silencio. Se ofrecen en la lista como `favorite` y `muted` (ya resuelto por el servidor: silenciado ahora o no).
- **Interruptor general:** es una preferencia de avisos más del catálogo (clave `silencio`, Sí/No, por defecto No), no una tabla nueva. Así el servidor la lee con `valuesFor` y la interfaz la lee del mismo sitio que las demás preferencias.
- **Decisión principal:** el silencio por chat se calcula en el servidor para el push y en el cliente para el tono, con los mismos datos. Alternativa descartada: guardar el silencio en el navegador (no acompaña a otro equipo y no puede frenar el push). Alternativa descartada: tabla propia de silencios (más migración, mismo resultado que dos columnas en la tabla de estado personal).
- **Tono:** independiente del aviso emergente (toast) que ya existe: pueden coincidir y no se anulan entre sí. Un módulo del frontend que decide (puro, con tiempo inyectable para probarlo) y otro que lo hace sonar. La decisión se prueba en unidad; el sonido real se comprueba a mano.

## 3. Interfaces & contracts
**Servidor (nuevos, todos acotados a la persona y la cuenta activas; solo roles de escritura)**
```
PUT    /conversations/:id/mute    { duration: '8h' | '1w' | 'always' } -> 204
DELETE /conversations/:id/mute                                         -> 204
PUT    /conversations/:id/favorite                                     -> 204
DELETE /conversations/:id/favorite                                     -> 204
GET    /conversations?favorite=true                                    -> lista solo con favoritos
GET    /conversations/counts/favorites                                 -> { count: number }
```
- Conversación ajena (otra cuenta o sin acceso): 404, sin cambios. Duración inválida: 400. Idempotentes.
- La lista y el detalle devuelven por conversación: `favorite: boolean`, `muted: boolean` y `mutedUntil: string | null` (null con silencio «siempre» o sin silencio; `muted` distingue).
- `InboxService.silencedUsers(accountId, conversationId, userIds): Promise<Set<string>>` — quién, de esas personas, tiene el chat silenciado ahora. Es la única puerta que usa `notifications`.
- Catálogo de preferencias: nueva clave `silencio` (`ON`/`OFF`, roles de escritura, por defecto `OFF`, etiqueta «Silenciar todos los avisos y sonidos»).

**Cliente**
```
esSilencioActivo(prefs: PreferenciasAvisos): boolean
debeSonar({ mensaje, conversacion, abierta, silencioTotal, ahora, ultimo }): boolean   // puro
sonarMensaje(): void                                                                    // Web Audio; nunca lanza
```
- Reglas de `debeSonar`: mensaje entrante de un contacto; ni el chat abierto en pantalla, ni silenciado, ni silencio general; respeta el tope de 5 s por chat y 2 s en general.
- Mutaciones con actualización inmediata en la fila y vuelta atrás si falla (C13), como ya hace Fijar.

## 4. Data model & flow
- **Migración (una, aditiva):** en `ConversationUserState` añadir `favoritedAt DateTime?`, `mutedUntil DateTime?`, `mutedForever Boolean @default(false)`; índice `[accountId, userId, favoritedAt]`. Sin tocar filas existentes.
- **Silenciado ahora** = `mutedForever` o `mutedUntil > ahora`. Un silencio vencido no necesita limpieza: deja de contar solo. Al activar el sonido se borran ambos campos.
- **Interruptor general:** fila de `NotificationPreference` con clave `silencio`.
- **Flujo del push:** `message.received` → candidatos → quitar a quien tiene `silencio=ON` y a quien tiene el chat silenciado → enviar. Lo mismo para asignación, respuesta vencida, contacto nuevo y traspaso de la IA: se quita a las personas silenciadas antes de enviar.
- **Flujo del tono:** llega `message.created` → si no es entrante de contacto, nada → se lee `muted` del chat en caché; si no está en caché, se pide el detalle (trae `muted`) y se decide con eso → `debeSonar` → `sonarMensaje`.
- **Favoritos:** `favorite` viaja con la lista; «Favoritos» en Listas filtra con `?favorite=true` y su contador sale de `counts/favorites`; la caché de contadores se invalida al marcar.

## 5. Testing strategy
| Criterio | Nivel | Qué comprueba | Qué se simula |
|---|---|---|---|
| C1, C2, C11, C12 | Unidad (Vitest o prueba de la interfaz sin navegador, `debeSonar`) | llega un mensaje: suena; chat abierto: no; ráfaga: un solo tono; sin permiso: no lanza | tiempo y reproductor |
| C3 | Integración servidor | `silencedUsers` y el listener: chat silenciado no envía push, sí conserva no leídos | `PushService`, base en memoria |
| C4 | Unidad servidor | silencio de 8 h vence solo; «siempre» no | reloj |
| C5 | Integración servidor + e2e | `silencio=ON` no envía push; el interruptor apaga y enciende; los silencios por chat se conservan | `PushService` |
| C6, C7 | Integración servidor | el silencio de A no afecta a B; otra cuenta u otra persona recibe 404 y no cambia nada | base en memoria |
| C8 | Integración servidor + e2e | solo lectura recibe 403 y no ve la opción | — |
| C9, C10, C14 | e2e Playwright | estrella, contador, filtro «Favoritos», recarga conserva | API simulada y real en los casos de recarga |
| C13 | e2e Playwright | si el servidor falla, aviso en español y la fila vuelve | API simulada con error |
| Sonido real | Manual | suena de verdad en Chrome/Edge y el celular tras tocar la página | — |

- Las pruebas de la interfaz que fijan opciones del menú de la fila (conteos de elementos) se actualizan en la misma tarea que añade las opciones (lección del PR 77).

## 6. Sequencing & dependencies
1. **T1** Migración y esquema (columnas de estado personal). Bloquea lo demás del servidor.
2. **T2** Servidor: silenciar y favorito en `InboxService` y controlador, y `favorite`/`muted` en lista y detalle. Con pruebas (C3 base, C4, C6–C8).
3. **T3** Servidor: contador y filtro de favoritos. Depende de T2.
4. **T4** Servidor: clave `silencio` en el catálogo y filtro de silenciados en `push.listener`. Depende de T2. Pruebas (C3, C5).
5. **T5** Cliente: tipos, mutaciones y fila (ícono de silencio, estrella, menú con duraciones). Depende de T2.
6. **T6** Cliente: «Favoritos» en Listas con contador. Depende de T3 y T5.
7. **T7** Cliente: interruptor general en el encabezado de la Bandeja. Depende de T4.
8. **T8** Cliente: decisión y sonido del tono y su conexión con el puente de tiempo real. Depende de T5 y T7.
9. **T9** e2e de los cinco anchos y actualización de pruebas viejas que cuentan opciones de menú. Depende de T5–T8.
10. **T10** Verificación de cierre, revisión y PR. Depende de todo.
- Independientes entre sí tras T2: T3, T4 y T5 (archivos distintos). T6 y T7 tocan la barra de Listas y el encabezado y no se solapan con T8.

## 7. Risks & open decisions
1. **Autoplay del navegador** (probabilidad media, impacto medio): sin gesto previo no suena. *Mitigación:* el reproductor no lanza errores y se «despierta» en el primer toque de la persona; se deja anotado en la interfaz del interruptor («toca la página una vez para activar el sonido»). Comprobación manual en celular.
2. **Silencio del push sobre otros avisos** (media, medio): una asignación importante a un chat silenciado no avisaría. *Mitigación:* decisión ya tomada y escrita en la spec (suposición tomada); el interruptor general tiene el mismo efecto.
3. **Chat sin datos en caché al sonar** (media, bajo): hay que pedir el detalle antes de decidir y el tono llega con retraso corto. *Mitigación:* decidir con `muted` del detalle; si falla la petición, no suena (falla cerrado: mejor callar que sonar sobre un chat que podría estar silenciado).
4. **Migración en producción** (baja, medio): columnas nuevas con valor por defecto, sin reescribir filas. *Mitigación:* migración aditiva; vuelta atrás con `git revert` del merge y una migración inversa que elimine las tres columnas.
5. **Pruebas viejas que cuentan opciones del menú** (alta, bajo): las nuevas opciones rompen conteos. *Mitigación:* T9 y la regla de actualizar en la misma tarea.
6. **Varias pestañas abiertas de la misma persona** (baja): puede sonar en todas. *Decisión abierta* (área no formulable de la spec): no se resuelve en este ciclo.
- **Vuelta atrás:** revertir el merge del PR; las columnas nuevas quedan sin uso y no estorban; el interruptor y los silencios dejan de funcionar sin efectos secundarios.

## Revisions
- 2026-12-04 — Primera versión.

## Tasks
<!-- generated by tasks on 2026-12-04; IDs are stable, do not renumber -->

Comandos: `B` = `cd backend && node_modules/.bin/vitest run <archivo>`; `F` = `cd frontend && E2E_BASE_URL=http://localhost:3100 PW_CHANNEL=msedge node node_modules/@playwright/test/cli.js test --project=escritorio-1440 <archivo>` (stack de pruebas aparte, ver memoria `como-verificar-cambios`).

| ID | [P] | Task | Done-check | Depends-on | Trace | Risk |
| --- | --- | --- | --- | --- | --- | --- |
| T001 |  | Añadir `favoritedAt`, `mutedUntil`, `mutedForever` e índice a `ConversationUserState` con su migración aditiva | `prisma migrate deploy` aplica en la base de pruebas; `prisma generate` y `tsc --noEmit` limpios | — | C14 | 2 |
| T002 |  | Escribir pruebas rojas del servidor: silenciar (8h, 1w, always), activar sonido, favorito, aislamiento por persona y cuenta, solo lectura, vencimiento, `silencedUsers` | `B inbox.service.silenciar.spec.ts` falla porque no existen los métodos | T001 | C3, C4, C6, C7, C8 | 1 |
| T003 |  | Implementar `setMuted`, `setFavorite`, `silencedUsers` y los endpoints `PUT/DELETE :id/mute` y `:id/favorite`; `favorite` y `muted`/`mutedUntil` en lista y detalle | `B inbox.service.silenciar.spec.ts` en verde (incluye: un chat archivado o fijado conserva su silencio y su favorito) y `B inbox.service` completo sin regresiones | T002 | C3, C4, C6, C7, C8, C14 | 1 |
| T004 | [P] | Contador y filtro de favoritos (`counts/favorites`, `?favorite=true`) con pruebas | `B inbox.service.favoritos.spec.ts` en verde, incluida la prueba de que otra cuenta no ve ni cuenta los favoritos de esta | T003 | C9, C10 | 1 |
| T005 | [P] | Clave `silencio` en el catálogo de avisos y filtro de silenciados en `push.listener` (mensaje, asignación, respuesta vencida, contacto, traspaso) con pruebas | `B push.listener.spec.ts notification-catalog.spec.ts preferences.service.spec.ts` en verde, incluyendo «chat silenciado no envía», «silencio general no envía» y «silenciar no cambia el número de no leídos ni el del ícono de la app» | T003 | C3, C5 | 1 |
| T006 | [P] | Cliente: tipos y mutaciones de silenciar y favorito con actualización inmediata y vuelta atrás; ícono de silencio, estrella y opciones en el menú de la fila y en el chat | `F e2e/silenciar-favoritos.spec.ts -g "menú"` en verde, `tsc --noEmit` limpio y capturas de la fila y el menú para que la persona las apruebe (referencia visual) | T003 | C8, C9, C13, C14 | 1 |
| T007 |  | «Favoritos» en el botón Listas con contador | `F e2e/silenciar-favoritos.spec.ts -g "Favoritos"` en verde | T004, T006 | C9, C10 | 1 |
| T008 |  | Interruptor general (silenciar todo / activar todo) en el encabezado de la Bandeja, leyendo y guardando la preferencia `silencio` | `F e2e/silenciar-favoritos.spec.ts -g "general"` en verde y captura del interruptor para que la persona apruebe su lugar | T005, T006 | C5 | 1 |
| T009 |  | Función pura `debeSonar` y reproductor `sonarMensaje`, con pruebas de unidad | prueba de `debeSonar` en verde, escrita como prueba de Playwright sin navegador (la constitución fija Playwright en `frontend/`) (suena, chat abierto, silenciado, silencio general, tope 5 s y 2 s, sin permiso no lanza) | T006 | C1, C2, C11, C12 | 1 |
| T010 |  | Conectar el tono con el puente de tiempo real (decidir con `muted` del chat; pedir el detalle si falta; callar si falla) | `F e2e/silenciar-favoritos.spec.ts -g "tono"`: llega un mensaje por socket y el reproductor se invoca una vez; en silencio, ninguna | T008, T009 | C1, C2, C3, C5, C11, C12 | 1 |
| T011 |  | Actualizar las pruebas existentes que cuentan opciones del menú o de Listas (fondos, listas-etiquetas, menú de la fila) | `F` de esos archivos en verde en los 5 anchos | T006, T007, T008 | C9, C10 | 1 |
| T012 |  | Cierre: todos los done-checks pasan y la verificación de cierre pasa | `verify` en modo cierre: vitest completo, tsc, lint y e2e completo en 1440 y los archivos nuevos en los 5 anchos; build de producción; revisión de contraste y áreas táctiles de las pantallas nuevas anotada en el registro | T001–T011 | C1–C14 | — |

**T001 — Interfaces**
- Produces: columnas `favoritedAt DateTime?`, `mutedUntil DateTime?`, `mutedForever Boolean @default(false)` en `ConversationUserState`; índice `[accountId, userId, favoritedAt]`.

**T003 — Interfaces**
- Produces: `PUT /conversations/:id/mute {duration: '8h'|'1w'|'always'}` → 204; `DELETE /conversations/:id/mute` → 204; `PUT|DELETE /conversations/:id/favorite` → 204; ajeno → 404, duración inválida → 400; lista y detalle con `favorite: boolean`, `muted: boolean`, `mutedUntil: string | null`; `InboxService.silencedUsers(accountId: string, conversationId: string, userIds: string[]): Promise<Set<string>>`.

**T006 — Interfaces**
- Consumes: por conversación `favorite: boolean`, `muted: boolean`, `mutedUntil: string | null` (T003); `PUT|DELETE /conversations/:id/mute`, `PUT|DELETE /conversations/:id/favorite` → 204 (T003).
- Produces: ganchos de mutación con actualización inmediata y vuelta atrás; menú con «Silenciar» (8 horas, 1 semana, siempre), «Activar sonido» y la estrella.

**T008 — Interfaces**
- Consumes: `GET /push/preferences` → `{ items: [{ key, value }] }` y `PUT /push/preferences { key: 'silencio', value: 'ON' | 'OFF' }` (T005).
- Produces: interruptor visible en el encabezado de la Bandeja con estado «Silenciado» o «Activo».

**T010 — Interfaces**
- Consumes: `debeSonar(...)` y `sonarMensaje()` (T009); evento `message.created` con `{ conversationId, direction: 'INBOUND', senderType: 'CONTACT' }`; detalle de conversación con `muted`; preferencia `silencio` (T008).
- Produces: un tono por mensaje que cumple las reglas de `debeSonar`; ninguno si el detalle no se puede pedir.

**T005 — Interfaces**
- Consumes: `InboxService.silencedUsers(...)` (T003).
- Produces: clave de preferencia `silencio` con valores `ON`/`OFF`, por defecto `OFF`, roles de escritura; el listener no envía a quien tiene `silencio=ON` ni a quien tiene silenciado el chat.

**T009 — Interfaces**
- Produces: `debeSonar({ mensaje, conversacion, abierta, silencioTotal, ahora, ultimoGeneral, ultimoPorChat }): boolean` y `sonarMensaje(): void` (nunca lanza).

## Review Workload Forecast

| Dimension | Forecast | Why |
| --- | --- | --- |
| Estimated changed lines | 900–1300 (de ellas ~450 en pruebas) | 12 tareas en servidor, interfaz y pruebas |
| Files / areas | ~25: esquema y migración, bandeja del servidor, avisos, fila y chat, Listas, encabezado, puente de tiempo real, e2e | tres áreas del servidor y cinco de la interfaz |
| Risk | máximo nivel 2; 1 tarea de nivel 2 (T001, migración) | el merge necesita aprobación humana; el resto es nivel 1 |
| Suggested delivery | `autochain` en dos PR | PR A: servidor y datos (T001–T005); PR B: interfaz y tono (T006–T011). Supera el presupuesto de 400 líneas, así que va partido |
