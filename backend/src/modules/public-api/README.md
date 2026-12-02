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

### Cómo usarla

```bash
curl -H "Authorization: Bearer rzk_xxxxxxxx_…" "http://localhost:4000/api/v1/people?take=20"
```

### Cómo añadir un recurso nuevo a `/v1`

1. Añade el permiso a `API_KEY_SCOPES` en `api-key.ts` (p. ej. `opportunities:read`).
2. Crea un controlador con `@Public()`, `@UseGuards(ApiKeyGuard)` y `@RequireScope('…')`.
3. Llama al servicio exportado del módulo dueño del dato (nunca a sus tablas) y arma la respuesta con una función de contrato propia, sin devolver el modelo interno.
4. Trae una prueba de que otra cuenta no puede leerlo (regla 7).

## Por construir

- Más recursos: oportunidades, conversaciones (solo lectura), etiquetas, productos, cotizaciones, pedidos, cobros, difusiones e informes (PR 3).
- Idempotencia en cada escritura (`Idempotency-Key`): llega con la primera ruta de escritura, porque hoy `/v1` es solo lectura.
- OpenAPI pública con entorno de pruebas, y OAuth para aplicaciones de terceros (PR 4).
- Pantalla de llaves en el frontend.

La integración con el ERP (Siigo o Alegra) se construye sobre esta API.
