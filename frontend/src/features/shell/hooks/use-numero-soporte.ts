"use client";

import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api/client";

/**
 * El número de WhatsApp de asistencia que el equipo guardó en el administrador (A7). Se lee sin sesión: lo usa también la pantalla de
 * ingreso. Mientras llega, o si no hay uno guardado, devuelve `undefined` y los enlaces usan el número del servidor.
 */
export function useNumeroSoporte(): string | undefined {
  const { data } = useQuery({
    queryKey: ["soporte-numero"],
    queryFn: () => api.get<{ numero: string | null }>("/soporte/asistencia", { noAccount: true }),
    staleTime: 5 * 60_000,
    retry: false,
  });
  return data?.numero ?? undefined;
}
