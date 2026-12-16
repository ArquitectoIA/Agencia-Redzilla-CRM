# Arquitectura de Redzy

## Vista general

```
              Meta (WhatsApp Cloud API) · Chat web · [Instagram · Messenger · Telegram · TikTok]
                                   │ webhooks firmados
┌──────────────────────────────────▼───────────────────────────────────────┐
│ backend/  NestJS · monolito modular                                       │
│                                                                           │
│  webhooks ──► cola inbound ──► identity (person_id) ──► inbox             │
│                                                          │ eventos        │
│              ┌───────────────┬───────────────┬──────────┴──────┐          │
│              ▼               ▼               ▼                 ▼          │
│           routing        pipeline           ai           automations      │
│        (reparto, SLA)  (oportunidad)  (agente, costos)  (reglas, esperas) │
│                                                                           │
│  events (outbox + webhooks salientes) · audit · realtime (Socket.IO)      │
└───────────────┬───────────────────────────────────────────┬───────────────┘
                │ PostgreSQL (Prisma)                        │ Redis (BullMQ)
┌───────────────▼────────────────────────────────────────────▼───────────────┐
│ frontend/  Next.js · features (api → hooks → components) · TanStack Query    │
└──────────────────────────────────────────────────────────────────────────────┘
```

## Backend: monolito modular

Todo el código de negocio vive en `backend/src/modules/<módulo>`. Cada módulo tiene su `*.module.ts`, controladores (solo HTTP), servicios (reglas) y esquemas zod de entrada. Su modelo de datos está en `prisma/schema/<archivo>.prisma`.

| Módulo | Responsabilidad |
|---|---|
| `auth` | Inicio de sesión (argon2, hash ficticio contra enumeración), JWT de 15 min y refresh token rotativo en cookie httpOnly con detección de reutilización, invitaciones |
| `tenancy` | Plataforma → Agencia → Cuenta, marca blanca, panel central y valores por defecto de cada cuenta nueva |
| `users` | Miembros, roles, presencia y puntaje de atención |
| `identity` | `Person` + `PersonIdentifier`: unión exacta, sugerencias y fusión con historial |
| `channels` | `ChannelConnection` + interfaz `ChannelAdapter`. Adaptadores: WhatsApp Cloud, chat web y los pendientes |
| `webhooks` | Entrada de Meta (verificación y firma `X-Hub-Signature-256`), chat web público y simulador de desarrollo |
| `inbox` | Conversaciones, mensajes, notas, ventana de 24 h, vistas, respuestas rápidas y plantillas |
| `routing` | Reparto (turno, carga y puntaje), SLA con trabajos diferidos, reasignación y registro inmutable |
| `pipeline` | Embudos, etapas y oportunidades; cierre ganado/perdido |
| `tasks` | Seguimientos y «siguiente acción» |
| `tags` | Catálogo cerrado de etiquetas, manuales o de IA con confianza |
| `ai` | Proveedores, gateway con respaldo, agente, uso y costos, precios fechados |
| `automations` | Motor de reglas con condiciones, esperas en cola y webhooks firmados |
| `sequences` | Secuencias de seguimiento: mensajes con esperas por días; un reloj de cada minuto envía el paso que toca y se detiene si el contacto responde |
| `contacts` | Composición de la hoja de vida (read-model sobre otros módulos) |
| `analytics` | Inicio, «Mi día», informes y equipo |
| `plan-limits` | A5 · Topes del plan (números, personas, contactos activos): cuenta el uso, impide pasarlos y avisa al 80 %. Lee `PlanLimit` (la edita A6) |
| `events` | Outbox `DomainEvent` + EventEmitter + webhooks salientes con reintentos |
| `audit` | Quién cambió qué y cuándo |
| `notifications` | Dispositivos con avisos push (`PushSubscription`) y envío con Web Push (VAPID) al reaccionar a `conversation.assigned` y `sla.breached`; solo escucha eventos. Expone `GET /push/members` (cuántos dispositivos tiene cada persona) para la pestaña Equipo y `GET/PUT /push/preferences` (qué avisos quiere recibir cada persona, según un catálogo por rol) |

### Reglas de dependencia

1. **Un módulo no toca las tablas de otro.** Para leer o escribir datos ajenos usa el servicio que ese módulo exporta.
2. **Reacciones entre módulos por eventos de dominio.** Por ejemplo, `conversation.created` crea la oportunidad en `pipeline`; `message.received` dispara el agente, el SLA y las automatizaciones; `identity.merging` hace que cada módulo mueva sus filas al fusionar personas.
3. **Dirección de dependencias** (sin ciclos): `identity`, `channels`, `tags`, `tasks`, `pipeline` → `inbox` → `routing` → `ai` → `sequences` → `automations` (`automations` inscribe en `sequences` y guarda las respuestas de sus preguntas en la ficha por `identity`; `sequences` usa `identity`, `channels`, `tags`, `tenancy` e `inbox`).
4. `analytics` y `contacts` son de solo lectura: componen vistas para la UI.

### Multi-empresa y seguridad

- Toda tabla de negocio lleva `accountId`.
- `TenantContextMiddleware` abre un `AsyncLocalStorage` por petición. Luego `AccountGuard` valida el encabezado `X-Account-Id` contra la membresía, o el acceso de operador o agencia, y deja el `TenantScope` (`userId`, `accountId`, `role`, `bloqueada`) para los servicios. **Cuenta bloqueada por falta de pago (A4):** la regla vive en un solo archivo, `modules/tenancy/cuenta-bloqueada.ts` (`planVenceEl` igual o anterior a ahora; sin fecha nunca se bloquea; el administrador de plataforma, nunca). Se calcula al momento, sin marca en la base: al pagar, la fecha nueva la levanta sola. `AccountGuard` cierra con 403 y código `CUENTA_BLOQUEADA` todo lo que no lleve `@PermitidoBloqueada()` (ver cuenta, suscripción, pagar, canales y desconectar). IA (`AiGatewayService`), flujos, secuencias, difusiones, recordatorios, la API pública y el envío (`ChannelsService.send`) preguntan a esa misma regla; nadie la copia.
- El guard global `JwtAuthGuard` carga el usuario en cada petición (un usuario borrado pierde acceso al instante). `@Public()` abre una ruta y `@PlatformAdmin()` la cierra al operador.
- El asesor ve solo sus conversaciones, contactos y oportunidades. El observador no escribe.
- Las llaves de IA y los tokens de canal se cifran con AES-256-GCM (`CryptoService`).
- La validación usa zod con `@Body({ schema })` y `StandardSchemaValidationPipe` (400, nunca 500).
- El inicio de sesión tiene límite de intentos (Throttler) y bloqueo temporal tras 5 fallos.

### Colas (BullMQ)

| Cola | Uso |
|---|---|
| `inbound-messages` | Procesa cada webhook: identidad → bandeja. Idempotente por `wamid` |
| `ai-agent` | Respuestas del agente con espera para agrupar mensajes seguidos (debounce por conversación) |
| `sla` | Revisión diferida del tiempo máximo de respuesta |
| `automations` | Reanuda las automatizaciones tras una espera |
| `webhooks-out` | Entrega firmada (HMAC-SHA256) de eventos a sistemas externos, con reintentos |

### Agente de IA

- `AiGatewayService` es la única puerta a los modelos. Recorre la cadena principal → respaldo: si el principal falla, abre un interruptor de 3 minutos y entra el respaldo.
- Cada intento queda en `AiUsage`, con cuenta, conversación, tarea, modelo, tokens y costo. El costo se calcula con el precio vigente en `AiModelPrice`.
- Antes de llamar al modelo se revisa el tope mensual. Si la IA no puede responder, la conversación pasa a un humano.
- Proveedores:
  - Anthropic, con el SDK oficial: salida estructurada con zod y prompt de sistema cacheado.
  - OpenAI, Gemini y OpenRouter, con el SDK de OpenAI y `baseURL`.
  - `mock`, para desarrollo.
- Un turno del agente devuelve JSON validado: respuesta, paso a humano, etiquetas (solo del catálogo), precalificación con la frase de origen, puntaje y resumen.

### Tiempo real

El gateway de Socket.IO se autentica con el access token. Cada socket entra a la sala de su usuario y a la de la cuenta activa (`account:<id>`), y desde ahí recibe:

- `message.created` y `message.updated`;
- `conversation.updated`;
- `opportunity.updated` y `task.updated`;
- `presence.updated`;
- `notification`.

Conectarse marca al asesor como conectado. Desconectarse no libera sus conversaciones: es regla del PDF.

## Frontend: por features

```
frontend/src/
├─ app/                    rutas delgadas: (auth), (app) y admin
├─ features/<feature>/
│   ├─ api/<x>.service.ts  llamadas tipadas sobre el apiClient
│   ├─ hooks/use-<x>.ts    TanStack Query: queries, mutations y llaves de caché
│   ├─ components/         UI del feature
│   ├─ types.ts
│   └─ index.ts            API pública del feature (cuando otros la consumen)
├─ components/ui           primitivas (botón, campos, diálogos, menús) sobre radix-ui
├─ components/brand        logo, isotipo, mascota y estados vacíos
├─ components/layout       encabezados y contenedores
├─ lib/api/client.ts       cliente HTTP único: token en memoria, refresh automático, X-Account-Id, errores claros
├─ lib/realtime/socket.ts  conexión Socket.IO
└─ providers/              Query, tema y toasts
```

Features: `auth`, `shell` (barra lateral, navegación móvil, paleta ⌘K y puente de tiempo real), `inbox`, `contacts`, `pipeline`, `tasks`, `team`, `dashboard`, `automations`, `sequences`, `ai-agent`, `settings` y `admin-tenants`.

**Reglas:**
- Los componentes nunca llaman a `fetch`: usan hooks.
- Los hooks usan services.
- Los services usan `api`.
- El tiempo real actualiza la caché de TanStack Query (`RealtimeBridge`).

**Sesión:**
- El access token vive solo en memoria (zustand).
- El refresh token vive en una cookie httpOnly con `path=/api/auth`.
- Next reescribe `/api/*` hacia el backend, así todo es del mismo origen.

**Diseño:**
- Un solo color de acento (`--brand`, rojo Redzilla `#E52228`), reemplazable por marca blanca.
- Neutros cálidos, modo claro y oscuro, Montserrat para títulos e Inter para la UI.
- Contraste AA, áreas táctiles amplias y navegación inferior en móvil.
- Los principios de UX del PDF (Jakob, Fitts, Hick, Doherty, Zeigarnik, posición serial, etc.) están anotados en el código donde se aplican.
