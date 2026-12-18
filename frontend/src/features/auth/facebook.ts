import type { OrigenGoogle } from "./google";

/** Pantallas de Redzy a las que puede volver la persona desde Facebook: las mismas que acepta el servidor. */
export type OrigenFacebook = OrigenGoogle;

/** Dirección que abre el botón «Continuar con Facebook»: pasa por el servidor, que guarda lo que hay que recordar y manda a Facebook. */
export const urlDeFacebook = (origen: OrigenFacebook) => `/api/auth/facebook/start?from=${origen}`;

const MENSAJES: Record<string, string> = {
  denegado: "No diste permiso en Facebook. Intenta de nuevo o entra con tu correo.",
  "no-disponible": "El acceso con Facebook no está disponible por ahora. Entra con tu correo.",
  "intenta-de-nuevo": "No pudimos entrar con Facebook. Intenta de nuevo.",
};

/** El mensaje de un código `?facebook=` de la dirección; `null` si no hay o no se conoce. */
export function mensajeDeFacebook(codigo: string | null): string | null {
  return codigo ? (MENSAJES[codigo] ?? MENSAJES["intenta-de-nuevo"]!) : null;
}
