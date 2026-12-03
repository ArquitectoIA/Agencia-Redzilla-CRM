"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { AlertCircle, Archive, ArchiveRestore, Bot, Check, CheckCheck, Clock, MailCheck, MailOpen, MoreHorizontal, Pin, PinOff, UserCheck } from "lucide-react";
import { autorDelUltimo, ETIQUETA_DE_PALOMITAS, palomitasDelUltimo, textoDeVistaPrevia } from "../lib/resumen";
import { Avatar } from "@/components/ui/primitives";
import { DropdownContent, DropdownItem, DropdownMenu, DropdownTrigger } from "@/components/ui/overlays";
import { chatTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useEstadoPersonal } from "../hooks/use-inbox";
import { ChannelIcon } from "./channel-icon";
import { TextoResaltado } from "./texto-resaltado";
import type { ConversationListItem } from "../types";

/** Cuánto hay que mantener el dedo para abrir el menú de la fila en el celular. */
const PULSACION_LARGA_MS = 500;

export function ConversationItem({ c, active, assigneeName, consulta, busqueda, archivada = false }: { c: ConversationListItem; active: boolean; assigneeName?: string; consulta?: string; busqueda?: string; archivada?: boolean }) {
  const overdue = c.slaDueAt && new Date(c.slaDueAt) < new Date() && c.status === "OPEN";
  const conNumero = c.unreadCount > 0;
  const sinLeer = conNumero || !!c.markedUnread;
  const palomitas = palomitasDelUltimo(c.lastMessage);
  const autor = autorDelUltimo(c.lastMessage);
  const personal = useEstadoPersonal(c.id);

  // Menú de la fila: botón ⋯ (al pasar el ratón o con el teclado), clic derecho y pulsación larga en pantallas táctiles.
  const [menuAbierto, setMenuAbierto] = useState(false);
  const temporizador = useRef<ReturnType<typeof setTimeout> | null>(null);
  const abrioConPulsacion = useRef(false);
  const cancelarPulsacion = () => {
    if (temporizador.current) clearTimeout(temporizador.current);
    temporizador.current = null;
  };

  return (
    <div className="group relative">
      <Link
        // El enlace conserva la vista y los filtros de la lista: abrir un chat no los cambia.
        href={consulta ? `/bandeja/${c.id}?${consulta}` : `/bandeja/${c.id}`}
        aria-current={active ? "true" : undefined}
        onContextMenu={(e) => {
          e.preventDefault();
          setMenuAbierto(true);
        }}
        onTouchStart={() => {
          abrioConPulsacion.current = false;
          temporizador.current = setTimeout(() => {
            abrioConPulsacion.current = true;
            setMenuAbierto(true);
          }, PULSACION_LARGA_MS);
        }}
        onTouchMove={cancelarPulsacion}
        onTouchEnd={cancelarPulsacion}
        onTouchCancel={cancelarPulsacion}
        onClick={(e) => {
          // Si el menú se abrió con la pulsación larga, soltar el dedo no debe abrir el chat.
          if (abrioConPulsacion.current) {
            e.preventDefault();
            abrioConPulsacion.current = false;
          }
        }}
        className={cn(
          "relative flex gap-3 border-b border-border/60 px-4 py-3 transition select-none hover:bg-surface-2/70 md:select-auto [-webkit-touch-callout:none]",
          sinLeer && !active && "bg-brand-soft hover:bg-brand-soft",
          active && "bg-success/10 hover:bg-success/10",
        )}
      >
        {active || sinLeer ? <span className={cn("absolute inset-y-0 left-0 w-[3px]", active ? "bg-success" : "bg-brand")} /> : null}
        <Avatar name={c.person.name} src={c.person.avatarUrl} size={44} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            {sinLeer ? <span aria-hidden className="size-2 shrink-0 rounded-full bg-brand" /> : null}
            <ChannelIcon type={c.channel.type} className="size-[18px] shrink-0" />
            <span className={cn("truncate text-[15px] text-foreground", sinLeer ? "font-bold" : "font-semibold")}>
              <TextoResaltado texto={c.person.name ?? "Sin nombre"} termino={busqueda} />
            </span>
            {c.pinned ? (
              <span role="img" aria-label="Fijada" className="shrink-0 self-center text-muted">
                <Pin className="size-3 rotate-45" />
              </span>
            ) : null}
            <span className={cn("ml-auto shrink-0 text-[11px] tabular", sinLeer ? "font-semibold text-brand" : "text-muted")}>{chatTime(c.lastMessageAt)}</span>
          </div>
          <div className="mt-0.5 flex items-center gap-2">
            {palomitas ? (
              <span role="img" aria-label={ETIQUETA_DE_PALOMITAS[palomitas]} className={cn("shrink-0", palomitas === "leido" ? "text-info" : palomitas === "fallido" ? "text-danger" : "text-muted")}>
                {palomitas === "fallido" ? <AlertCircle className="size-3.5" /> : palomitas === "pendiente" ? <Clock className="size-3.5" /> : palomitas === "enviado" ? <Check className="size-3.5" /> : <CheckCheck className="size-3.5" />}
              </span>
            ) : null}
            <p className={cn("line-clamp-1 flex-1 text-[13px]", sinLeer ? "font-medium text-foreground" : "text-muted")}>
              {c.matchSnippet ? (
                // Al buscar: el trozo del mensaje donde apareció lo buscado (no el último).
                <TextoResaltado texto={c.matchSnippet} termino={busqueda} />
              ) : (
                <>
                  {autor ? <span className="font-medium">{autor}: </span> : null}
                  <TextoResaltado texto={textoDeVistaPrevia(c.lastMessagePreview) || "—"} termino={busqueda} />
                </>
              )}
            </p>
            {conNumero ? (
              <span aria-label={`${c.unreadCount} sin leer`} className="grid h-5 min-w-5 place-items-center rounded-full bg-brand px-1.5 text-[11px] font-bold text-white tabular">
                {c.unreadCount}
              </span>
            ) : c.markedUnread ? (
              <span role="img" aria-label="Marcada como no leída" className="size-2.5 shrink-0 rounded-full bg-brand" />
            ) : null}
          </div>
          <div className="mt-1.5 flex items-center gap-1.5 text-[11px] text-muted">
            {overdue ? (
              <span className="inline-flex items-center gap-1 rounded bg-danger/10 px-1.5 py-0.5 font-medium text-danger">
                <Clock className="size-3" /> Vencida
              </span>
            ) : null}
            {c.status === "BOT" ? (
              <span className="inline-flex items-center gap-1 rounded bg-info/10 px-1.5 py-0.5 font-medium text-info">
                <Bot className="size-3" /> IA atendiendo
              </span>
            ) : null}
            {c.person.tags.slice(0, 2).map((t) => (
              <span key={t.tag.id} className="truncate rounded px-1.5 py-0.5" style={{ background: `${t.tag.color}18`, color: t.tag.color }}>
                {t.tag.name}
              </span>
            ))}
            {assigneeName ? (
              <span className="ml-auto inline-flex shrink-0 items-center gap-1">
                <UserCheck className="size-3" /> {assigneeName.split(" ")[0]}
              </span>
            ) : null}
          </div>
        </div>
      </Link>

      <DropdownMenu open={menuAbierto} onOpenChange={setMenuAbierto}>
        <DropdownTrigger asChild>
          <button
            type="button"
            aria-label={`Más opciones de ${c.person.name ?? "la conversación"}`}
            // En pantallas táctiles no estorba: allí se usa la pulsación larga.
            className={cn(
              "absolute top-1.5 right-2 grid size-7 place-items-center rounded-md bg-surface text-muted opacity-0 shadow-card transition hover:text-foreground focus-visible:opacity-100 group-hover:opacity-100 [@media(hover:none)]:pointer-events-none",
              menuAbierto && "opacity-100",
            )}
          >
            <MoreHorizontal className="size-4" />
          </button>
        </DropdownTrigger>
        <DropdownContent align="end">
          {archivada ? null : (
            <DropdownItem onSelect={() => personal.fijar.mutate(!c.pinned)}>
              {c.pinned ? <PinOff /> : <Pin />}
              {c.pinned ? "Quitar de fijadas" : "Fijar conversación"}
            </DropdownItem>
          )}
          <DropdownItem onSelect={() => personal.archivar.mutate(!archivada)}>
            {archivada ? <ArchiveRestore /> : <Archive />}
            {archivada ? "Desarchivar chat" : "Archivar chat"}
          </DropdownItem>
          {sinLeer ? (
            <DropdownItem onSelect={() => personal.marcarLeida.mutate()}>
              <MailOpen /> Marcar como leída
            </DropdownItem>
          ) : (
            <DropdownItem onSelect={() => personal.marcarNoLeida.mutate()}>
              <MailCheck /> Marcar como no leída
            </DropdownItem>
          )}
        </DropdownContent>
      </DropdownMenu>
    </div>
  );
}
