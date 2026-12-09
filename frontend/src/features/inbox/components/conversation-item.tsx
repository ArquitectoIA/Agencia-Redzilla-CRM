"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { AlarmClock, AlertCircle, AlertTriangle, Archive, ArchiveRestore, Bell, BellOff, Bot, BotOff, Check, CheckCheck, Clock, Eraser, MailCheck, Trash2, MailOpen, MoreHorizontal, Pin, PinOff, ShieldBan, ShieldCheck, Star, Tag, UserCheck } from "lucide-react";
import { autorDelUltimo, botAtiende, ETIQUETA_DE_PALOMITAS, palomitasDelUltimo, textoDeVistaPrevia } from "../lib/resumen";
import { Avatar } from "@/components/ui/primitives";
import { Button } from "@/components/ui/button";
import { Dialog, DropdownContent, DropdownItem, DropdownMenu, DropdownSeparator, DropdownSub, DropdownSubContent, DropdownSubTrigger, DropdownTrigger } from "@/components/ui/overlays";
import { useActiveAccount } from "@/features/auth/store/session.store";
import { chatTime } from "@/lib/format";
import { useVista, type DensidadLista } from "@/features/shell/store/vista.store";
import { cn } from "@/lib/utils";
import { ANCHO, useMediaQuery } from "@/lib/use-media";
import { useConversationActions, useEstadoPersonal } from "../hooks/use-inbox";
import { ChannelIcon } from "./channel-icon";
import { EtiquetasDialogo } from "./etiquetas-dialogo";
import { RecordatorioDialogo } from "./recordatorio-dialogo";
import { TextoResaltado } from "./texto-resaltado";
import { datosDelCliente } from "../lib/datos-del-cliente";
import { estaVencido } from "../lib/plazos";
import type { ConversationListItem } from "../types";

/** Cuánto hay que mantener el dedo para abrir el menú de la fila en el celular. */
const PULSACION_LARGA_MS = 500;

/** Medidas de la fila según la densidad que eligió la persona. «normal» es el tamaño de siempre. */
const MEDIDAS: Record<DensidadLista, { avatar: number; fila: string; nombre: string; texto: string; arribaTexto: string; arribaEtiquetas: string }> = {
  compacta: { avatar: 34, fila: "gap-2.5 px-3 py-1.5", nombre: "text-[14px]", texto: "text-[12.5px]", arribaTexto: "mt-0", arribaEtiquetas: "mt-0.5" },
  normal: { avatar: 44, fila: "gap-3 px-4 py-3", nombre: "text-[15px]", texto: "text-[13px]", arribaTexto: "mt-0.5", arribaEtiquetas: "mt-1.5" },
  amplia: { avatar: 54, fila: "gap-4 px-5 py-5", nombre: "text-[16.5px]", texto: "text-[14.5px]", arribaTexto: "mt-1.5", arribaEtiquetas: "mt-3" },
};

/** Modo «Seleccionar»: la fila muestra una casilla y tocarla marca o desmarca el chat en vez de abrirlo. */
export interface SeleccionDeFila {
  marcada: boolean;
  alternar: () => void;
}

export function ConversationItem({
  c,
  active,
  assigneeName,
  consulta,
  busqueda,
  archivada = false,
  seleccion,
}: {
  c: ConversationListItem;
  active: boolean;
  assigneeName?: string;
  consulta?: string;
  busqueda?: string;
  archivada?: boolean;
  seleccion?: SeleccionDeFila;
}) {
  const overdue = estaVencido(c);
  const conNumero = c.unreadCount > 0;
  const sinLeer = conNumero || !!c.markedUnread;
  // El usuario de WhatsApp (@usuario), si el cliente lo tiene: sale al frente del nombre.
  const { usuario } = datosDelCliente(c.person.identifiers, c.channel.type);
  const palomitas = palomitasDelUltimo(c.lastMessage);
  const autor = autorDelUltimo(c.lastMessage);
  const personal = useEstadoPersonal(c.id);
  const activarBot = useConversationActions(c.id).setAi;
  const botActivo = botAtiende(c);
  const puedeBloquear = useActiveAccount()?.role !== "VIEWER";
  const bloqueado = !!c.person.blockedAt;
  const puedeVaciar = ["OWNER", "ADMIN", "MANAGER"].includes(useActiveAccount()?.role ?? "");
  const [confirmandoBloqueo, setConfirmandoBloqueo] = useState(false);
  const [confirmandoVaciar, setConfirmandoVaciar] = useState(false);
  const [confirmandoEliminar, setConfirmandoEliminar] = useState(false);
  const [silencioAMedida, setSilencioAMedida] = useState(false);
  // En el celular el submenú lateral no cabe: «Silenciar notificaciones» abre una ventanita con las mismas opciones.
  const hayEscritorio = useMediaQuery(ANCHO.escritorio);
  const [eligiendoSilencio, setEligiendoSilencio] = useState(false);
  const [horasSilencio, setHorasSilencio] = useState("");
  const router = useRouter();
  const horas = Number(horasSilencio);
  const horasValidas = Number.isInteger(horas) && horas >= 1 && horas <= 24 * 365;
  const [programando, setProgramando] = useState(false);
  const recordatorios = c.reminders ?? { pending: 0, failed: 0, nextAt: null };
  const cuandoSale = recordatorios.nextAt ? new Intl.DateTimeFormat("es", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }).format(new Date(recordatorios.nextAt)) : null;
  // Como en WhatsApp: si hay una respuesta escrita y sin enviar, la fila la muestra como «Borrador:». No en el chat abierto
  // (ya está en la caja) ni al buscar (ahí se muestra dónde coincide lo buscado).
  const borrador = !active && !c.matchSnippet && c.draft ? c.draft.replace(/\s+/g, " ").trim() : null;
  const medidas = MEDIDAS[useVista((s) => s.densidad)];

  // Menú de la fila: botón ⋯ (al pasar el ratón o con el teclado), clic derecho y pulsación larga en pantallas táctiles.
  const [menuAbierto, setMenuAbierto] = useState(false);
  const [etiquetando, setEtiquetando] = useState(false);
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
          if (!seleccion) setMenuAbierto(true);
        }}
        onTouchStart={() => {
          if (seleccion) return;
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
          // Eligiendo varios chats: tocar la fila los marca, no abre el chat.
          if (seleccion) {
            e.preventDefault();
            seleccion.alternar();
            return;
          }
          // Si el menú se abrió con la pulsación larga, soltar el dedo no debe abrir el chat.
          if (abrioConPulsacion.current) {
            e.preventDefault();
            abrioConPulsacion.current = false;
          }
        }}
        className={cn(
          "relative flex border-b border-border/60 transition select-none hover:bg-surface-2/70 md:select-auto [-webkit-touch-callout:none]",
          medidas.fila,
          // Prioridad de colores: elegida (verde) > fijada (ámbar) > sin leer (rojizo). Al soltar la elegida, vuelve a su color.
          // Además del fondo, el borde del recuadro toma el mismo color (anillo por dentro, para que no mueva nada).
          sinLeer && !active && !c.pinned && "bg-brand-soft ring-2 ring-inset ring-brand/50 hover:bg-brand-soft",
          c.pinned && !active && "bg-warning/15 ring-2 ring-inset ring-warning/60 hover:bg-warning/20",
          active && "bg-success/10 ring-2 ring-inset ring-success/70 hover:bg-success/10",
        )}
      >
        {active || sinLeer || c.pinned ? <span className={cn("absolute inset-y-0 left-0 w-[3px]", active ? "bg-success" : c.pinned ? "bg-warning" : "bg-brand")} /> : null}
        {seleccion ? (
          <span
            role="checkbox"
            aria-checked={seleccion.marcada}
            aria-label={`Elegir ${c.person.name ?? "la conversación"}`}
            className={cn("grid size-5 shrink-0 place-items-center self-center rounded-md border-2 transition", seleccion.marcada ? "border-success bg-success text-white" : "border-border bg-surface")}
          >
            {seleccion.marcada ? <Check className="size-3.5" strokeWidth={3} /> : null}
          </span>
        ) : null}
        <span className="relative shrink-0">
          <Avatar name={c.person.name} src={c.person.avatarUrl} size={medidas.avatar} />
          {/* Favorita: una estrella amarilla en la esquina superior izquierda de la foto. */}
          {c.favorite ? (
            <span role="img" aria-label="Favorita" title="Favorita" className="absolute -top-1 -left-1 grid size-5 place-items-center rounded-full bg-surface shadow-card ring-2 ring-surface">
              <Star className="size-3.5 fill-[#facc15] text-[#eab308] drop-shadow-sm" strokeWidth={1.75} />
            </span>
          ) : null}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            {sinLeer ? <span aria-hidden className="size-2 shrink-0 rounded-full bg-brand" /> : null}
            <ChannelIcon type={c.channel.type} className="size-[18px] shrink-0" />
            <span className={cn("truncate text-foreground", medidas.nombre, sinLeer ? "font-bold" : "font-semibold")}>
              <TextoResaltado texto={c.person.name ?? "Sin nombre"} termino={busqueda} />
            </span>
            {usuario ? (
              <span title={`Usuario de WhatsApp: @${usuario}`} className="min-w-0 max-w-[45%] shrink truncate text-[12px] font-medium text-violet-700 dark:text-violet-300">
                <TextoResaltado texto={`@${usuario}`} termino={busqueda} />
              </span>
            ) : null}
            {c.pinned ? (
              <span role="img" aria-label="Fijada" title="Fijada" className="shrink-0 self-center text-danger">
                <Pin className="size-4 rotate-45 fill-current" strokeWidth={2.5} />
              </span>
            ) : null}
            {c.muted ? (
              <span role="img" aria-label="Silenciada" title="Silenciada: sin sonido ni avisos" className="shrink-0 self-center text-muted">
                <BellOff className="size-3" />
              </span>
            ) : null}
            <span className="ml-auto flex shrink-0 items-center gap-2">
              {/* Recordatorios programados: rojo si alguno falló (hay que revisar el chat), si no, el día y la hora del próximo. */}
              {recordatorios.failed > 0 || recordatorios.pending > 0 ? (
                <span
                  role="img"
                  aria-label={recordatorios.failed > 0 ? "Falló un recordatorio programado" : "Recordatorio programado"}
                  title={recordatorios.failed > 0 ? "Falló un recordatorio programado: revisa el chat" : `Recordatorio programado: ${cuandoSale}`}
                  className={cn(
                    "grid size-6 place-items-center rounded-md ring-1 ring-inset",
                    recordatorios.failed > 0 ? "bg-danger/10 text-danger ring-danger/40" : "bg-info/10 text-info ring-info/40",
                  )}
                >
                  {recordatorios.failed > 0 ? <AlertTriangle className="size-4" strokeWidth={2.25} /> : <AlarmClock className="size-4" strokeWidth={2.25} />}
                </span>
              ) : null}
              {/* ¿El bot atiende este chat? Se distingue por forma y por color, en modo claro y oscuro.
                  Quien puede cambiarlo lo pulsa para encender o apagar el bot en este chat sin abrir la conversación;
                  el observador solo ve el icono. */}
              {puedeBloquear ? (
                <button
                  type="button"
                  aria-label={botActivo ? "Bot activado. Pulsa para desactivarlo en este chat" : "Bot desactivado. Pulsa para activarlo en este chat"}
                  title={botActivo ? "Bot activado: pulsa para desactivarlo en este chat" : "Bot desactivado: pulsa para activarlo en este chat"}
                  disabled={activarBot.isPending}
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    activarBot.mutate(!botActivo);
                  }}
                  className={cn(
                    "grid size-6 cursor-pointer place-items-center rounded-md ring-1 ring-inset transition disabled:opacity-50",
                    botActivo
                      ? "bg-success/15 text-success ring-success/40 hover:bg-surface-2 hover:text-muted hover:ring-border"
                      : "bg-surface-2 text-muted ring-border hover:bg-success/15 hover:text-success hover:ring-success/40",
                  )}
                >
                  {botActivo ? <Bot className="size-4" strokeWidth={2.25} /> : <BotOff className="size-4" strokeWidth={2.25} />}
                </button>
              ) : (
                <span
                  role="img"
                  aria-label={botActivo ? "Bot activado" : "Bot desactivado"}
                  title={botActivo ? "Bot activado" : "Bot desactivado"}
                  className={cn(
                    "grid size-6 place-items-center rounded-md ring-1 ring-inset",
                    botActivo ? "bg-success/15 text-success ring-success/40" : "bg-surface-2 text-muted ring-border",
                  )}
                >
                  {botActivo ? <Bot className="size-4" strokeWidth={2.25} /> : <BotOff className="size-4" strokeWidth={2.25} />}
                </span>
              )}
              <span className={cn("text-[11px] tabular", sinLeer ? "font-semibold text-brand" : "text-muted")}>{chatTime(c.lastMessageAt)}</span>
            </span>
          </div>
          <div className={cn("flex items-center gap-2", medidas.arribaTexto)}>
            {palomitas && !borrador ? (
              <span role="img" aria-label={ETIQUETA_DE_PALOMITAS[palomitas]} className={cn("shrink-0", palomitas === "leido" ? "text-info" : palomitas === "fallido" ? "text-danger" : "text-muted")}>
                {palomitas === "fallido" ? <AlertCircle className="size-3.5" /> : palomitas === "pendiente" ? <Clock className="size-3.5" /> : palomitas === "enviado" ? <Check className="size-3.5" /> : <CheckCheck className="size-3.5" />}
              </span>
            ) : null}
            <p className={cn("line-clamp-1 flex-1", medidas.texto, sinLeer ? "font-medium text-foreground" : "text-muted")}>
              {borrador ? (
                <>
                  <span className="font-semibold text-success">Borrador: </span>
                  {borrador}
                </>
              ) : c.matchSnippet ? (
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
          <div className={cn("flex flex-wrap items-center gap-1.5 text-[11px] text-muted", medidas.arribaEtiquetas)}>
            {overdue ? (
              <span className="inline-flex items-center gap-1 rounded bg-danger/10 px-1.5 py-0.5 font-medium text-danger">
                <Clock className="size-3" /> Vencida
              </span>
            ) : null}
            {botActivo ? (
              <span className="inline-flex items-center gap-1 rounded bg-info/10 px-1.5 py-0.5 font-medium text-info">
                <Bot className="size-3" /> IA atendiendo
              </span>
            ) : null}
            {c.person.tags.map((t) => (
              <span key={t.tag.id} className="truncate rounded px-1.5 py-0.5 font-bold" style={{ background: `${t.tag.color}18`, color: t.tag.color }}>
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
              seleccion && "hidden",
            )}
          >
            <MoreHorizontal className="size-4" />
          </button>
        </DropdownTrigger>
        <DropdownContent align="end">
          <DropdownItem onSelect={() => personal.archivar.mutate(!archivada)}>
            {archivada ? <ArchiveRestore /> : <Archive />}
            {archivada ? "Desarchivar chat" : "Archivar chat"}
          </DropdownItem>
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
          {puedeBloquear ? (
            <DropdownItem onSelect={() => personal.favorito.mutate(!c.favorite)}>
              <Star /> {c.favorite ? "Quitar de favoritos" : "Agregar a favoritos"}
            </DropdownItem>
          ) : null}
          <DropdownItem onSelect={() => setEtiquetando(true)}>
            <Tag /> Etiquetas…
          </DropdownItem>
          {puedeBloquear ? (
            <DropdownItem onSelect={() => setProgramando(true)}>
              <AlarmClock /> Programar recordatorio…
            </DropdownItem>
          ) : null}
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
      <RecordatorioDialogo conversationId={c.id} channelType={c.channel.type} nombre={c.person.name} open={programando} onOpenChange={setProgramando} />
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
      <Dialog
        open={eligiendoSilencio}
        onOpenChange={setEligiendoSilencio}
        title="Silenciar notificaciones"
        description="¿Por cuánto tiempo?"
      >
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
    </div>
  );
}
