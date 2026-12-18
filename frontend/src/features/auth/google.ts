import type { SessionUser } from "./types";

/** Pantallas de Redzy a las que puede volver la persona desde Google: coinciden con las que acepta el servidor. */
export type OrigenGoogle = "login" | "registro";

/** Dirección que abre el botón «Continuar con Google»: pasa por el servidor, que guarda lo que hay que recordar y manda a Google. */
export const urlDeGoogle = (origen: OrigenGoogle) => `/api/auth/google/start?from=${origen}`;

const MENSAJES: Record<string, string> = {
  denegado: "No diste permiso en Google. Intenta de nuevo o entra con tu correo.",
  "no-disponible": "El acceso con Google no está disponible por ahora. Entra con tu correo.",
  "intenta-de-nuevo": "No pudimos entrar con Google. Intenta de nuevo.",
  "correo-sin-verificar": "Google no tiene verificado ese correo. Entra con tu correo y contraseña.",
  "otra-cuenta": "Ese correo ya está unido a otra cuenta de Google. Usa esa o entra con tu correo.",
};

/** El mensaje de un código `?google=` de la dirección; `null` si no hay o no se conoce. */
export function mensajeDeGoogle(codigo: string | null): string | null {
  return codigo ? (MENSAJES[codigo] ?? MENSAJES["intenta-de-nuevo"]!) : null;
}

/** A dónde va quien acaba de entrar; `null` si su usuario no tiene ninguna cuenta a la que entrar. */
export function destinoDeEntrada(user: SessionUser): string | null {
  if (user.accounts.length > 0) return "/bandeja";
  if (user.isPlatformAdmin || user.agencies.length > 0) return "/admin/empresas";
  return null;
}
