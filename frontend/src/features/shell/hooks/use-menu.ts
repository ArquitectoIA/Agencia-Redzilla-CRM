"use client";

import { useMemo } from "react";
import { useActiveAccount } from "@/features/auth/store/session.store";
import { useBroadcastsAccess } from "@/features/broadcasts";
import { useInboxCounts } from "@/features/inbox/hooks/use-inbox";
import { useTaskCounts } from "@/features/tasks";
import { AJUSTES_NAV, contadoresDelMenu, entradasVisibles, gruposVisibles } from "../navigation";

/**
 * Todo lo que necesitan la barra lateral y la barra de abajo del celular, calculado una sola vez y solo cuando cambia
 * algo (cargo, permiso o contadores): los bloques visibles, Ajustes y los números de los globitos.
 */
export function useMenu() {
  const account = useActiveAccount();
  const role = account?.role;
  const { data: conteoBandeja } = useInboxCounts();
  const { data: conteoTareas } = useTaskCounts();
  const difusiones = useBroadcastsAccess().canSend;
  const grupos = useMemo(() => gruposVisibles(role, { difusiones }), [role, difusiones]);
  const ajustes = useMemo(() => entradasVisibles([AJUSTES_NAV], role, { difusiones })[0], [role, difusiones]);
  const badges = useMemo(() => contadoresDelMenu(role, conteoBandeja, conteoTareas), [role, conteoBandeja, conteoTareas]);
  return { account, role, difusiones, grupos, ajustes, badges };
}
