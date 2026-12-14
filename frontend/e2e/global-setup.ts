import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { request, type FullConfig } from "@playwright/test";
import { USUARIOS, type Rol } from "./usuarios";

/** Dónde quedan las sesiones de la corrida (no se sube al repositorio). */
export const ARCHIVO_SESIONES = join(__dirname, ".auth", "sesiones.json");

/** Roles que usan las pruebas. Cada inicio de sesión cuenta para el límite de la API (10 por minuto). */
const ROLES: Rol[] = ["gerente", "propietario", "asesor", "observador", "otraEmpresa", "operador"];
const CLAVE = process.env.E2E_PASSWORD ?? "Redzy2026!";

const esperar = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Inicia sesión **una sola vez por rol al comienzo de la corrida** y guarda el resultado. Antes cada proyecto
 * (ancho de pantalla) volvía a iniciar sesión y la API, que limita los inicios, respondía 429 a partir del décimo.
 */
export default async function globalSetup(config: FullConfig) {
  const baseURL = config.projects[0]?.use.baseURL ?? process.env.E2E_BASE_URL ?? "http://localhost:3000";
  const api = await request.newContext({ baseURL });
  const sesiones: Partial<Record<Rol, string>> = {};
  try {
    for (const rol of ROLES) {
      for (let intento = 1; ; intento++) {
        const res = await api.post("/api/auth/login", { data: { email: USUARIOS[rol], password: CLAVE } });
        if (res.ok()) {
          sesiones[rol] = await res.text();
          break;
        }
        // Límite de inicios de sesión alcanzado: se espera lo que pide la API y se reintenta.
        if (res.status() === 429 && intento < 4) {
          const espera = Number(res.headers()["retry-after"] ?? 20);
          console.log(`Límite de inicios de sesión; espero ${espera}s para ${rol}…`);
          await esperar(espera * 1000);
          continue;
        }
        throw new Error(`No se pudo iniciar sesión como ${rol} (HTTP ${res.status()}). ¿Está la API levantada y la base sembrada con «pnpm db:seed»?`);
      }
    }
  } finally {
    await api.dispose();
  }
  mkdirSync(dirname(ARCHIVO_SESIONES), { recursive: true });
  writeFileSync(ARCHIVO_SESIONES, JSON.stringify({ creadas: Date.now(), sesiones }), "utf8");
}
