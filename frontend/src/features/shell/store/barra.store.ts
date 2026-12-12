import { create } from "zustand";
import { persist } from "zustand/middleware";

/** Interruptores de la barra de arriba. Se guardan en este navegador. */
export type FuncionDeBarra = "notificaciones" | "compacto";

interface BarraState {
  activas: Record<FuncionDeBarra, boolean>;
  cambiar: (id: FuncionDeBarra, valor: boolean) => void;
}

export const useBarra = create<BarraState>()(
  persist(
    (set) => ({
      // Modo compacto apagado = todos los menús que se pliegan entran abiertos; encendido = entran plegados.
      activas: { notificaciones: true, compacto: false },
      cambiar: (id, valor) => set((s) => ({ activas: { ...s.activas, [id]: valor } })),
    }),
    { name: "redzy.barra" },
  ),
);
