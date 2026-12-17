"use client";

import { useCallback } from "react";
import { useSession } from "@/features/auth/store/session.store";
import { ayudaService } from "@/features/ayuda/api/ayuda.service";

/**
 * Anota que la bienvenida ya se vio. Se ve al instante (la ventana se cierra sin esperar) y, si el servidor
 * no responde, no se insiste: lo peor que pasa es que vuelva a salir en el próximo ingreso.
 */
export function useMarcarBienvenidaVista() {
  const marcar = useSession((s) => s.marcarBienvenidaVista);
  return useCallback(() => {
    marcar();
    void ayudaService.bienvenidaVista().catch(() => undefined);
  }, [marcar]);
}
