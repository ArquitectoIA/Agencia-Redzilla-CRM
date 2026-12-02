# Redzy · CRM omnicanal de Redzilla

> *Problemas para tu competencia.*

Redzy une los chats de WhatsApp, la web y, más adelante, Instagram, Messenger, Telegram y TikTok en una sola bandeja. Suma:

- un CRM con embudo Kanban;
- un **agente de IA por cuenta** que responde, etiqueta, precalifica y pasa a un asesor cuando el cliente está listo para comprar;
- un **panel central** para administrar varias empresas con sus datos aislados;
- el **gasto de IA medido por empresa, modelo y conversación**.

Los requisitos vienen de `assets/Proyecto_Pinguino_CRM_omnicanal_final.pdf` («Proyecto Pingüino») y la referencia funcional es WACRM. Están resumidos en [docs/requisitos-resumen.md](docs/requisitos-resumen.md).

## Flujo de ramas

| Rama | Para qué |
|---|---|
| `main` | Producción y punto de regreso. Solo recibe `desarrollo`, cuando la persona responsable lo pide. |
| `desarrollo` | Aquí se integra todo. Es la rama por defecto en GitHub y la que se despliega. |
| Ramas de trabajo (`feat/…`, `fix/…`, `chore/…`) | Salen de `desarrollo` actualizado y vuelven a `desarrollo` por pull request (PR). |

1. Antes de empezar: `git fetch origin` y crea la rama desde `origin/desarrollo`.
2. Antes de la PR: `pnpm lint`, `pnpm test` y `pnpm build` en `backend/`; `pnpm lint` y `pnpm build` en `frontend/`. La constitución pide además `pnpm test:e2e` (Playwright) en `frontend/`; ese comando todavía no existe (tarea T020 pendiente).
3. Abre la PR con **base `desarrollo`, nunca `main`**.
4. Los commits usan gitmoji y no llevan firma de IA. Los cambios de autenticación, cifrado, pagos, migraciones o webhooks necesitan aprobación humana.

Las reglas completas están en la [constitución](02-DOCS/wiki/sdd/constitution.md) (secciones 2 a 4).

## Estructura

```
Redzilla CRM/
├─ backend/     API · NestJS 12 + Prisma 7 + PostgreSQL + Redis/BullMQ + Socket.IO (monolito modular)
├─ frontend/    Web/PWA · Next.js 16 (App Router) + Tailwind v4 + TanStack Query (por features)
├─ docs/        arquitectura, requisitos y roadmap
├─ assets/      marca Redzilla (logo, mascota) y el PDF del proyecto
└─ docker-compose.yml   Postgres 16 (5433), Redis 7 (6380), Mailpit (8025)
```

## Arranque rápido

Requisitos: Node 22+ (probado con 24), pnpm 10+ y Docker.

```bash
# 1. Servicios
docker compose up -d

# 2. API (http://localhost:4000/api · docs en /api/docs)
cd backend
pnpm install
cp .env.example .env          # genera secretos propios (ver comentarios del archivo)
pnpm db:migrate               # crea las tablas
pnpm db:seed                  # datos de demostración
pnpm start:dev

# 3. Web (http://localhost:3000)
cd ../frontend
pnpm install
pnpm dev
```

> ⚠️ **Apagar sin perder datos:** `docker compose down` (sin `-v`). La opción `-v` borra los volúmenes: la base queda vacía y el login responde 500.
> Si pasó, recupera todo con `pnpm db:setup` en `backend/` (migra y siembra la demo) y reinicia la API. `GET /api/health` responde 503 con ese aviso cuando la base no está migrada.

### Usuarios de demostración (contraseña `Redzy2026!`)

| Rol | Correo | Qué ve |
|---|---|---|
| Operador de la plataforma | `operador@redzy.app` | Panel central: empresas y consumo de IA |
| Propietario | `daniel@redzilla.co` | Todo, incluidos los ajustes |
| Gerente | `gerente@redzilla.co` | Equipo completo, informes, agente y automatizaciones |
| Asesor | `asesor1@redzilla.co` / `asesor2@redzilla.co` | Solo lo suyo: bandeja, contactos, embudo y seguimientos |
| Observador | `observador@redzilla.co` | Solo lectura |
| Otra empresa (aislada) | `dueno@sonrisa.co` | Su propia cuenta, sin acceso a Redzilla Demo |

**Probar sin Meta.** En la bandeja, el ícono del matraz abre el **simulador**. Este inyecta un mensaje entrante por el mismo flujo que un webhook real: identidad, bandeja, agente de IA, reparto y SLA.

El agente usa el proveedor `mock` hasta que configures una llave de Anthropic, OpenAI, Gemini u OpenRouter en **Agente de IA**, o en el `.env` de la plataforma.

## Scripts útiles

| Dónde | Comando | Qué hace |
|---|---|---|
| backend | `pnpm start:dev` | API con recarga |
| backend | `pnpm test` | Pruebas unitarias (Vitest) |
| backend | `pnpm test:e2e` | E2E contra la base de demo: auth, aislamiento y roles |
| backend | `pnpm db:reset` | Borra y recrea la base, y vuelve a sembrar |
| backend | `pnpm db:studio` | Prisma Studio |
| frontend | `pnpm dev` / `pnpm build` | Desarrollo y build de producción |
| frontend | `pnpm lint` | ESLint |

## Qué incluye esta versión (MVP núcleo)

**Bandeja tipo WhatsApp**
- Tres columnas, con vistas y contadores: sin responder, no leídas, mías, sin asignar, vencidas, con la IA, todas y resueltas.
- Filtros por canal y número, responsable y etiqueta.
- Notas internas, «/» para respuestas rápidas, plantillas fuera de la ventana de 24 h con cuenta regresiva y estados enviado/entregado/leído.
- Envío optimista y tiempo real.

**Barra lateral de la conversación**
- Resumen de la IA, etiquetas automáticas y manuales, origen del anuncio, oportunidad (ganado y perdido) y precalificación.
- Identidad, con uniones sugeridas, interruptor de IA por conversación y notas fijas.

**Identidad `person_id`**
- Teléfono, BSUID, IGSID, PSID, email y `visit_id` cuelgan de la persona.
- Unión automática solo cuando la coincidencia es exacta; fusión con historial.

**Embudo Kanban**
- Arrastrar y soltar, días en la etapa, tarjetas estancadas y valor esperado por probabilidad.
- Ganado pide el valor; perdido pide el motivo.

**Seguimientos y «siguiente acción»** en cada chat.

**Agente de IA por cuenta**
- Modelo principal y de respaldo de proveedores distintos, con interruptor por fallas.
- Instrucciones, base de conocimiento, criterios de precalificación y catálogo cerrado de etiquetas.
- Paso a humano con nota y siguiente acción.
- Registro de tokens y costo por llamada, y tope mensual.

**Reparto y SLA**
- Turno, carga y puntaje de atención.
- Reasignación cuando vence el tiempo máximo, con registro inmutable.
- Si nadie responde, el aviso sube al gerente.

**Automatizaciones**: constructor visual con disparador, palabra clave, condición, espera, acciones y webhook firmado.

**Panel central (operador)**: agencias y empresas (alta, suspensión y entrada a cada cuenta) y consumo de IA por empresa, modelo, tarea y conversación, con tabla de precios fechada.

**Marca blanca**: color y logo por agencia y cuenta. Mascota Redzy en estados vacíos y celebraciones.

**Roles**: propietario, administrador, gerente, asesor y observador, con aislamiento por cuenta.

Lo que sigue (atribución, pagos Bre-B/Wompi, tiendas, difusiones y otros canales) está en [docs/roadmap.md](docs/roadmap.md).
