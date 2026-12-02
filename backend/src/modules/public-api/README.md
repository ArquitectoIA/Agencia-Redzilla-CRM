# Módulo `public-api`

Spec: `02-DOCS/wiki/sdd/specs/api-publica-llaves.md`.

Ya existen el **outbox de eventos** (`DomainEvent`) y los **webhooks salientes firmados** (`events/webhooks-out.processor.ts`, cabecera `x-redzy-signature: sha256=…`).

## Hecho (PR 1)

- **Llaves de API por cuenta** (`rzk_<prefijo>_<secreto>`): se guarda el prefijo y el SHA-256 del secreto; la llave completa se ve una sola vez.
- **Administración** con sesión de persona, solo OWNER y ADMIN: `POST/GET /api/api-keys`, `DELETE /api/api-keys/:id`. Máximo 25 llaves activas por cuenta. Crear y revocar quedan en la auditoría.
- **`ApiKeyGuard`**: autentica `Authorization: Bearer rzk_…` en las rutas `/v1` (con `@Public()` para saltar el guard JWT global). Fija la cuenta de la llave en `TenantContext` con rol `VIEWER`, de modo que los servicios existentes filtran por `accountId`.
- **Recurso `people`** (solo lectura, permiso `people:read`): `GET /api/v1/people` y `GET /api/v1/people/:id`. El contrato se arma campo por campo en `public-person.ts`.

## Hecho (PR 2)

Spec: `02-DOCS/wiki/sdd/specs/api-publica-limites.md`.

- **Límite por llave:** `RateLimiter` en ventana **deslizante** de 60 s sobre un conjunto ordenado de Redis, atómico (script Lua) y con el reloj de Redis. Una llave nunca pasa del tope en ningún intervalo de 60 s, y el cupo se libera de a poco. Tope por defecto 120 por minuto (`API_RATE_LIMIT_PER_MINUTE`). Pasado el tope, 429 con `Retry-After` (segundos hasta que se libere un cupo); toda respuesta atendida lleva `X-RateLimit-Limit`, `X-RateLimit-Remaining` y `X-RateLimit-Reset`. Las rechazadas no se anotan. Falla abierta si Redis cae. Solo cuenta lo que se habría atendido.
- **Registro de llamadas** (`ApiCallLogService`): una fila por llamada autenticada a `/v1` (cuenta, llave, método, ruta como patrón, estado, duración). No guarda llave, cabeceras, cuerpo, consulta ni IP. Se conserva 30 días (trabajo diario a las 03:00).
- **Consulta:** `GET /api/api-keys/:id/calls?take=&cursor=` (propietario y administrador).

## Hecho (PR 3)

Spec: `02-DOCS/wiki/sdd/specs/api-publica-escritura.md`.

- **`POST /api/v1/people`** (permiso `people:write`): crea una persona **sin dueño** con `{ name, phone?, email? }` (al menos uno de teléfono o correo). Usa la regla de identidad de la plataforma: si el teléfono, ya normalizado, o el correo existen en la cuenta, no duplica y devuelve esa persona con 200; si es nueva, 201. Publica `contact.created`.
- **Idempotencia obligatoria** en toda escritura (`IdempotencyInterceptor`, cabecera `Idempotency-Key` de 8 a 64 caracteres entre letras, números, `-`, `_`, `.` y `:`). Misma llave y mismo cuerpo: misma respuesta y estado, con `Idempotent-Replayed: true`, sin ejecutar. Misma llave con otro cuerpo: 422. Otra petición en curso: 409 con `Retry-After`. Si la petición falla, la llave se libera. Es por llave de API y dura 24 h; una petición en curso de más de 2 minutos se considera abandonada. Un trabajo diario (03:30) borra las vencidas.
- **`GET /api/v1/tags`** (permiso `tags:read`): etiquetas de la cuenta (`id`, `name`, `color`, `category`).
- **Permisos nuevos:** `people:write` y `tags:read`. Escribir **no** da leer.

## Hecho (PR 4)

Spec: `02-DOCS/wiki/sdd/specs/api-publica-lectura.md`.

- **`GET /api/v1/opportunities`** y **`/:id`** (permiso `opportunities:read`): oportunidades de la cuenta, paginadas por cursor (`take` de 1 a 100, 50 por defecto), de la más recientemente actualizada a la más antigua. Filtros `kind` (`OPEN`, `WON`, `LOST`: el tipo de etapa) y `personId`. Contrato: `id`, `personId`, `conversationId`, `pipelineId`, `ownerId`, `title`, `value` (número), `currency`, `stage` (`id`, `name`, `kind`), `stageEnteredAt`, `closedAt`, `lostReason`, `attribution`, `createdAt`, `updatedAt`.
- **`attribution`** es un JSON libre en la base; por la API sale **solo** con las claves `ctwa_clid`, `ad_id`, `headline`, `gclid` y `visit_id`, y solo con valor de texto o número (`null` si no queda ninguna). Una clave nueva no sale hasta añadirla a `ATTRIBUTION_KEYS` en `public-opportunity.ts`.
- **`GET /api/v1/conversations`** y **`/:id`** (permiso `conversations:read`): conversaciones de la cuenta, paginadas por cursor, de la de actividad más reciente a la más antigua. Filtros `status` (`BOT`, `OPEN`, `RESOLVED`) y `personId`. Contrato: `id`, `personId`, `assigneeId`, `channelType`, `status`, `lastMessageAt`, `lastInboundAt`, `createdAt`.
- **`GET /api/v1/conversations/:id/messages`** (permiso `conversations:read`): mensajes de la conversación, del más reciente al más antiguo, paginados por cursor. Contrato: `id`, `direction`, `senderType`, `senderUserId`, `type`, `body`, `status`, `createdAt`. **Nunca** incluye las notas internas ni las del sistema (tipo `NOTE`). Solo el texto: sin enlaces de archivos, ubicación, botones, adjuntos, reacciones, plantilla, id del canal, error ni modelo de IA.
- **Los mensajes se leen con `conversations:read`**, sin permiso propio ni política de retención (decisión de la persona responsable). Si más adelante se separa un `messages:read`, las llaves ya emitidas con `conversations:read` perderían el acceso a los mensajes.
- **Ids de usuario** (`ownerId`, `assigneeId`, `senderUserId`): se devuelven tal cual; no hay un recurso de usuarios que los resuelva a nombres.
- **Métodos de lectura propios** en `PipelineService` (`listPage`, `findOne`) e `InboxService` (`listPage`, `findOne`, `messagesPage`), sin tocar los listados de las pantallas. El orden de las conversaciones no usa la prioridad interna de la bandeja, que cambia y rompería el cursor.
- **No se expone:** puntaje, resumen de IA, vista previa de los mensajes, referral del anuncio, SLA, nota de pérdida ni datos del canal.
- **Permisos nuevos:** `opportunities:read` y `conversations:read`.

## Hecho (PR 5)

Spec: `02-DOCS/wiki/sdd/specs/api-publica-openapi.md`.

- **Documentación OpenAPI 3.1 de las rutas `/v1`**: la página interactiva (Swagger UI) en **`/api/v1/docs`** y el contrato en **`/api/v1/openapi.json`**, para leer el contrato, probar llamadas con una llave y generar clientes. Es **pública** (sin sesión ni llave) y está publicada **también en producción**; solo describe `/v1` y ninguna ruta interna ni de administración de llaves. `PUBLIC_API_DOCS=false` la apaga. La documentación interna `/api/docs` sigue apagada en producción.
- **Se construye desde el código** (`public-api-docs.ts`): los parámetros de consulta y el cuerpo de `POST` salen de los mismos esquemas de zod que validan las peticiones, y los enums, el formato de la llave de idempotencia y las claves de atribución salen de sus fuentes.
- **No puede desactualizarse sin que una prueba lo note** (`public-api-docs.spec.ts` y la e2e): el documento debe tener exactamente las rutas y métodos reales, el permiso real de cada operación, `Idempotency-Key` justo en las escrituras, las propiedades de lo que devuelven las funciones `toPublic*`, y lo que devuelve la API viva con datos de la demo.

### Cómo añadir una ruta nueva a `/v1` sin romper la documentación

1. Añade el controlador a `PUBLIC_V1_CONTROLLERS` en `public-api-docs.ts`.
2. Exporta sus esquemas de zod y descríbelos en `buildOperations()` con `queryParameters(...)`.
3. Escribe su contrato de salida en `buildSchemas()`.
4. Si olvidas cualquier paso, las pruebas de `public-api-docs.spec.ts` fallan diciendo cuál.

### Cómo usarla

```bash
# Leer
curl -H "Authorization: Bearer rzk_xxxxxxxx_…" "http://localhost:4000/api/v1/people?take=20"

# Escribir: la Idempotency-Key es obligatoria; repetir la petición no duplica nada
curl -X POST "http://localhost:4000/api/v1/people" \
  -H "Authorization: Bearer rzk_xxxxxxxx_…" \
  -H "Idempotency-Key: pedido-2026-12-02-001" \
  -H "Content-Type: application/json" \
  -d '{"name":"Ana Pérez","phone":"3001112233"}'
```

### Cómo añadir un recurso nuevo a `/v1`

1. Añade el permiso a `API_KEY_SCOPES` en `api-key.ts` (p. ej. `opportunities:read`).
2. Crea un controlador con `@Public()`, `@UseGuards(ApiKeyGuard)` y `@RequireScope('…')`.
3. Llama al servicio exportado del módulo dueño del dato (nunca a sus tablas) y arma la respuesta con una función de contrato propia, sin devolver el modelo interno.
4. Trae una prueba de que otra cuenta no puede leerlo (regla 7).

## Por construir

- Más recursos: línea de tiempo de atribución por persona, productos, cotizaciones, pedidos, cobros, difusiones e informes; un recurso de usuarios que resuelva los ids de dueño y asignado; archivos y ubicaciones de los mensajes; y, si se decide, un permiso `messages:read` y una política de retención de mensajes. Cada escritura nueva hereda la idempotencia con `@UseInterceptors(IdempotencyInterceptor)`.
- Asignar etiquetas y notas por la API, y `PATCH`/`DELETE`.
- Un entorno de pruebas (sandbox) con datos de ejemplo, y OAuth para aplicaciones de terceros.
- Pantalla de llaves en el frontend.

La integración con el ERP (Siigo o Alegra) se construye sobre esta API.
