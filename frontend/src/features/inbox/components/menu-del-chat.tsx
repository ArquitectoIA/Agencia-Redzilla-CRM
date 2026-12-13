"use client";

import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Archive, ArchiveRestore, Bell, BellOff, CalendarClock, Eraser, MailCheck, MailOpen, Pin, PinOff, ShieldBan, ShieldCheck, Star, Tag, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DropdownContent, DropdownItem, DropdownMenu, DropdownSeparator, DropdownSub, DropdownSubContent, DropdownSubTrigger, DropdownTrigger } from "@/components/ui/overlays";
import { useActiveAccount } from "@/features/auth/store/session.store";
import { ANCHO, useMediaQuery } from "@/lib/use-media";
import { useEstadoPersonal } from "../hooks/use-inbox";
import type { ConversationListItem } from "../types";
import { EtiquetasDialogo } from "./etiquetas-dialogo";

/**
 * El menú de un chat (archivar, silenciar, fijar, marcar como no leído, favoritos, etiquetas, bloquear,
 * vaciar y eliminar) con las ventanas que abre. Lo usan la fila de la lista (⋯) y el encabezado del chat (⋮): así los dos
 * son siempre el mismo menú.
 *
 * `children` es el botón que lo abre. Si se pasa `abierto`, el menú se controla desde fuera (la fila lo abre con el clic
 * derecho y con la pulsación larga). `sinArchivar` quita «Archivar chat» donde el botón de archivar ya está a la vista.
 */
export function MenuDelChat({
  c,
  active,
  archivada = false,
  sinArchivar = false,
  abierto,
  onAbiertoChange,
  extras,
  onProgramar,
  children,
}: {
  c: ConversationListItem;
  /** ¿Es el chat que está abierto? Al eliminarlo se vuelve a la lista. */
  active: boolean;
  archivada?: boolean;
  sinArchivar?: boolean;
  abierto?: boolean;
  onAbiertoChange?: (v: boolean) => void;
  /** Opciones de más para el celular (el encabezado del chat las pasa aquí en vez de dejarlas en la caja de respuesta). */
  extras?: ReactNode;
  /** Solo el encabezado del chat: en el celular «Programar» va en este menú, resaltado y arriba de todo. */
  onProgramar?: () => void;
  children: ReactNode;
}) {
  const personal = useEstadoPersonal(c.id);
  const rol = useActiveAccount()?.role;
  const puedeBloquear = rol !== "VIEWER";
  const puedeVaciar = ["OWNER", "ADMIN", "MANAGER"].includes(rol ?? "");
  const bloqueado = !!c.person.blockedAt;
  const sinLeer = c.unreadCount > 0 || !!c.markedUnread;
  const router = useRouter();
  const [propioAbierto, setPropioAbierto] = useState(false);
  const menuAbierto = abierto ?? propioAbierto;
  const setMenuAbierto = onAbiertoChange ?? setPropioAbierto;
  const [confirmandoBloqueo, setConfirmandoBloqueo] = useState(false);
  const [confirmandoVaciar, setConfirmandoVaciar] = useState(false);
  const [confirmandoEliminar, setConfirmandoEliminar] = useState(false);
  const [silencioAMedida, setSilencioAMedida] = useState(false);
  // En el celular el submenú lateral no cabe: «Silenciar notificaciones» abre una ventanita con las mismas opciones.
  const hayEscritorio = useMediaQuery(ANCHO.escritorio);
  // En el celular el menú se ordena por importancia: silenciar, fijar, no leído, y luego etiquetas, favoritos y archivar.
  const celular = useMediaQuery("(max-width: 639px)");
  const [eligiendoSilencio, setEligiendoSilencio] = useState(false);
  const [horasSilencio, setHorasSilencio] = useState("");
  const horas = Number(horasSilencio);
  const horasValidas = Number.isInteger(horas) && horas >= 1 && horas <= 24 * 365;
  const [etiquetando, setEtiquetando] = useState(false);

  const archivarItem = sinArchivar ? null : (
    <DropdownItem onSelect={() => personal.archivar.mutate(!archivada)} className={celular ? "font-semibold text-brand data-[highlighted]:bg-brand/10 [&_svg]:text-brand" : undefined}>
      {archivada ? <ArchiveRestore /> : <Archive />}
      {archivada ? "Desarchivar chat" : "Archivar chat"}
    </DropdownItem>
  );
  const favoritoItem = puedeBloquear ? (
    <DropdownItem onSelect={() => personal.favorito.mutate(!c.favorite)} className={celular ? "[&_svg]:text-warning" : undefined}>
      <Star /> {c.favorite ? "Quitar de favoritos" : "Agregar a favoritos"}
    </DropdownItem>
  ) : null;
  const etiquetasItem = (
    <DropdownItem onSelect={() => setEtiquetando(true)}>
      <Tag /> Etiquetas…
    </DropdownItem>
  );

  return (
    <>
      <DropdownMenu open={menuAbierto} onOpenChange={setMenuAbierto}>
        <DropdownTrigger asChild>{children}</DropdownTrigger>
        <DropdownContent align="end">
          {celular && onProgramar ? (
            <>
              <DropdownItem onSelect={onProgramar} className="font-semibold text-warning data-[highlighted]:bg-warning/10 [&_svg]:text-warning">
                <CalendarClock /> Programar
              </DropdownItem>
              <DropdownSeparator />
            </>
          ) : null}
          {celular ? null : archivarItem}
          {puedeBloquear ? (
            c.muted ? (
              <DropdownItem onSelect={() => personal.silenciar.mutate(null)}>
                <Bell /> Activar sonido
              </DropdownItem>
            ) : !hayEscritorio ? (
              <DropdownItem onSelect={() => setEligiendoSilencio(true)}>
                <BellOff /> Silenciar notificaciones
              </DropdownItem>
            ) : (
              <DropdownSub>
                <DropdownSubTrigger>
                  <BellOff /> Silenciar notificaciones
                </DropdownSubTrigger>
                <DropdownSubContent>
                  <DropdownItem onSelect={() => personal.silenciar.mutate("8h")}>8 horas</DropdownItem>
                  <DropdownItem onSelect={() => personal.silenciar.mutate("1w")}>1 semana</DropdownItem>
                  <DropdownItem onSelect={() => personal.silenciar.mutate("always")}>Siempre</DropdownItem>
                  <DropdownItem onSelect={() => setSilencioAMedida(true)}>Personalizado…</DropdownItem>
                </DropdownSubContent>
              </DropdownSub>
            )
          ) : null}
          {archivada ? null : (
            <DropdownItem onSelect={() => personal.fijar.mutate(!c.pinned)}>
              {c.pinned ? <PinOff /> : <Pin />}
              {c.pinned ? "Quitar de fijadas" : "Fijar chat"}
            </DropdownItem>
          )}
          {sinLeer ? (
            <DropdownItem onSelect={() => personal.marcarLeida.mutate()}>
              <MailOpen /> Marcar como leído
            </DropdownItem>
          ) : (
            <DropdownItem onSelect={() => personal.marcarNoLeida.mutate()}>
              <MailCheck /> Marcar como no leído
            </DropdownItem>
          )}
          {celular ? null : favoritoItem}
          {celular ? null : etiquetasItem}
          {/* Celular, por grupos: lo del chat (arriba), favoritos y archivar, y las herramientas al final. «Etiquetas» ya está en la franja del chat, así que solo se repite en el menú de la fila. */}
          {celular ? (
            <>
              <DropdownSeparator />
              {onProgramar ? null : etiquetasItem}
              {favoritoItem}
              {archivarItem}
            </>
          ) : null}
          {celular ? <DropdownSeparator /> : null}
          {celular ? extras : null}
          {puedeBloquear ? (
            <>
              <DropdownSeparator />
              {bloqueado ? (
                <DropdownItem onSelect={() => personal.bloquear.mutate(false)}>
                  <ShieldCheck /> Desbloquear contacto
                </DropdownItem>
              ) : (
                <DropdownItem onSelect={() => setConfirmandoBloqueo(true)} className="text-danger data-[highlighted]:bg-danger/10 [&_svg]:text-danger">
                  <ShieldBan /> Bloquear contacto
                </DropdownItem>
              )}
              {puedeVaciar ? (
                <>
                  <DropdownItem onSelect={() => setConfirmandoVaciar(true)} className="text-danger data-[highlighted]:bg-danger/10 [&_svg]:text-danger">
                    <Eraser /> Vaciar chat
                  </DropdownItem>
                  <DropdownItem onSelect={() => setConfirmandoEliminar(true)} className="text-danger data-[highlighted]:bg-danger/10 [&_svg]:text-danger">
                    <Trash2 /> Eliminar chat
                  </DropdownItem>
                </>
              ) : null}
            </>
          ) : null}
        </DropdownContent>
      </DropdownMenu>
      <EtiquetasDialogo persona={c.person} open={etiquetando} onOpenChange={setEtiquetando} />
      <Dialog
        open={confirmandoBloqueo}
        onOpenChange={setConfirmandoBloqueo}
        title={`¿Bloquear a ${c.person.name ?? "este contacto"}?`}
        description="Dejará de verse en la bandeja normal (lo encuentras en «Bloqueados»), no se le podrá escribir ni responderá el bot. Además se intentará bloquearlo en el canal por donde escribió."
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirmandoBloqueo(false)}>
              Cancelar
            </Button>
            <Button
              variant="danger"
              // La ventana se cierra ya: al bloquear, la fila sale de la lista y se desmonta con la ventana abierta, lo que dejaría la página sin poder pulsarse.
              onClick={() => {
                setConfirmandoBloqueo(false);
                personal.bloquear.mutate(true);
              }}
            >
              Bloquear contacto
            </Button>
          </>
        }
      />
      <Dialog
        open={confirmandoVaciar}
        onOpenChange={setConfirmandoVaciar}
        title={`¿Vaciar el chat con ${c.person.name ?? "este contacto"}?`}
        description="Se borran la conversación, las notas y las etiquetas de la ficha para todo el equipo, y no se puede deshacer. El chat sigue en la bandeja, vacío. El contacto NO se elimina."
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirmandoVaciar(false)}>
              Cancelar
            </Button>
            <Button
              variant="danger"
              // Igual que al bloquear: la ventana se cierra antes, porque la fila sale de la lista y se desmonta.
              onClick={() => {
                setConfirmandoVaciar(false);
                personal.vaciar.mutate();
              }}
            >
              Vaciar chat
            </Button>
          </>
        }
      />
      <Dialog
        open={confirmandoEliminar}
        onOpenChange={setConfirmandoEliminar}
        title={`¿Eliminar el chat con ${c.person.name ?? "este contacto"}?`}
        description="Se vacía todo (conversación, notas y etiquetas) y el chat sale de la bandeja, para todo el equipo. No se puede deshacer. El contacto NO se elimina: sigue en Contactos y el chat solo vuelve a verse si lo buscas por su nombre o número, o si te escribe de nuevo."
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirmandoEliminar(false)}>
              Cancelar
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                setConfirmandoEliminar(false);
                personal.eliminar.mutate(undefined, { onSuccess: () => active && router.push("/bandeja") });
              }}
            >
              Eliminar chat
            </Button>
          </>
        }
      />
      <Dialog open={eligiendoSilencio} onOpenChange={setEligiendoSilencio} title="Silenciar notificaciones" description="¿Por cuánto tiempo?">
        <div className="grid gap-2">
          {(
            [
              ["8 horas", "8h"],
              ["1 semana", "1w"],
              ["Siempre", "always"],
            ] as const
          ).map(([nombre, valor]) => (
            <Button
              key={valor}
              variant="ghost"
              className="justify-start border border-border"
              onClick={() => {
                setEligiendoSilencio(false);
                personal.silenciar.mutate(valor);
              }}
            >
              {nombre}
            </Button>
          ))}
          <Button
            variant="ghost"
            className="justify-start border border-border"
            onClick={() => {
              setEligiendoSilencio(false);
              setSilencioAMedida(true);
            }}
          >
            Personalizado…
          </Button>
        </div>
      </Dialog>
      <Dialog
        open={silencioAMedida}
        onOpenChange={setSilencioAMedida}
        title="Silenciar notificaciones"
        description="¿Por cuántas horas quieres silenciar este chat?"
        footer={
          <>
            <Button variant="ghost" onClick={() => setSilencioAMedida(false)}>
              Cancelar
            </Button>
            <Button
              variant="primary"
              disabled={!horasValidas}
              onClick={() => {
                setSilencioAMedida(false);
                personal.silenciar.mutate({ hours: horas });
                setHorasSilencio("");
              }}
            >
              Silenciar
            </Button>
          </>
        }
      >
        <label className="grid gap-1 text-sm font-medium">
          Cantidad de horas
          <input
            type="number"
            min={1}
            max={24 * 365}
            step={1}
            inputMode="numeric"
            placeholder="Ej.: 12"
            value={horasSilencio}
            onChange={(e) => setHorasSilencio(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && horasValidas) {
                setSilencioAMedida(false);
                personal.silenciar.mutate({ hours: horas });
                setHorasSilencio("");
              }
            }}
            className="h-11 rounded-lg border-2 border-brand/60 bg-brand-soft/60 px-3 text-base font-semibold outline-none placeholder:font-normal placeholder:text-muted focus-visible:border-brand focus-visible:ring-4 focus-visible:ring-brand/25"
          />
        </label>
      </Dialog>
    </>
  );
}
