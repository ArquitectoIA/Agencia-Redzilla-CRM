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

- **`GET /api/v1/opportunities`** y **`/:id`** (permiso `opportunities:read`): oportunidades de la cuenta, paginadas por cursor (`take` de 1 a 100, 50 por defecto), de la más recientemente actualizada a la más antigua. Filtros `kind` (`OPEN`, `WON`, `LOST`: el tipo de etapa) y `personId`. Contrato: `id`, `personId`, `conversationId`, `pipelineId`, `title`, `value` (número), `currency`, `stage` (`id`, `name`, `kind`), `stageEnteredAt`, `closedAt`, `lostReason`, `createdAt`, `updatedAt`.
- **`GET /api/v1/conversations`** y **`/:id`** (permiso `conversations:read`): el **estado** de las conversaciones, no su contenido. Paginadas por cursor, de la de actividad más reciente a la más antigua. Filtros `status` (`BOT`, `OPEN`, `RESOLVED`) y `personId`. Contrato: `id`, `personId`, `channelType`, `status`, `lastMessageAt`, `lastInboundAt`, `createdAt`.
- **Métodos de lectura propios** en `PipelineService` (`listPage`, `findOne`) e `InboxService` (`listPage`, `findOne`), sin tocar los listados de las pantallas. El orden de las conversaciones no usa la prioridad interna de la bandeja, que cambia y rompería el cursor.
- **No se expone:** dueño y asignado (ids de usuarios), puntaje, resumen de IA, vista previa y contenido de los mensajes, referral del anuncio, nota de pérdida ni atribución.
- **Permisos nuevos:** `opportunities:read` y `conversations:read`.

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

- Más recursos: mensajes de una conversación (con permiso propio y política de retención), atribución, productos, cotizaciones, pedidos, cobros, difusiones e informes. Cada escritura nueva hereda la idempotencia con `@UseInterceptors(IdempotencyInterceptor)`.
- Asignar etiquetas y notas por la API, y `PATCH`/`DELETE`.
- OpenAPI pública con entorno de pruebas, y OAuth para aplicaciones de terceros (PR 4).
- Pantalla de llaves en el frontend.

La integración con el ERP (Siigo o Alegra) se construye sobre esta API.
