"use client";

import { useQuery } from "@tanstack/react-query";
import { useSession } from "@/features/auth/store/session.store";
import { analyticsService } from "../api/analytics.service";

export function useOverview(days: number, enabled = true) {
  const acc = useSession((s) => s.activeAccountId);
  return useQuery({ queryKey: ["analytics", acc, "overview", days], queryFn: () => analyticsService.overview(days), enabled: !!acc && enabled });
}

export function useTeamStats(days: number, enabled = true) {
  const acc = useSession((s) => s.activeAccountId);
  return useQuery({ queryKey: ["analytics", acc, "team", days], queryFn: () => analyticsService.team(days), enabled: !!acc && enabled });
}

export function useAttention() {
  const acc = useSession((s) => s.activeAccountId);
  return useQuery({ queryKey: ["analytics", acc, "attention"], queryFn: analyticsService.attention, enabled: !!acc, refetchInterval: 60_000 });
}
