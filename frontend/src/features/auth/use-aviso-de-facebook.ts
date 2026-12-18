import { useSyncExternalStore } from "react";
import { mensajeDeFacebook } from "./facebook";

const sinSuscripcion = () => () => {};
const codigoDeLaDireccion = () => new URLSearchParams(window.location.search).get("facebook");

/** Igual que el de Google: si el servidor devolvió a la persona con un `?facebook=…`, da el mensaje. En el servidor no hay mensaje. */
export function useAvisoDeFacebook(): string | null {
  const codigo = useSyncExternalStore(sinSuscripcion, codigoDeLaDireccion, () => null);
  return mensajeDeFacebook(codigo);
}
