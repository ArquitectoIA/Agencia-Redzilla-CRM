"use client";

import { useQuery } from "@tanstack/react-query";
import { useSession } from "@/features/auth/store/session.store";
import { pushService } from "../api/push.service";

/** Quién tiene avisos activados en la cuenta activa. Solo para quien administra o gestiona el equipo. */
export function usePushMembers() {
  const acc = useSession((s) => s.activeAccountId);
  return useQuery({ queryKey: ["push-members", acc], queryFn: pushService.members, enabled: !!acc, staleTime: 30_000 });
}
