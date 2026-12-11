"use client";

import { useState } from "react";
import { Archive, ArchiveRestore, CircleDollarSign, Eraser, IdCard, MoreVertical, ShieldBan, ShieldCheck, Star, StarOff, Tag, UserMinus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/primitives";
import { formatMoney } from "@/lib/format";
import { Dialog, DropdownContent, DropdownItem, DropdownMenu, DropdownSeparator, DropdownTrigger } from "@/components/ui/overlays";
import { useActiveAccount } from "@/features/auth/store/session.store";
import { useEstadoPersonal } from "@/features/inbox/hooks/use-inbox";
import { EtiquetasDialogo } from "@/features/inbox/components/etiquetas-dialogo";
import { usePipelineMutations } from "../hooks/use-pipeline";
import type { BoardCard } from "../types";

const peligro = "text-danger data-[highlighted]:bg-danger/10 [&_svg]:text-danger";

/**
 * El menú ⋮ de la tarjeta: ficha del contacto, etiquetas, favoritos, archivar, bloquear, vaciar el chat y sacarlo del embudo.
 * Son las mismas acciones (y los mismos avisos) que tiene el chat en la Bandeja. Sin chat vinculado solo quedan las que
 * no dependen del chat.
 */
export function MenuDeTarjeta({ card, onInfo, sinValor }: { card: BoardCard; onInfo: () => void; /** Columna libre: no hay valor que editar. */ sinValor?: boolean }) {
  const chatId = card.conversation?.id ?? "";
  const personal = useEstadoPersonal(chatId);
  const { removeOpportunity, update } = usePipelineMutations();
  const cuenta = useActiveAccount();
  const rol = cuenta?.role;
  const puedeActuar = rol !== "VIEWER";
  const puedeVaciar = ["OWNER", "ADMIN", "MANAGER"].includes(rol ?? "");
  const bloqueado = !!card.person.blockedAt;
  const nombre = card.person.name ?? "este contacto";
  const [etiquetando, setEtiquetando] = useState(false);
  // «Editar valor»: el dinero de esta oportunidad (de aquí salen los totales de la columna y los informes).
  const [editandoValor, setEditandoValor] = useState(false);
  const [valorTxt, setValorTxt] = useState("");
  const valor = Number(valorTxt.replace(/[^\d]/g, ""));
  const [confirmando, setConfirmando] = useState<"bloquear" | "vaciar" | "quitar" | null>(null);

  return (
    <>
      <DropdownMenu>
        <DropdownTrigger asChild>
          <button
            type="button"
            aria-label={`Opciones de ${nombre}`}
            title="Opciones"
            className="grid size-7 shrink-0 cursor-pointer place-items-center rounded-full text-muted transition hover:bg-foreground/10 hover:text-foreground data-[state=open]:bg-foreground/10"
          >
            <MoreVertical className="size-4" />
          </button>
        </DropdownTrigger>
        <DropdownContent align="end">
          <DropdownItem onSelect={onInfo}>
            <IdCard /> Info del contacto
          </DropdownItem>
          {puedeActuar && !sinValor ? (
            <DropdownItem
              onSelect={() => {
                setValorTxt(card.value ? String(Math.round(card.value)) : "");
                setEditandoValor(true);
              }}
            >
              <CircleDollarSign /> Editar valor…
            </DropdownItem>
          ) : null}
          {puedeActuar ? (
            <DropdownItem onSelect={() => setEtiquetando(true)}>
              <Tag /> Etiquetas…
            </DropdownItem>
          ) : null}
          {chatId && puedeActuar ? (
            <>
              <DropdownItem onSelect={() => personal.favorito.mutate(!card.favorite)}>
                {card.favorite ? <StarOff /> : <Star />}
                {card.favorite ? "Quitar de favoritos" : "Agregar a favoritos"}
              </DropdownItem>
              <DropdownItem onSelect={() => personal.archivar.mutate(!card.archived)}>
                {card.archived ? <ArchiveRestore /> : <Archive />}
                {card.archived ? "Desarchivar contacto" : "Archivar contacto"}
              </DropdownItem>
              <DropdownSeparator />
              {bloqueado ? (
                <DropdownItem onSelect={() => personal.bloquear.mutate(false)}>
                  <ShieldCheck /> Desbloquear contacto
                </DropdownItem>
              ) : (
                <DropdownItem onSelect={() => setConfirmando("bloquear")} className={peligro}>
                  <ShieldBan /> Bloquear contacto
                </DropdownItem>
              )}
              {puedeVaciar ? (
                <DropdownItem onSelect={() => setConfirmando("vaciar")} className={peligro}>
                  <Eraser /> Vaciar chat
                </DropdownItem>
              ) : null}
            </>
          ) : null}
          {puedeActuar ? (
            <>
              {chatId ? null : <DropdownSeparator />}
              <DropdownItem onSelect={() => setConfirmando("quitar")} className={peligro}>
                <UserMinus /> Eliminar del embudo
              </DropdownItem>
            </>
          ) : null}
        </DropdownContent>
      </DropdownMenu>

      <Dialog
        open={editandoValor}
        onOpenChange={setEditandoValor}
        title="Editar valor"
        description={`El dinero que puede dejar ${nombre}. Con este valor se calculan los totales de la columna y los informes.`}
        footer={
          <>
            <Button variant="ghost" onClick={() => setEditandoValor(false)}>
              Cancelar
            </Button>
            <Button variant="primary" loading={update.isPending} onClick={() => update.mutate({ id: card.id, value: valor }, { onSuccess: () => setEditandoValor(false) })}>
              Guardar
            </Button>
          </>
        }
      >
        <Field label={`Valor (${cuenta?.currency ?? "COP"})`} hint={valor ? formatMoney(valor, cuenta?.currency) : "Escribe el valor en números"}>
          <Input autoFocus inputMode="numeric" value={valorTxt} onChange={(e) => setValorTxt(e.target.value)} placeholder="450000" aria-label="Valor de la oportunidad" onKeyDown={(e) => e.key === "Enter" && update.mutate({ id: card.id, value: valor }, { onSuccess: () => setEditandoValor(false) })} />
        </Field>
      </Dialog>

      <EtiquetasDialogo persona={{ id: card.person.id, name: card.person.name, tags: card.person.tags }} open={etiquetando} onOpenChange={setEtiquetando} />

      <Dialog
        open={confirmando === "bloquear"}
        onOpenChange={(v) => !v && setConfirmando(null)}
        title={`¿Bloquear a ${nombre}?`}
        description="Dejará de verse en la bandeja normal (lo encuentras en «Bloqueados»), no se le podrá escribir ni responderá el bot. Además se intentará bloquearlo en el canal por donde escribió."
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirmando(null)}>
              Cancelar
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                setConfirmando(null);
                personal.bloquear.mutate(true);
              }}
            >
              Bloquear contacto
            </Button>
          </>
        }
      />
      <Dialog
        open={confirmando === "vaciar"}
        onOpenChange={(v) => !v && setConfirmando(null)}
        title={`¿Vaciar el chat con ${nombre}?`}
        description="Se borran la conversación, las notas y las etiquetas de la ficha para todo el equipo, y no se puede deshacer. El chat sigue en la bandeja, vacío. El contacto NO se elimina."
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirmando(null)}>
              Cancelar
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                setConfirmando(null);
                personal.vaciar.mutate();
              }}
            >
              Vaciar chat
            </Button>
          </>
        }
      />
      <Dialog
        open={confirmando === "quitar"}
        onOpenChange={(v) => !v && setConfirmando(null)}
        title={`¿Quitar a ${nombre} del embudo?`}
        description="Se elimina su oportunidad de este embudo. El contacto y su chat NO se borran: siguen en Contactos y en la Bandeja."
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirmando(null)}>
              Cancelar
            </Button>
            <Button
              variant="danger"
              loading={removeOpportunity.isPending}
              onClick={() => removeOpportunity.mutate(card.id, { onSuccess: () => setConfirmando(null) })}
            >
              Quitar del embudo
            </Button>
          </>
        }
      />
    </>
  );
}
