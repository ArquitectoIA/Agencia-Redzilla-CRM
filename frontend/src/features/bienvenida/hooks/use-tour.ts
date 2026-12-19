"use client";

import { useCallback } from "react";
import { useSession } from "@/features/auth/store/session.store";
import { ayudaService } from "@/features/ayuda/api/ayuda.service";
import { useTour } from "../store/tour.store";

/**
 * Cierra el tour (terminado o saltado) y anota que la persona ya lo hizo. Se ve al instante; si el servidor no responde
 * no se insiste: lo peor que pasa es que «Repetir tour» siga diciendo que aún no lo hizo.
 */
export function useCerrarTour() {
  const cerrar = useTour((s) => s.cerrar);
  const marcar = useSession((s) => s.marcarTourVisto);
  const yaVisto = useSession((s) => s.user?.tourVisto ?? false);
  return useCallback(() => {
    cerrar();
    if (yaVisto) return;
    marcar();
    void ayudaService.tourVisto().catch(() => undefined);
  }, [cerrar, marcar, yaVisto]);
}
