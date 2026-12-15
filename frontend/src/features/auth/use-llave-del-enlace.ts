import { useSyncExternalStore } from "react";

const suscribir = (cb: () => void) => {
  window.addEventListener("hashchange", cb);
  return () => window.removeEventListener("hashchange", cb);
};

/** La llave de un enlace del correo viaja después de `#`: así no llega a los registros del servidor. `null` mientras carga. */
export function useLlaveDelEnlace(): string | null {
  return useSyncExternalStore(suscribir, () => window.location.hash.slice(1), () => null);
}
