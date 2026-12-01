"use client";

import { useState } from "react";
import { ArrowDownWideNarrow, FlaskConical, Search, SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Select, Skeleton, Tip } from "@/components/ui/primitives";
import { Popover } from "@/components/ui/overlays";
import { EmptyState } from "@/components/brand/brand";
import { useActiveAccount } from "@/features/auth/store/session.store";
import { useMemberMap, useMembers } from "@/features/team";
import { useTags } from "@/features/contacts/hooks/use-contacts";
import { useChannels } from "@/features/settings/hooks/use-settings";
import { cn } from "@/lib/utils";
import { useConversations, useInboxCounts } from "../hooks/use-inbox";
import { VIEW_LABEL, type InboxFilters, type InboxView } from "../types";
import { ConversationItem } from "./conversation-item";
import { SimulatorDialog } from "./simulator-dialog";

const TEAM_VIEWS: InboxView[] = ["unanswered", "unread", "mine", "unassigned", "overdue", "bot", "all", "resolved"];
const ADVISOR_VIEWS: InboxView[] = ["unanswered", "unread", "mine", "overdue", "resolved"];

export function ConversationList({ activeId }: { activeId?: string }) {
  const account = useActiveAccount();
  const isAdvisor = account?.role === "ADVISOR";
  const [filters, setFilters] = useState<InboxFilters>({ view: isAdvisor ? "mine" : "unanswered", sort: "recent" });
  const [search, setSearch] = useState("");
  const [simOpen, setSimOpen] = useState(false);
  const { data: counts } = useInboxCounts();
  const query = useConversations({ ...filters, search: search.trim() || undefined });
  const members = useMemberMap();
  const { data: team } = useMembers();
  const { data: tags } = useTags();
  const { data: channels } = useChannels();
  const items = query.data?.pages.flatMap((p) => p.items) ?? [];
  const views = isAdvisor ? ADVISOR_VIEWS : TEAM_VIEWS;
  const activeFilters = [filters.channelId, filters.assigneeId, filters.tagId].filter(Boolean).length;
  const canSimulate = account && ["OWNER", "ADMIN", "MANAGER"].includes(account.role);

  return (
    <section className="flex h-full w-full flex-col border-r border-border bg-surface md:w-[360px] md:shrink-0 lg:w-[380px]">
      <header className="space-y-3 px-4 pt-4 pb-3">
        <div className="flex items-center justify-between">
          <h1 className="font-display text-xl font-bold">Bandeja</h1>
          <div className="flex items-center gap-1">
            {canSimulate ? (
              <Tip content="Simular un mensaje entrante (demo)">
                <Button variant="ghost" size="icon-sm" onClick={() => setSimOpen(true)} aria-label="Simulador">
                  <FlaskConical />
                </Button>
              </Tip>
            ) : null}
            <Tip content={filters.sort === "sla" ? "Orden: por vencimiento" : "Orden: más recientes"}>
              <Button
                variant={filters.sort === "sla" ? "subtle" : "ghost"}
                size="icon-sm"
                onClick={() => setFilters((f) => ({ ...f, sort: f.sort === "sla" ? "recent" : "sla" }))}
                aria-label="Cambiar orden"
              >
                <ArrowDownWideNarrow />
              </Button>
            </Tip>
            <Popover
              align="end"
              trigger={
                <Button variant={activeFilters ? "subtle" : "ghost"} size="icon-sm" aria-label="Filtros" className="relative">
                  <SlidersHorizontal />
                  {activeFilters ? <span className="absolute top-1 right-1 size-2 rounded-full bg-brand" /> : null}
                </Button>
              }
            >
              <div className="space-y-3">
                <p className="text-sm font-semibold">Filtros</p>
                <Select value={filters.channelId ?? ""} onChange={(e) => setFilters((f) => ({ ...f, channelId: e.target.value || undefined }))}>
                  <option value="">Todos los canales y números</option>
                  {channels?.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} {c.displayIdentifier ? `· ${c.displayIdentifier}` : ""}
                    </option>
                  ))}
                </Select>
                {!isAdvisor ? (
                  <Select value={filters.assigneeId ?? ""} onChange={(e) => setFilters((f) => ({ ...f, assigneeId: e.target.value || undefined }))}>
                    <option value="">Cualquier responsable</option>
                    {team?.members.map((m) => (
                      <option key={m.userId} value={m.userId}>
                        {m.name}
                      </option>
                    ))}
                  </Select>
                ) : null}
                <Select value={filters.tagId ?? ""} onChange={(e) => setFilters((f) => ({ ...f, tagId: e.target.value || undefined }))}>
                  <option value="">Cualquier etiqueta</option>
                  {tags?.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </Select>
                {activeFilters ? (
                  <Button variant="link" size="sm" onClick={() => setFilters((f) => ({ view: f.view, sort: f.sort }))}>
                    Limpiar filtros
                  </Button>
                ) : null}
              </div>
            </Popover>
          </div>
        </div>
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar por nombre, teléfono o mensaje" className="h-9 bg-surface-2 pl-9 shadow-none" />
        </div>
        <div className="scroll-thin -mx-4 flex gap-1.5 overflow-x-auto px-4 pb-0.5">
          {views.map((v) => (
            <button
              key={v}
              onClick={() => setFilters((f) => ({ ...f, view: v }))}
              className={cn(
                "flex h-7 shrink-0 items-center gap-1.5 rounded-full border px-3 text-[12.5px] font-medium transition",
                filters.view === v ? "border-foreground bg-foreground text-background" : "border-border text-muted hover:text-foreground",
              )}
            >
              {VIEW_LABEL[v]}
              {counts && counts[v] > 0 && v !== "all" && v !== "resolved" ? (
                <span className={cn("tabular text-[11px]", filters.view === v ? "text-background/70" : v === "overdue" ? "text-danger" : "text-foreground/60")}>{counts[v]}</span>
              ) : null}
            </button>
          ))}
        </div>
      </header>
      <div className="scroll-thin flex-1 overflow-y-auto">
        {query.isPending ? (
          Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="flex gap-3 px-4 py-3">
              <Skeleton className="size-11 rounded-full" />
              <div className="flex-1 space-y-2">
                <Skeleton className="h-4 w-2/3" />
                <Skeleton className="h-3 w-full" />
              </div>
            </div>
          ))
        ) : items.length === 0 ? (
          <EmptyState
            compact
            pose="orden"
            title={filters.view === "unanswered" || filters.view === "mine" ? "¡Bandeja en cero! 🎉" : "Nada por aquí"}
            description={filters.view === "unanswered" ? "Respondiste a todos. El agente de IA sigue atendiendo los chats nuevos." : "Prueba otra vista o quita los filtros."}
          />
        ) : (
          <>
            {items.map((c) => (
              <ConversationItem key={c.id} c={c} active={c.id === activeId} assigneeName={c.assigneeId ? members.get(c.assigneeId)?.name : undefined} />
            ))}
            {query.hasNextPage ? (
              <div className="p-3 text-center">
                <Button variant="ghost" size="sm" onClick={() => query.fetchNextPage()} loading={query.isFetchingNextPage}>
                  Cargar más
                </Button>
              </div>
            ) : null}
          </>
        )}
      </div>
      {canSimulate ? <SimulatorDialog open={simOpen} onOpenChange={setSimOpen} /> : null}
    </section>
  );
}
