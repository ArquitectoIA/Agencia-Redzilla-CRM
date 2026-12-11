"use client";

import { useEffect, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { ChevronRight, LayoutGrid, List, Plus, Rows3, Volume2, VolumeX, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge, Segmented, Skeleton } from "@/components/ui/primitives";
import { PageHeader } from "@/components/layout/page-header";
import { useActiveAccount } from "@/features/auth/store/session.store";
import { ContactProfilePage } from "@/features/contacts/components/contact-profile-page";
import { ChatPanel } from "@/features/inbox/components/chat-panel";
import { useMemberMap } from "@/features/team";
import { formatMoney, timeAgo } from "@/lib/format";
import { cn } from "@/lib/utils";
import { pipelineService } from "../api/pipeline.service";
import { useAjusteLocal } from "../hooks/use-ajuste-local";
import { useBoard, usePipelines } from "../hooks/use-pipeline";
import { consultaDeFiltros, filtrosAUrl, filtrosDeUrl, type FiltrosEmbudo } from "../lib/filtros";
import type { BoardCard } from "../types";
import { BarraDeFiltros } from "./barra-de-filtros";
import { KanbanBoard } from "./kanban-board";
import { AgregarContactosDialog } from "./agregar-contactos-dialog";
import { NewOpportunityDialog } from "./new-opportunity-dialog";
import { SelectorDeEmbudos } from "./selector-de-embudos";

type Tab = "all" | "open" | "won" | "lost";

/** Lo que se escribe en el buscador tarda un momento en ir al servidor (no se pregunta a cada letra). */
function useRetardado<T>(valor: T, ms = 300): T {
  const [v, setV] = useState(valor);
  useEffect(() => {
    const t = setTimeout(() => setV(valor), ms);
    return () => clearTimeout(t);
  }, [valor, ms]);
  return v;
}

export function PipelinePage() {
  const account = useActiveAccount();
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const [view, setView] = useState<"board" | "list">("board");
  const [tab, setTab] = useState<Tab>("open");
  // «Añadir» de una columna: los contactos que se elijan quedan en esa etapa.
  const [agregando, setAgregando] = useState<{ id: string; name: string } | null>(null);
  const [creating, setCreating] = useState(() => params.get("nueva") === "1");
  const [filtros, setFiltros] = useState<FiltrosEmbudo>(() => filtrosDeUrl(params));
  const [embudoElegido, setEmbudoElegido] = useState<string>(() => params.get("embudo") ?? "");
  const [chat, setChat] = useState<{ id: string; personId: string } | null>(null);
  // Hoja de vida del contacto, en un panel a la derecha. El chat se abre desde ella y la deja a su lado.
  const [ficha, setFicha] = useState<string | null>(null);
  const { data: pipelines } = usePipelines();
  const [crearPedido, setCrearPedido] = useState(0);
  // Vista compacta: se recuerda en este navegador.
  const [compactaTxt, guardarCompacta] = useAjusteLocal("redzy.embudo.compacta", "1");
  const compacta = compactaTxt === "1";
  // Sonidos del embudo (activos por defecto).
  const [sonidoTxt, guardarSonido] = useAjusteLocal("redzy.embudo.sonido", "1");
  const conSonido = sonidoTxt === "1";
  // Filtro «Línea»: si ese número no tiene embudo, no se muestra ningún tablero.
  const [linea, setLinea] = useState("");
  const members = useMemberMap();

  const embudoActivo = pipelines?.find((p) => p.id === embudoElegido) ?? pipelines?.find((p) => p.isDefault) ?? pipelines?.[0];
  const buscado = useRetardado(filtros.search);
  const query = useMemo(() => consultaDeFiltros({ ...filtros, search: buscado }, embudoActivo?.id), [filtros, buscado, embudoActivo?.id]);
  const { data: board, isPending } = useBoard(query);
  const list = useQuery({ queryKey: ["pipeline", account?.id, "list", embudoActivo?.id, tab, filtros.ownerId], queryFn: () => pipelineService.list({ pipelineId: embudoActivo?.id, status: tab, ownerId: filtros.ownerId || undefined }), enabled: view === "list" && !!embudoActivo });
  const total = board?.columns.reduce((s, c) => s + c.count, 0) ?? 0;
  const openTotal = board?.columns.filter((c) => c.stage.kind === "OPEN").reduce((s, c) => s + c.total, 0) ?? 0;
  const lineaSinEmbudo = !!pipelines && !!linea && !pipelines.some((p) => (linea === "sin" ? !p.channelId : p.channelId === linea));
  // Atajos de teclado (solo sin escribir en un campo ni tener un cuadro abierto): «/» busca, «N» añade a la primera columna abierta, «C» alterna la vista compacta.
  const primeraAbierta = board?.columns.find((c) => c.stage.kind === "OPEN")?.stage;
  const puedeAnadir = account?.role !== "VIEWER";
  useEffect(() => {
    const alPulsar = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t?.closest("input,textarea,select,[contenteditable=true],[role=dialog],[role=menu]")) return;
      if (document.querySelector("[role=dialog]")) return;
      if (e.key === "/") {
        e.preventDefault();
        document.getElementById("buscar-embudo")?.focus();
      } else if ((e.key === "n" || e.key === "N") && view === "board" && primeraAbierta && puedeAnadir) {
        e.preventDefault();
        setAgregando({ id: primeraAbierta.id, name: primeraAbierta.name });
      } else if ((e.key === "c" || e.key === "C") && view === "board") {
        guardarCompacta(compacta ? "0" : "1");
      }
    };
    window.addEventListener("keydown", alPulsar);
    return () => window.removeEventListener("keydown", alPulsar);
  }, [view, primeraAbierta, puedeAnadir, compacta, guardarCompacta]);
  const expected = board?.columns.reduce((s, c) => s + (c.stage.kind === "OPEN" ? c.expected : 0), 0) ?? 0;

  // Los filtros y el embudo elegido viven en la dirección: así, al volver desde un contacto, todo sigue como estaba.
  const consultaDeUrl = useMemo(() => {
    const p = filtrosAUrl({ ...filtros, search: buscado }, new URLSearchParams());
    if (embudoActivo && !embudoActivo.isDefault) p.set("embudo", embudoActivo.id);
    return p.toString();
  }, [filtros, buscado, embudoActivo]);
  const miDireccion = consultaDeUrl ? `${pathname}?${consultaDeUrl}` : pathname;
  useEffect(() => {
    if (!embudoActivo) return;
    router.replace(miDireccion, { scroll: false });
  }, [miDireccion, router, embudoActivo]);

  // Si cambias de embudo o de filtros, el chat abierto puede ya no estar en el tablero; se cierra para no confundir.
  const chatVisible = chat && board?.columns.some((c) => c.cards.some((k) => k.personId === chat.personId)) ? chat : null;
  const fichaVisible = ficha && board?.columns.some((c) => c.cards.some((k) => k.personId === ficha)) ? ficha : null;
  const abrirFicha = (card: BoardCard) => {
    setFicha(card.personId);
    // Otro contacto: el chat que había abierto ya no es el suyo.
    if (chat && chat.personId !== card.personId) setChat(null);
  };
  const conFicha = !!fichaVisible && view === "board";
  const conChat = !!chatVisible && view === "board";
  const hrefContacto = (personId: string) => `/contactos/${personId}?volver=${encodeURIComponent(miDireccion)}`;
  // «Info del contacto»: la página del contacto, con la vuelta marcada para regresar a este embudo.
  const verInfo = (card: BoardCard) => router.push(hrefContacto(card.personId));

  return (
    <div className={cn("flex h-full flex-col", conChat && conFicha && "lg:pr-[min(700px,50vw)]", conChat && !conFicha && "lg:pr-[min(760px,56vw)]", !conChat && conFicha && "lg:pr-[min(600px,42vw)]")}>
      <div className="px-4 pt-6 pb-4 md:px-8 md:pt-8">
        <PageHeader
          title="Embudo de ventas"
          description={board && !lineaSinEmbudo ? `${total} ${total === 1 ? "contacto" : "contactos"}${board.pipeline.kind === "FREE" ? "" : ` · ${formatMoney(openTotal, account?.currency)} abiertos · ${formatMoney(expected, account?.currency)} esperado`}` : undefined}
          actions={
            <>
              {view === "board" ? (
                <button
                  type="button"
                  onClick={() => guardarCompacta(compacta ? "0" : "1")}
                  title={compacta ? "Volver a las tarjetas completas (C)" : "Tarjetas compactas: caben más en la pantalla (C)"}
                  className={cn("inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border px-3 text-[13px] font-semibold transition", compacta ? "border-brand bg-brand-soft text-brand" : "border-border-input bg-surface hover:bg-surface-2")}
                >
                  <Rows3 className="size-4" /> <span className="hidden sm:inline">{compacta ? "Desactivar vista compacta" : "Activar vista compacta"}</span><span className="sr-only sm:hidden">{compacta ? "Desactivar vista compacta" : "Activar vista compacta"}</span>
                </button>
              ) : null}
              {view === "board" ? (
                <button
                  type="button"
                  aria-pressed={conSonido}
                  aria-label="Sonidos del embudo"
                  onClick={() => guardarSonido(conSonido ? "0" : "1")}
                  title={conSonido ? "Sonidos activados al mover tarjetas y columnas, y al ganar una venta" : "Activar los sonidos al mover tarjetas y columnas"}
                  className={cn("grid size-9 cursor-pointer place-items-center rounded-lg border transition", conSonido ? "border-brand bg-brand-soft text-brand" : "border-border-input bg-surface text-muted hover:bg-surface-2")}
                >
                  {conSonido ? <Volume2 className="size-4" /> : <VolumeX className="size-4" />}
                </button>
              ) : null}
              <Segmented
                value={view}
                onChange={setView}
                options={[
                  { value: "board", label: <LayoutGrid className="size-4" /> },
                  { value: "list", label: <List className="size-4" /> },
                ]}
              />
            </>
          }
        />
        <div className="mt-4 space-y-3">
          {pipelines ? <SelectorDeEmbudos pipelines={pipelines} activoId={embudoActivo?.id ?? ""} onElegir={setEmbudoElegido} crearPedido={crearPedido} linea={linea} onLinea={setLinea} /> : null}
          <BarraDeFiltros filtros={filtros} onCambiar={setFiltros} />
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
      <div className="flex min-h-0 flex-1">
        <div className="min-h-0 min-w-0 flex-1">
          {pipelines && !pipelines.length ? (
            <div className="mx-4 grid place-items-center rounded-2xl border border-dashed border-border px-6 py-16 text-center md:mx-8">
              <div className="max-w-sm space-y-3">
                <p className="font-display text-lg font-bold">No tienes embudos</p>
                <p className="text-sm text-muted">Crea el primero para volver a organizar tus oportunidades por etapas.</p>
                {account?.role === "OWNER" || account?.role === "ADMIN" ? (
                  <Button variant="primary" onClick={() => setCrearPedido((n) => n + 1)}>
                    <Plus /> Crear embudo
                  </Button>
                ) : (
                  <p className="text-sm text-muted">Pídele a un administrador que cree uno.</p>
                )}
              </div>
            </div>
          ) : lineaSinEmbudo ? (
            <div className="mx-4 grid place-items-center rounded-2xl border border-dashed border-border px-6 py-16 text-center md:mx-8">
              <div className="max-w-sm space-y-3">
                <p className="font-display text-lg font-bold">Este número todavía no tiene embudo</p>
                <p className="text-sm text-muted">Cada número tiene su propio embudo. Crea el de este número para empezar a organizar sus contactos.</p>
                {account?.role === "OWNER" || account?.role === "ADMIN" ? (
                  <Button variant="primary" onClick={() => setCrearPedido((n) => n + 1)}>
                    <Plus /> Crear embudo para este número
                  </Button>
                ) : null}
              </div>
            </div>
          ) : view === "board" ? (
            isPending || !board ? (
              <div className="flex gap-4 px-8">
                {Array.from({ length: 5 }).map((_, i) => (
                  <Skeleton key={i} className="h-96 w-[304px] rounded-2xl" />
                ))}
              </div>
            ) : (
              <KanbanBoard board={board} query={query} onVerChat={abrirFicha} onInfo={verInfo} puedeEditarColumnas={account?.role === "OWNER" || account?.role === "ADMIN"} onAnadir={account?.role !== "VIEWER" ? (s) => setAgregando({ id: s.id, name: s.name }) : undefined} chatAbiertoId={fichaVisible} compacta={compacta} />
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
        {/* La hoja de vida del contacto, a la derecha. Si se abre el chat, ella se corre a la izquierda del chat y no se cierra. */}
        {fichaVisible && view === "board" ? (
          <aside
            aria-label="Hoja de vida del contacto"
            data-panel-ficha
            className={cn("fixed inset-y-0 right-0 z-30 w-full overflow-y-auto border-l border-border bg-background shadow-pop [scrollbar-gutter:stable]", conChat ? "lg:right-[min(700px,50vw)] lg:w-[min(480px,34vw)]" : "lg:w-[min(600px,42vw)]")}
          >
            <button
              type="button"
              onClick={() => setFicha(null)}
              aria-label="Cerrar la hoja de vida"
              title="Cerrar la hoja de vida"
              className="absolute top-4 right-4 z-10 grid size-9 cursor-pointer place-items-center rounded-full bg-surface text-muted shadow-card transition hover:bg-surface-2 hover:text-foreground"
            >
              <X className="size-4" />
            </button>
            <ContactProfilePage
              key={fichaVisible}
              personId={fichaVisible}
              variant="panel"
              canalId={embudoActivo?.channelId ?? undefined}
              hrefPaginaCompleta={hrefContacto(fichaVisible)}
              onChat={(id) => setChat({ id, personId: fichaVisible })}
            />
          </aside>
        ) : null}
        {/* El chat ocupa toda la derecha, de arriba a abajo, con la misma medida sin importar lo largo que sea. */}
        {chatVisible && view === "board" ? (
          <aside aria-label="Chat del contacto" data-panel-chat className={cn("fixed inset-y-0 right-0 z-40 w-full", conFicha ? "lg:w-[min(700px,50vw)]" : "lg:w-[min(760px,56vw)]")}>
            <button
              type="button"
              onClick={() => setChat(null)}
              aria-label="Ocultar el chat"
              title="Ocultar el chat"
              className="absolute top-1/2 -left-8 z-10 hidden h-28 w-8 -translate-y-1/2 cursor-pointer place-items-center rounded-l-xl border-2 border-r-0 border-brand bg-brand text-brand-foreground shadow-pop ring-4 ring-brand/20 transition hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand lg:grid"
            >
              <ChevronRight className="size-6" strokeWidth={3} />
            </button>
            <div className="flex h-full min-h-0 flex-col overflow-hidden border-l border-border bg-surface shadow-pop [&>*]:h-full [&>*]:min-h-0">
              <ChatPanel key={chatVisible.id} conversationId={chatVisible.id} enPanel onCerrar={() => setChat(null)} hrefContacto={hrefContacto(chatVisible.personId)} />
            </div>
          </aside>
        ) : null}
      </div>
      {embudoActivo ? <AgregarContactosDialog open={!!agregando} onOpenChange={(v) => !v && setAgregando(null)} pipelineId={embudoActivo.id} pipelineName={embudoActivo.name} conLinea={!!embudoActivo.channelId} stageId={agregando?.id} stageName={agregando?.name} /> : null}
      <NewOpportunityDialog open={creating} onOpenChange={setCreating} pipelineId={embudoActivo?.id} />
    </div>
  );
}
