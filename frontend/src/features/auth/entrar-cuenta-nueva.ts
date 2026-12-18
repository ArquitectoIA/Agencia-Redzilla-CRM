import { destinoConPasos } from "./destino-con-pasos";
import { useSession } from "./store/session.store";
import type { AuthResponse } from "./types";

/**
 * Único punto de entrada a una cuenta recién creada (correo, Google y Facebook).
 * La bienvenida (C1) se engancha aquí.
 */
export async function entrarACuentaNueva(res: AuthResponse, ir: (ruta: string) => void) {
  useSession.getState().setSession(res.accessToken, res.user);
  // U10: el servidor decide si faltan primeros pasos (una cuenta recién creada sale incompleta y entra al Resumen; quien ya tenía cuenta y entra por Facebook sigue la regla común).
  ir((await destinoConPasos(res.user)) ?? "/bandeja");
}
