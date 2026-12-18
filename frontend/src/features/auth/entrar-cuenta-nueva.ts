import { useSession } from "./store/session.store";
import type { AuthResponse } from "./types";

/**
 * Único punto de entrada a una cuenta recién creada (correo y Google; Facebook después).
 * La bienvenida (C1) se engancha aquí.
 */
export function entrarACuentaNueva(res: AuthResponse, ir: (ruta: string) => void) {
  useSession.getState().setSession(res.accessToken, res.user);
  ir("/bandeja");
}
