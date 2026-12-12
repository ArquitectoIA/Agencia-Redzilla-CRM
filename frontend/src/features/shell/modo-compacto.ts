import { useBarra } from "./store/barra.store";
import { useVista } from "./store/vista.store";

/**
 * Enciende o apaga el Modo Compacto: solo contrae (o abre) el menú lateral principal. La ficha y los filtros no se tocan.
 * El primer dato (la persona) ya no hace falta: se conserva para no cambiar a quien llama (el inicio de sesión).
 */
export function aplicarModoCompacto(_usuarioId: string, valor: boolean) {
  useBarra.getState().cambiar("compacto", valor);
  useVista.getState().setMenuCompacto(valor);
}
