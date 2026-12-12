import { useBarra } from "./store/barra.store";
import { useVista } from "./store/vista.store";

/** Enciende o apaga el Modo Compacto: solo contrae (o abre) el menú lateral principal. La ficha y los filtros no se tocan. */
export function aplicarModoCompacto(valor: boolean) {
  useBarra.getState().cambiar("compacto", valor);
  useVista.getState().setMenuCompacto(valor);
}
