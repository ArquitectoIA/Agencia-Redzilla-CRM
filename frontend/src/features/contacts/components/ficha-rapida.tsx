"use client";

import { useState, type ReactNode } from "react";
import { HoverCard } from "radix-ui";
import { CalendarClock, MessageCircle } from "lucide-react";
import { Skeleton } from "@/components/ui/primitives";
import { fullDate, timeAgo } from "@/lib/format";
import { useContactProfile } from "../hooks/use-contacts";
import { EstadoChip } from "./estado-origen";
import { OrigenIcono } from "./origen-icono";
import { SOURCE_LABEL, type ContactListItem } from "../types";

/** Ficha rápida: al pasar el cursor por el nombre muestra el último mensaje y lo pendiente, sin abrir el perfil. */
export function FichaRapida({ contacto, children }: { contacto: ContactListItem; children: ReactNode }) {
  const [abierta, setAbierta] = useState(false);
  return (
    <HoverCard.Root openDelay={450} closeDelay={120} open={abierta} onOpenChange={setAbierta}>
      {/* Al hacer clic (se abre la hoja de vida) la ficha rápida se cierra. */}
      <HoverCard.Trigger asChild onPointerDown={() => setAbierta(false)}>
        {children}
      </HoverCard.Trigger>
      <HoverCard.Portal>
        <HoverCard.Content side="right" align="start" sideOffset={10} collisionPadding={12} className="z-50 w-80 animate-fade-in rounded-2xl border border-border bg-surface p-4 shadow-pop">
          {abierta ? <Contenido contacto={contacto} /> : null}
        </HoverCard.Content>
      </HoverCard.Portal>
    </HoverCard.Root>
  );
}

function Contenido({ contacto }: { contacto: ContactListItem }) {
  const { data, isPending } = useContactProfile(contacto.id);
  const chat = data?.conversations?.[0];
  const pendientes = (data?.tasks ?? []).filter((t) => t.status === "OPEN").sort((a, b) => a.dueAt.localeCompare(b.dueAt));

  return (
    <div className="space-y-3 text-sm">
      <div className="flex items-center justify-between gap-2">
        <p className="truncate font-semibold">{contacto.name ?? "Sin nombre"}</p>
        <EstadoChip status={contacto.status} />
      </div>
      {contacto.source ? (
        <p className="flex items-center gap-2 text-[12.5px] text-muted">
          <OrigenIcono source={contacto.source} size={20} /> Llegó por {SOURCE_LABEL[contacto.source]}
        </p>
      ) : null}
      {isPending ? (
        <div className="space-y-2">
          <Skeleton className="h-10" />
          <Skeleton className="h-6" />
        </div>
      ) : (
        <ul className="space-y-2.5">
          <Fila icono={<MessageCircle className="size-4" />} titulo="Último mensaje">
            {chat?.lastMessagePreview ? (
              <>
                <span className="line-clamp-2">{chat.lastMessagePreview}</span>
                <span className="text-[11.5px] text-muted">{timeAgo(chat.lastMessageAt)}</span>
              </>
            ) : (
              <span className="text-muted">Aún no hay mensajes</span>
            )}
          </Fila>
          <Fila icono={<CalendarClock className="size-4" />} titulo="Pendiente">
            {pendientes.length ? (
              <>
                <span className="line-clamp-1">{pendientes[0].title}</span>
                <span className="text-[11.5px] text-muted">
                  Vence {fullDate(pendientes[0].dueAt)}
                  {pendientes.length > 1 ? ` · y ${pendientes.length - 1} más` : ""}
                </span>
              </>
            ) : (
              <span className="text-muted">Nada pendiente</span>
            )}
          </Fila>
        </ul>
      )}
    </div>
  );
}

function Fila({ icono, titulo, children }: { icono: ReactNode; titulo: string; children: ReactNode }) {
  return (
    <li className="flex gap-2.5">
      <span className="mt-0.5 text-muted" aria-hidden>
        {icono}
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-[11px] font-medium tracking-wide text-muted uppercase">{titulo}</span>
        {children}
      </span>
    </li>
  );
}
