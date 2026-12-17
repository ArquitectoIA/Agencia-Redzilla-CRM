import { defineConfig } from "@playwright/test";

/**
 * Pruebas de la interfaz (regla 2 de la constitución): `pnpm test:e2e`.
 *
 * Necesitan la API y la base de demostración levantadas (ver el README del frontend):
 *   docker compose up -d · cd backend && pnpm db:migrate && pnpm db:seed && pnpm start:dev
 * La web se levanta sola si no está corriendo.
 *
 * Por defecto usan Chromium de Playwright (`pnpm exec playwright install chromium`). Para usar un navegador ya
 * instalado en el equipo, sin descargar nada: `PW_CHANNEL=msedge` o `PW_CHANNEL=chrome`.
 */
const BASE_URL = process.env.E2E_BASE_URL ?? "http://localhost:3000";

/** Los anchos que exige la especificación de la Bandeja: escritorio y móvil. */
const escritorio = (ancho: number, alto = 800) => ({ viewport: { width: ancho, height: alto } });
const movil = (ancho: number, alto = 800) => ({ viewport: { width: ancho, height: alto }, isMobile: true, hasTouch: true });

export default defineConfig({
  testDir: "./e2e",
  // Inicia sesión una sola vez por rol al comenzar (la API limita los inicios de sesión a 10 por minuto).
  globalSetup: "./e2e/global-setup.ts",
  // Comparten la misma base de demostración y la API limita los inicios de sesión: se corren de a uno.
  workers: 1,
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  timeout: 30_000,
  expect: { timeout: 8_000 },
  reporter: [["list"], ["html", { open: "never", outputFolder: "playwright-report" }]],
  outputDir: "test-results",
  use: {
    baseURL: BASE_URL,
    channel: process.env.PW_CHANNEL || undefined,
    locale: "es-CO",
    timezoneId: "America/Bogota",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "escritorio-1440", use: escritorio(1440, 900) },
    { name: "escritorio-1366", use: escritorio(1366, 768) },
    { name: "escritorio-1024", use: escritorio(1024, 768) },
    { name: "movil-390", use: movil(390, 844) },
    { name: "movil-375", use: movil(375, 812) },
    { name: "movil-360", use: movil(360, 740) },
  ],
  webServer: {
    command: "pnpm dev",
    url: BASE_URL,
    reuseExistingServer: true,
    // Número falso de asistencia: las pruebas de ayuda exigen que llegue a los enlaces.
    env: {
      NEXT_PUBLIC_SOPORTE_WHATSAPP: process.env.NEXT_PUBLIC_SOPORTE_WHATSAPP || "573000000000",
      // Calendario de la llamada gratis (C1): un enlace falso para comprobar que llega al botón.
      NEXT_PUBLIC_LLAMADA_URL: process.env.NEXT_PUBLIC_LLAMADA_URL || "https://calendar.app.google/redzy-prueba",
    },
    timeout: 120_000,
  },
});
