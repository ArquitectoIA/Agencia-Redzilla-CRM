"use client";

import { useEffect } from "react";
import { api } from "@/lib/api/client";
import { useActiveAccount } from "@/features/auth/store/session.store";
import { useVista } from "../store/vista.store";

interface VistaServidor {
  ficha: boolean | null;
  menuCompacto: boolean | null;
}

/**
 * Lleva la vista de la Bandeja (ficha y menú) al servidor, por persona y cuenta, para que la acompañe a otro equipo.
 * Al entrar se lee lo guardado; si no hay nada, lo que ya había elegido en este navegador sube una vez. Después, cada
 * cambio se guarda. Si el servidor no responde, la vista sigue funcionando con lo del navegador.
 */
export function VistaSync() {
  const accountId = useActiveAccount()?.id;
  // El fondo del chat se aplica con un atributo en <html> (los estilos están en globals.css).
  const fondo = useVista((s) => s.fondo);
  const fondoPropio = useVista((s) => s.fondoPropio);
  const fondoBrillo = useVista((s) => s.fondoBrillo);
  useEffect(() => {
    // Velo sobre la imagen propia: negro para oscurecer, blanco para aclarar.
    const fuerza = Math.abs(fondoBrillo) / 100;
    const color = fondoBrillo >= 0 ? "0 0 0" : "255 255 255";
    document.documentElement.style.setProperty("--fondo-velo", `linear-gradient(rgb(${color} / ${fuerza}), rgb(${color} / ${fuerza}))`);
  }, [fondoBrillo]);
  useEffect(() => {
    const raiz = document.documentElement;
    const propioValido = fondoPropio?.startsWith("data:image/") ? fondoPropio : null;
    raiz.dataset.fondo = fondo === "propio" && !propioValido ? "puntos" : fondo;
    if (propioValido) raiz.style.setProperty("--fondo-propio", `url("${propioValido}")`);
    else raiz.style.removeProperty("--fondo-propio");
  }, [fondo, fondoPropio]);

  useEffect(() => {
    if (!accountId) return;
    let activo = true;
    let hidratado = false;
    let desuscribir = () => {};

    api
      .get<VistaServidor>("/members/me/view")
      .then((servidor) => {
        if (!activo) return;
        const local = useVista.getState();
        if (servidor.ficha === null && servidor.menuCompacto === null) {
          // Nada guardado todavía: sube lo que esta persona ya había elegido aquí.
          if (local.ficha !== null || local.menuCompacto !== null) void api.put("/members/me/view", { ficha: local.ficha, menuCompacto: local.menuCompacto }).catch(() => {});
        } else {
          useVista.setState({ ficha: servidor.ficha, menuCompacto: servidor.menuCompacto });
        }
        hidratado = true;
        let anterior = { ficha: useVista.getState().ficha, menuCompacto: useVista.getState().menuCompacto };
        desuscribir = useVista.subscribe((s) => {
          if (!hidratado) return;
          const cambios: Partial<VistaServidor> = {};
          if (s.ficha !== anterior.ficha) cambios.ficha = s.ficha;
          if (s.menuCompacto !== anterior.menuCompacto) cambios.menuCompacto = s.menuCompacto;
          anterior = { ficha: s.ficha, menuCompacto: s.menuCompacto };
          if (Object.keys(cambios).length) void api.put("/members/me/view", cambios).catch(() => {});
        });
      })
      .catch(() => {});

    return () => {
      activo = false;
      desuscribir();
    };
  }, [accountId]);

  return null;
}
