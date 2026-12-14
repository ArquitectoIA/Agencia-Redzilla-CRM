# Redzy · Web

Next.js 16 (App Router) + Tailwind v4 + TanStack Query, organizado por features (`src/features/<feature>/{api,hooks,components,types}`).

Ver el [README principal](../README.md) y la [arquitectura](../docs/arquitectura.md).

```bash
pnpm install
pnpm dev      # http://localhost:3000 (la API debe correr en :4000)
```

Variables opcionales: `API_URL` (proxy de /api, por defecto http://localhost:4000) `NEXT_PUBLIC_SOCKET_URL` y `NEXT_PUBLIC_SOPORTE_WHATSAPP` (número del botón de ayuda).

> El frontend usa **pnpm 12.21.0** (campo `packageManager`). Con una versión anterior, `pnpm install` falla con «lockfile is broken». Se activa con `corepack enable` o `npx pnpm@12.21.0 install`.

## Pruebas de la interfaz (Playwright)

`pnpm test:e2e` abre la aplicación en un navegador real y comprueba lo que ve una persona. Se corre en **cinco anchos**: escritorio 1440, 1366 y 1024 px, y móvil 390 y 360 px.

Antes hace falta tener levantado el entorno de desarrollo con datos de demostración:

```bash
docker compose up -d                                  # Postgres y Redis
cd backend && pnpm db:migrate && pnpm db:seed         # tablas y datos de demo
pnpm start:dev                                        # API en :4000
cd ../frontend && pnpm exec playwright install chromium   # solo la primera vez
pnpm test:e2e
```

- La web se levanta sola si no está corriendo.
- Para **no descargar el navegador de Playwright**, usa el que ya está instalado: `PW_CHANNEL=msedge pnpm test:e2e` (o `chrome`).
- Un solo ancho: `pnpm test:e2e --project=movil-390`. Una prueba: `pnpm test:e2e --grep observador`.
- Al fallar, la captura y la traza quedan en `test-results/`; el informe, en `playwright-report/` (`pnpm exec playwright show-report`).
- Las pruebas **inician sesión una sola vez por rol** al comienzo (`e2e/global-setup.ts`), porque la API limita los inicios de sesión a 10 por minuto, y la web recibe esa sesión por su flujo normal de renovación (`e2e/fixtures.ts`). Usan los usuarios de la base de demostración (contraseña en el README principal); con otra contraseña, `E2E_PASSWORD`.
- **Si la base de demo tiene más de un día**, los chats de WhatsApp pierden su ventana de 24 h y varias pruebas fallan ("no aparece la caja de texto") aunque el código esté bien. No hace falta borrar nada: `cd backend && pnpm db:refrescar-demo` mueve esas horas hacia adelante (se puede correr las veces que haga falta; no corre en producción ni contra una base que no sea de esta máquina). Solo toca los chats que creó la siembra y solo la hora que decide la ventana: lo que muestra la pantalla («Ayer», el orden, el plazo de respuesta) no cambia. El comando dice contra qué base corre al empezar.
- Cada arreglo de la Bandeja agrega su archivo `e2e/<tema>.spec.ts`, y la prueba se escribe **antes** del arreglo, para ver que falla por el motivo correcto.
