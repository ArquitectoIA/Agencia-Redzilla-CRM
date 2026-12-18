import { useSession } from "./store/session.store";
import type { AuthResponse } from "./types";

/**
 * Único punto de entrada a una cuenta recién creada (correo, Google y Facebook).
 * La bienvenida (C1) se engancha aquí.
 */
export function entrarACuentaNueva(res: AuthResponse, ir: (ruta: string) => void) {
  useSession.getState().setSession(res.accessToken, res.user);
  // U10: una cuenta recién creada está vacía; entra al Resumen, donde están los primeros pasos.
  ir(res.user.accounts.length > 0 ? "/inicio" : "/bandeja");
}
