"use client";

import { useSession } from "@/features/auth/store/session.store";

/**
 * ¿Toca mostrar la bienvenida del primer ingreso? Sí, si la persona aún no la ha visto. No se muestra (ni se da por vista)
 * con la cuenta bloqueada por falta de pago ni en «Suscripción»: ahí lo urgente es pagar y la ventana lo taparía.
 */
export function useBienvenidaPendiente(bloqueada: boolean, ruta: string): boolean {
  const vista = useSession((s) => s.user?.bienvenidaVista ?? true);
  return !vista && !bloqueada && !ruta.startsWith("/suscripcion");
}
