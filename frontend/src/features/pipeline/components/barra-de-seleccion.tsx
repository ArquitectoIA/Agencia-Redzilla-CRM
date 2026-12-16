"use client";

import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Archive, ArchiveRestore, ArrowRightLeft, Bot, BotOff, Tag, UserMinus, UserRound, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DropdownContent, DropdownItem, DropdownLabel, DropdownMenu, DropdownSeparator, DropdownTrigger } from "@/components/ui/overlays";
import { useActiveAccount } from "@/features/auth/store/session.store";
import { contactsService } from "@/features/contacts/api/contacts.service";
import { useTags } from "@/features/contacts/hooks/use-contacts";
import { inboxService } from "@/features/inbox/api/inbox.service";
import { useMembers } from "@/features/team";
import { formatMoney } from "@/lib/format";
import { pipelineService } from "../api/pipeline.service";
import { usePipelineMutations } from "../hooks/use-pipeline";
import type { BoardCard, Stage } from "../types";

/** Cada acción se hace contacto por contacto; si alguno falla, se avisa cuántos quedaron sin cambiar. */
async function enLote<T>(items: T[], accion: (item: T) => Promise<unknown>) {
  const r = await Promise.allSettled(items.map(accion));
  return { ok: r.filter((x) => x.status === "fulfilled").length, fallos: r.filter((x) => x.status === "rejected").length };
}

/**
 * La barra que aparece al marcar contactos en el tablero: cuántos van y cuánto suman, y las acciones para todos a la vez
 * (cambiar de columna, asignar asesor, activar o pausar la IA, etiquetar, archivar y quitar del embudo).
 */
export function BarraDeSeleccion({ elegidas, etapasAbiertas, onLimpiar }: { elegidas: BoardCard[]; etapasAbiertas: Stage[]; onLimpiar: () => void }) {
  const account = useActiveAccount();
  const qc = useQueryClient();
  const { moveMany } = usePipelineMutations();
  const { data: equipo } = useMembers();
  const { data: catalogo } = useTags();
  const [etiquetando, setEtiquetando] = useState(false);
  const [quitando, setQuitando] = useState(false);
  const [ocupada, setOcupada] = useState(false);
  const conChat = elegidas.filter((c) => c.conversation);
  const total = elegidas.reduce((s, c) => s + c.value, 0);
  const n = elegidas.length;

  async function ejecutar(etiqueta: string, lista: BoardCard[], accion: (c: BoardCard) => Promise<unknown>) {
    if (!lista.length) return toast.error("Ninguno de los contactos marcados tiene un chat para esto");
    setOcupada(true);
    const r = await enLote(lista, accion);
    await qc.invalidateQueries({ queryKey: ["pipeline", account?.id] });
    await qc.invalidateQueries({ queryKey: ["inbox", account?.id] });
    setOcupada(false);
    if (r.fallos) toast.error(`${etiqueta}: ${r.ok} listos y ${r.fallos} no se pudieron cambiar`);
    else toast.success(`${etiqueta}: ${r.ok} ${r.ok === 1 ? "contacto" : "contactos"}`);
    return r;
  }

  return (
    <div role="toolbar" aria-label="Acciones para los contactos marcados" className="fixed inset-x-0 bottom-5 z-40 mx-auto flex w-fit max-w-[calc(100vw-1.5rem)] flex-wrap items-center justify-center gap-1.5 rounded-2xl border-2 border-foreground/20 bg-surface px-3 py-2 shadow-pop">
      <p className="px-1 text-[13.5px] font-bold" role="status">
        {n} {n === 1 ? "marcado" : "marcados"} <span className="font-medium text-muted">· {formatMoney(total, account?.currency)}</span>
      </p>
      <span className="mx-1 hidden h-6 w-px bg-border sm:block" />

      <DropdownMenu>
        <DropdownTrigger asChild>
          <Button size="sm" variant="secondary" disabled={ocupada || !etapasAbiertas.length}>
            <ArrowRightLeft /> Cambiar columna
          </Button>
        </DropdownTrigger>
        <DropdownContent align="center" side="top">
          <DropdownLabel>Pasar a la columna</DropdownLabel>
          {etapasAbiertas.map((s) => (
            <DropdownItem key={s.id} onSelect={() => moveMany.mutate({ ids: elegidas.map((c) => c.id), toStageId: s.id }, { onSuccess: onLimpiar })}>
              {s.name}
            </DropdownItem>
          ))}
        </DropdownContent>
      </DropdownMenu>

      <DropdownMenu>
        <DropdownTrigger asChild>
          <Button size="sm" variant="secondary" disabled={ocupada}>
            <UserRound /> Asignar
          </Button>
        </DropdownTrigger>
        <DropdownContent align="center" side="top">
          <DropdownLabel>Asignar a</DropdownLabel>
          {(equipo?.members ?? []).map((m) => (
            <DropdownItem key={m.userId} onSelect={() => ejecutar("Asignados", conChat, (c) => inboxService.assign(c.conversation!.id, m.userId))}>
              {m.name}
            </DropdownItem>
          ))}
          <DropdownSeparator />
          <DropdownItem onSelect={() => ejecutar("Sin asesor", conChat, (c) => inboxService.assign(c.conversation!.id, null))}>Sin asignar</DropdownItem>
        </DropdownContent>
      </DropdownMenu>

      <DropdownMenu>
        <DropdownTrigger asChild>
          <Button size="sm" variant="secondary" disabled={ocupada}>
            <Bot /> Redzy
          </Button>
        </DropdownTrigger>
        <DropdownContent align="center" side="top">
          <DropdownItem onSelect={() => ejecutar("Redzy activado", conChat, (c) => inboxService.setAi(c.conversation!.id, true))}>
            <Bot /> Activar a Redzy
          </DropdownItem>
          <DropdownItem onSelect={() => ejecutar("Redzy en pausa", conChat, (c) => inboxService.setAi(c.conversation!.id, false))}>
            <BotOff /> Pausar a Redzy
          </DropdownItem>
        </DropdownContent>
      </DropdownMenu>

      <Button size="sm" variant="secondary" disabled={ocupada} onClick={() => setEtiquetando(true)}>
        <Tag /> Etiquetar
      </Button>

      <DropdownMenu>
        <DropdownTrigger asChild>
          <Button size="sm" variant="secondary" disabled={ocupada}>
            <Archive /> Archivar
          </Button>
        </DropdownTrigger>
        <DropdownContent align="center" side="top">
          <DropdownItem onSelect={() => ejecutar("Archivados", conChat, (c) => inboxService.setArchived(c.conversation!.id, true))}>
            <Archive /> Archivar
          </DropdownItem>
          <DropdownItem onSelect={() => ejecutar("Desarchivados", conChat, (c) => inboxService.setArchived(c.conversation!.id, false))}>
            <ArchiveRestore /> Desarchivar
          </DropdownItem>
        </DropdownContent>
      </DropdownMenu>

      <Button size="sm" variant="secondary" disabled={ocupada} onClick={() => setQuitando(true)} className="text-danger">
        <UserMinus /> Quitar del embudo
      </Button>
      <button type="button" onClick={onLimpiar} aria-label="Quitar la selección" title="Quitar la selección" className="grid size-8 cursor-pointer place-items-center rounded-full text-muted hover:bg-foreground/10 hover:text-foreground">
        <X className="size-4" />
      </button>

      <Dialog open={etiquetando} onOpenChange={setEtiquetando} title={`Etiquetar ${n} ${n === 1 ? "contacto" : "contactos"}`} description="Elige la etiqueta que se les pone a todos." className="max-w-sm">
        <ul className="flex flex-wrap gap-2">
          {(catalogo ?? []).map((t) => (
            <li key={t.id}>
              <button
                type="button"
                disabled={ocupada}
                onClick={async () => {
                  await ejecutar("Etiquetados", elegidas, (c) => contactsService.tag(c.personId, t.id));
                  setEtiquetando(false);
                }}
                className="cursor-pointer rounded-lg px-2.5 py-1.5 text-[13px] font-semibold transition hover:brightness-95"
                style={{ background: `${t.color}1f`, color: t.color }}
              >
                {t.name}
              </button>
            </li>
          ))}
        </ul>
        {catalogo?.length === 0 ? <p className="text-sm text-muted">Todavía no hay etiquetas creadas.</p> : null}
      </Dialog>

      <Dialog
        open={quitando}
        onOpenChange={setQuitando}
        title={`¿Quitar ${n} ${n === 1 ? "contacto" : "contactos"} del embudo?`}
        description="Los contactos y sus chats no se borran: solo dejan de estar en este embudo."
        footer={
          <>
            <Button variant="ghost" onClick={() => setQuitando(false)}>
              Cancelar
            </Button>
            <Button
              variant="danger"
              loading={ocupada}
              onClick={async () => {
                await ejecutar("Quitados del embudo", elegidas, (c) => pipelineService.removeOpportunity(c.id));
                setQuitando(false);
                onLimpiar();
              }}
            >
              Quitar del embudo
            </Button>
          </>
        }
      />
    </div>
  );
}
