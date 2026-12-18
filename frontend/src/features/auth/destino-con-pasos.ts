import { ayudaService } from "@/features/ayuda/api/ayuda.service";
import { destinoDeEntrada } from "./google";
import type { SessionUser } from "./types";

/** Cuánto se espera al servidor antes de entrar a la Bandeja sin saber si faltan pasos. */
const ESPERA_MS = 1500;

/**
 * U10 · A dónde va quien entra. Si le faltan primeros pasos (el servidor decide: solo dueño o administrador de una cuenta
 * incompleta) entra al Resumen, donde están arriba. Todos los demás, y quien no recibe respuesta a tiempo, entran como siempre.
 * Debe llamarse con la sesión ya guardada: la pregunta lleva el token y la cuenta activa.
 */
export async function destinoConPasos(user: SessionUser, espera = ESPERA_MS): Promise<string | null> {
  const base = destinoDeEntrada(user);
  if (base !== "/bandeja") return base;
  try {
    const pasos = await Promise.race([ayudaService.primerosPasos(), new Promise<null>((r) => setTimeout(() => r(null), espera))]);
    return pasos?.visible ? "/inicio" : base;
  } catch {
    return base;
  }
}
