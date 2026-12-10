"use client";

import { useCallback, useSyncExternalStore } from "react";

const EVENTO = "redzy-ajuste-local";

/** Un ajuste de pantalla que se recuerda en este navegador (por ejemplo, «vista compacta» o las columnas contraídas). */
export function useAjusteLocal(clave: string, porDefecto = ""): [string, (valor: string) => void] {
  const suscribir = useCallback((aviso: () => void) => {
    window.addEventListener(EVENTO, aviso);
    window.addEventListener("storage", aviso);
    return () => {
      window.removeEventListener(EVENTO, aviso);
      window.removeEventListener("storage", aviso);
    };
  }, []);
  const valor = useSyncExternalStore(
    suscribir,
    () => {
      try {
        return window.localStorage.getItem(clave) ?? porDefecto;
      } catch {
        return porDefecto;
      }
    },
    () => porDefecto,
  );
  const poner = useCallback(
    (nuevo: string) => {
      try {
        window.localStorage.setItem(clave, nuevo);
      } catch {
        /* sin almacenamiento: el ajuste dura hasta recargar */
      }
      window.dispatchEvent(new Event(EVENTO));
    },
    [clave],
  );
  return [valor, poner];
}
