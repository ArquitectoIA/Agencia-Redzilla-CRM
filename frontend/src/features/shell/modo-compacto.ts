import { plegarSeccionesDeFiltros } from "@/features/inbox/components/panel-de-filtros-base";
import { useBarra } from "./store/barra.store";
import { useVista } from "./store/vista.store";

/** Enciende o apaga el Modo Compacto en toda la plataforma: el interruptor, el menú lateral, las secciones de filtros y los bloques de la ficha. */
export function aplicarModoCompacto(usuarioId: string, valor: boolean) {
  useBarra.getState().cambiar("compacto", valor);
  useVista.getState().setMenuCompacto(valor);
  plegarSeccionesDeFiltros(usuarioId, valor);
}
