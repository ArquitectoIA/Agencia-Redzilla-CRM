import { useSyncExternalStore } from "react";
import { mensajeDeGoogle } from "./google";

const sinSuscripcion = () => () => {};
const codigoDeLaDireccion = () => new URLSearchParams(window.location.search).get("google");

/**
 * Si el servidor devolvió a la persona con un `?google=…` (negó el permiso, falló…), da el mensaje. Se lee de la dirección
 * aquí y no con `useSearchParams` para que la pantalla siga siendo estática; en el servidor no hay mensaje.
 */
export function useAvisoDeGoogle(): string | null {
  const codigo = useSyncExternalStore(sinSuscripcion, codigoDeLaDireccion, () => null);
  return mensajeDeGoogle(codigo);
}
