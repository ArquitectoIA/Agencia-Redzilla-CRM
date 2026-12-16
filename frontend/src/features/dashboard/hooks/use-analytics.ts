"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useSession } from "@/features/auth/store/session.store";
import { analyticsService, type InformePeriodo } from "../api/analytics.service";

export function useOverview(period: InformePeriodo, enabled = true) {
  const acc = useSession((s) => s.activeAccountId);
  return useQuery({ queryKey: ["analytics", acc, "overview", period], queryFn: () => analyticsService.overview(period), enabled: !!acc && enabled, placeholderData: keepPreviousData });
}

export function useTeamStats(period: InformePeriodo, enabled = true) {
  const acc = useSession((s) => s.activeAccountId);
  return useQuery({ queryKey: ["analytics", acc, "team", period], queryFn: () => analyticsService.team(period), enabled: !!acc && enabled, placeholderData: keepPreviousData });
}

export function useAttention() {
  const acc = useSession((s) => s.activeAccountId);
  return useQuery({ queryKey: ["analytics", acc, "attention"], queryFn: analyticsService.attention, enabled: !!acc, refetchInterval: 60_000 });
}
