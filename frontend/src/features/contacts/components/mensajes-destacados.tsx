"use client";

import Link from "next/link";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, Star, StarOff } from "lucide-react";
import { Card, CardHeader, Skeleton } from "@/components/ui/primitives";
import { useSession } from "@/features/auth/store/session.store";
import { fullDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { contactsService } from "../api/contacts.service";
import { contactKeys, useMensajesDestacados } from "../hooks/use-contacts";

const TIPO: Record<string, string> = { IMAGE: "Imagen", AUDIO: "Audio", VIDEO: "Video", DOCUMENT: "Documento", LOCATION: "Ubicación", TEMPLATE: "Plantilla", INTERACTIVE: "Mensaje interactivo", UNSUPPORTED: "Mensaje no compatible" };

/**
 * «Mensajes destacados»: lo importante de los chats con este cliente (un precio acordado, una dirección, una promesa), guardado
 * aquí para no buscarlo entre cientos de mensajes. Se destaca con la estrella desde el chat.
 */
export function MensajesDestacados({ personId, puedeEditar }: { personId: string; puedeEditar: boolean }) {
  const { data, isPending, isError } = useMensajesDestacados(personId);
  const qc = useQueryClient();
  const acc = useSession((s) => s.activeAccountId);
  const quitar = useMutation({
    mutationFn: (m: { id: string; conversationId: string }) => contactsService.destacar(m.conversationId, m.id, false),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: contactKeys.profile(acc, personId) });
      qc.invalidateQueries({ queryKey: ["inbox", acc] });
    },
  });

  return (
    <Card>
      <CardHeader title="Mensajes destacados" description="Lo importante de sus chats, guardado a mano" />
      <div className="space-y-2 p-3">
        {isPending ? <Skeleton className="h-16 rounded-xl" /> : null}
        {isError ? <p className="px-2 py-3 text-sm text-danger">No se pudieron cargar los mensajes destacados.</p> : null}
        {data && data.length === 0 ? (
          <p className="flex items-start gap-2 px-2 py-3 text-sm text-muted">
            <Star className="mt-0.5 size-4 shrink-0 text-amber-500" />
            <span>Todavía no hay ninguno. En el chat, abre las acciones de un mensaje y elige «Destacar» para guardarlo aquí.</span>
          </p>
        ) : null}
        {(data ?? []).map((m) => (
          <div key={m.id} className="rounded-xl border border-amber-300/50 bg-amber-400/5 px-3 py-2.5">
            <div className="flex items-center gap-2 text-[11.5px] text-muted">
              <Star className="size-3.5 shrink-0 fill-amber-400 text-amber-500" />
              <span className={cn("font-semibold", m.direction === "IN" ? "text-foreground" : "text-brand")}>{m.direction === "IN" ? "Cliente" : "Equipo"}</span>
              <span className="truncate">· {m.channelName}</span>
              <span className="ml-auto shrink-0">{fullDate(m.at)}</span>
            </div>
            <p className="mt-1.5 text-[13.5px] leading-snug break-words whitespace-pre-line">{m.body?.trim() ? m.body : <span className="text-muted italic">{TIPO[m.type] ?? "Mensaje"}</span>}</p>
            <div className="mt-2 flex items-center gap-3 text-[12px]">
              <Link href={`/bandeja/${m.conversationId}`} className="inline-flex items-center gap-1 font-medium text-brand hover:underline">
                <ExternalLink className="size-3.5" /> Ver en el chat
              </Link>
              {puedeEditar ? (
                <button type="button" onClick={() => quitar.mutate(m)} disabled={quitar.isPending} className="inline-flex items-center gap-1 text-muted hover:text-foreground">
                  <StarOff className="size-3.5" /> Quitar
                </button>
              ) : null}
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
}
