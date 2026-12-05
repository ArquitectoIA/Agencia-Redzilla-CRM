"use client";

import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Check, CheckCircle2, Loader2, Search, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/overlays";
import { Avatar, Input } from "@/components/ui/primitives";
import { formatPhone } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useConversations, useReenviar } from "../hooks/use-inbox";
import { MAX_CHATS_REENVIO, resumenDeReenvio, type ResultadoDeReenvio } from "../lib/reenviar";
import type { ConversationListItem } from "../types";

/**
 * Elegir a qué chats se reenvían los mensajes marcados: lista con buscador y casillas (hasta 5, sin el chat de origen). Al confirmar sale un
 * resumen por chat: qué se envió y qué no, con el motivo. Cada vez que se abre empieza limpio.
 */
export function ReenviarDialogo({ conversationId, messageIds, open, onOpenChange, onTerminado }: { conversationId: string; messageIds: string[]; open: boolean; onOpenChange: (v: boolean) => void; onTerminado: () => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="Reenviar a…" description={`${messageIds.length === 1 ? "1 mensaje" : `${messageIds.length} mensajes`} · elige hasta ${MAX_CHATS_REENVIO} chats`} className="max-w-md">
      <Contenido conversationId={conversationId} messageIds={messageIds} onCerrar={() => onOpenChange(false)} onTerminado={onTerminado} />
    </Dialog>
  );
}

function Contenido({ conversationId, messageIds, onCerrar, onTerminado }: { conversationId: string; messageIds: string[]; onCerrar: () => void; onTerminado: () => void }) {
  const [texto, setTexto] = useState("");
  const [busqueda, setBusqueda] = useState("");
  // Cada chat elegido lleva su nombre: el resumen final lo usa aunque la búsqueda ya no lo muestre.
  const [elegidos, setElegidos] = useState<{ id: string; nombre: string }[]>([]);
  const [resultado, setResultado] = useState<ResultadoDeReenvio[] | null>(null);
  // El identificador del reenvío se crea una vez: si se repite la petición (doble clic, corte), el servidor no duplica los mensajes.
  const [clientId] = useState(() => crypto.randomUUID());
  const reenviar = useReenviar(conversationId);

  useEffect(() => {
    const t = setTimeout(() => setBusqueda(texto.trim()), 250);
    return () => clearTimeout(t);
  }, [texto]);

  const lista = useConversations({ view: "all", ...(busqueda ? { search: busqueda } : {}) });
  const chats = useMemo(() => (lista.data?.pages.flatMap((p) => p.items) ?? []).filter((c) => c.id !== conversationId), [lista.data, conversationId]);
  const alternar = (id: string, nombre: string) => setElegidos((actual) => (actual.some((x) => x.id === id) ? actual.filter((x) => x.id !== id) : actual.length >= MAX_CHATS_REENVIO ? actual : [...actual, { id, nombre }]));
  const alTope = elegidos.length >= MAX_CHATS_REENVIO;

  function enviar() {
    reenviar.mutate(
      { messageIds, destinationIds: elegidos.map((x) => x.id), clientId },
      {
        onSuccess: ({ results }) => {
          setResultado(results);
          onTerminado();
        },
        onError: (e) => toast.error("No se pudo reenviar", { description: e.message }),
      },
    );
  }

  if (resultado) {
    const { lineas, todoBien } = resumenDeReenvio(resultado, (id) => elegidos.find((x) => x.id === id)?.nombre ?? "Chat");
    return (
      <div>
        <p role="status" className="mb-3 text-sm font-medium">
          {todoBien ? "Listo, se reenvió a todos." : "Algunos chats no recibieron todo:"}
        </p>
        <ul className="-mx-2 max-h-72 space-y-1 overflow-y-auto">
          {lineas.map((l) => (
            <li key={l.id} className="flex items-start gap-2.5 rounded-lg px-2 py-2 text-sm">
              {l.ok ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" aria-label="Enviado" /> : <TriangleAlert className="mt-0.5 size-4 shrink-0 text-danger" aria-label="No se envió" />}
              <span className="min-w-0">
                <span className="block truncate font-medium">{l.nombre}</span>
                <span className={cn("block break-words", l.ok ? "text-muted" : "text-danger")}>{l.texto}</span>
              </span>
            </li>
          ))}
        </ul>
        <div className="mt-4 flex justify-end">
          <Button variant="primary" onClick={onCerrar}>
            Listo
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className="relative">
        <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
        <Input value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Buscar por nombre o teléfono" aria-label="Buscar chat" className="pl-9" />
      </div>
      <ul aria-label="Chats de destino" className="-mx-2 mt-3 max-h-72 space-y-0.5 overflow-y-auto">
        {lista.isPending ? (
          <li className="flex items-center gap-2 px-2 py-3 text-sm text-muted">
            <Loader2 className="size-4 animate-spin" /> Cargando chats…
          </li>
        ) : chats.length === 0 ? (
          <li className="px-2 py-3 text-sm text-muted">{busqueda ? "No hay chats con ese nombre o teléfono." : "No hay otros chats."}</li>
        ) : (
          chats.map((c) => {
            const marcado = elegidos.some((x) => x.id === c.id);
            return <FilaDeChat key={c.id} chat={c} marcado={marcado} bloqueado={alTope && !marcado} onAlternar={(nombre) => alternar(c.id, nombre)} />;
          })
        )}
        {lista.hasNextPage ? (
          <li className="px-2 pt-1">
            <Button size="sm" variant="ghost" onClick={() => lista.fetchNextPage()} disabled={lista.isFetchingNextPage}>
              {lista.isFetchingNextPage ? <Loader2 className="animate-spin" /> : null} Mostrar más
            </Button>
          </li>
        ) : null}
      </ul>
      {alTope ? <p className="mt-2 text-xs text-muted">Llegaste al máximo de {MAX_CHATS_REENVIO} chats por reenvío.</p> : null}
      {reenviar.isPending ? (
        <p role="status" className="mt-2 text-xs text-muted">
          Enviando… un video de más de 16 MB se comprime antes de salir y puede tardar un par de minutos. No cierres esta ventana.
        </p>
      ) : null}
      <div className="mt-4 flex items-center justify-end gap-2 border-t border-border pt-4">
        <Button variant="ghost" onClick={onCerrar}>
          Cancelar
        </Button>
        <Button variant="primary" onClick={enviar} disabled={elegidos.length === 0 || reenviar.isPending}>
          {reenviar.isPending ? <Loader2 className="animate-spin" /> : null}
          {elegidos.length === 0 ? "Reenviar" : `Reenviar a ${elegidos.length} ${elegidos.length === 1 ? "chat" : "chats"}`}
        </Button>
      </div>
    </div>
  );
}

function FilaDeChat({ chat, marcado, bloqueado, onAlternar }: { chat: ConversationListItem; marcado: boolean; bloqueado: boolean; onAlternar: (nombre: string) => void }) {
  const telefono = chat.person.identifiers.find((i) => i.type === "PHONE")?.value;
  const nombre = chat.person.name || formatPhone(telefono) || "Sin nombre";
  return (
    <li>
      <button
        type="button"
        role="checkbox"
        aria-checked={marcado}
        aria-label={nombre}
        disabled={bloqueado}
        onClick={() => onAlternar(nombre)}
        className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left text-sm hover:bg-surface-2 disabled:cursor-not-allowed disabled:opacity-50"
      >
        <Avatar name={nombre} src={chat.person.avatarUrl} size={36} />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium">{nombre}</span>
          <span className="block truncate text-xs text-muted">
            {telefono && chat.person.name ? `${formatPhone(telefono)} · ` : ""}
            {chat.channel.name}
          </span>
        </span>
        <span className={cn("grid size-6 shrink-0 place-items-center rounded-md border-2 transition", marcado ? "border-brand bg-brand text-white" : "border-foreground/50 bg-surface-2")}>{marcado ? <Check className="size-4" strokeWidth={3} /> : null}</span>
      </button>
    </li>
  );
}
