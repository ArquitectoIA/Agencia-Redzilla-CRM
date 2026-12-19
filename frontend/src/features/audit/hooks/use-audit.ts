"use client";

import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useSession } from "@/features/auth/store/session.store";
import { auditService, type FiltrosAuditoria } from "../api/audit.service";

/** Páginas de 30; el cursor lo da el servidor. */
export function useAuditoria(filtros: FiltrosAuditoria) {
  const acc = useSession((s) => s.activeAccountId);
  return useInfiniteQuery({
    queryKey: ["audit", acc, filtros],
    queryFn: ({ pageParam }) => auditService.lista(filtros, pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (ultima) => ultima.nextCursor ?? undefined,
    enabled: !!acc,
  });
}

export function useTiposAuditoria() {
  const acc = useSession((s) => s.activeAccountId);
  return useQuery({ queryKey: ["audit-types", acc], queryFn: auditService.tipos, enabled: !!acc, staleTime: 10 * 60_000 });
}
