"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { LayoutGrid, List, Plus, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge, Input, Segmented, Select, Skeleton } from "@/components/ui/primitives";
import { PageHeader } from "@/components/layout/page-header";
import { useActiveAccount } from "@/features/auth/store/session.store";
import { useMemberMap, useMembers } from "@/features/team";
import { formatMoney, timeAgo } from "@/lib/format";
import { pipelineService } from "../api/pipeline.service";
import { useBoard } from "../hooks/use-pipeline";
import { KanbanBoard } from "./kanban-board";
import { NewOpportunityDialog } from "./new-opportunity-dialog";

type Tab = "all" | "open" | "won" | "lost";

export function PipelinePage() {
  const account = useActiveAccount();
  const params = useSearchParams();
  const [view, setView] = useState<"board" | "list">("board");
  const [tab, setTab] = useState<Tab>("open");
  const [search, setSearch] = useState("");
  const [ownerId, setOwnerId] = useState("");
  const [creating, setCreating] = useState(() => params.get("nueva") === "1");
  const query = { search: search || undefined, ownerId: ownerId || undefined };
  const { data: board, isPending } = useBoard(query);
  const { data: team } = useMembers();
  const members = useMemberMap();
  const list = useQuery({ queryKey: ["pipeline", account?.id, "list", tab, ownerId], queryFn: () => pipelineService.list({ status: tab, ownerId: ownerId || undefined }), enabled: view === "list" });
  const isAdvisor = account?.role === "ADVISOR";
  const openTotal = board?.columns.filter((c) => c.stage.kind === "OPEN").reduce((s, c) => s + c.total, 0) ?? 0;
  const expected = board?.columns.reduce((s, c) => s + (c.stage.kind === "OPEN" ? c.expected : 0), 0) ?? 0;

  return (
    <div className="flex h-full flex-col">
      <div className="px-4 pt-6 pb-4 md:px-8 md:pt-8">
        <PageHeader
          title="Embudo de ventas"
          description={board ? `${formatMoney(openTotal, account?.currency)} abiertos · ${formatMoney(expected, account?.currency)} esperado según la probabilidad de cada etapa` : undefined}
          actions={
            <>
              <Segmented
                value={view}
                onChange={setView}
                options={[
                  { value: "board", label: <LayoutGrid className="size-4" /> },
                  { value: "list", label: <List className="size-4" /> },
                ]}
              />
              {account?.role !== "VIEWER" ? (
                <Button variant="primary" onClick={() => setCreating(true)}>
                  <Plus /> Nueva {account?.saleLabel?.toLowerCase()}
                </Button>
              ) : null}
            </>
          }
        />
        <div className="mt-4 flex flex-wrap gap-2">
          <div className="relative w-full max-w-xs">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar" className="h-9 pl-9" />
          </div>
          {!isAdvisor ? (
            <Select value={ownerId} onChange={(e) => setOwnerId(e.target.value)} className="h-9 w-48">
              <option value="">Todo el equipo</option>
              {team?.members.map((m) => (
                <option key={m.userId} value={m.userId}>
                  {m.name}
                </option>
              ))}
            </Select>
          ) : null}
          {view === "list" ? (
            <Segmented
              value={tab}
              onChange={setTab}
              options={[
                { value: "all", label: "Todas" },
                { value: "open", label: "Abiertas" },
                { value: "won", label: "Ganadas" },
                { value: "lost", label: "Perdidas" },
              ]}
            />
          ) : null}
        </div>
      </div>
      <div className="min-h-0 flex-1">
        {view === "board" ? (
          isPending || !board ? (
            <div className="flex gap-4 px-8">
              {Array.from({ length: 5 }).map((_, i) => (
                <Skeleton key={i} className="h-96 w-[290px] rounded-2xl" />
              ))}
            </div>
          ) : (
            <KanbanBoard board={board} query={query} />
          )
        ) : (
          <div className="px-4 pb-8 md:px-8">
            <div className="overflow-hidden rounded-2xl border border-border bg-surface">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-surface-2/80 text-left text-[12px] text-muted">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">Oportunidad</th>
                    <th className="px-4 py-2.5 font-medium">Etapa</th>
                    <th className="px-4 py-2.5 font-medium">Responsable</th>
                    <th className="px-4 py-2.5 text-right font-medium">Valor</th>
                    <th className="px-4 py-2.5 font-medium">Actualizada</th>
                  </tr>
                </thead>
                <tbody>
                  {list.data?.map((o) => (
                    <tr key={o.id} className="border-t border-border/70 hover:bg-surface-2/50">
                      <td className="px-4 py-3 font-medium">{o.title}</td>
                      <td className="px-4 py-3">
                        <Badge tone={o.stage?.kind === "WON" ? "success" : o.stage?.kind === "LOST" ? "danger" : "neutral"}>{o.stage?.name}</Badge>
                      </td>
                      <td className="px-4 py-3 text-muted">{o.ownerId ? members.get(o.ownerId)?.name : "—"}</td>
                      <td className="px-4 py-3 text-right font-semibold tabular">{formatMoney(o.value, account?.currency)}</td>
                      <td className="px-4 py-3 text-muted">{timeAgo(o.updatedAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
      <NewOpportunityDialog open={creating} onOpenChange={setCreating} />
    </div>
  );
}
