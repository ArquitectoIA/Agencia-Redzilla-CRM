"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { AlarmClock, AlertCircle, AlertTriangle, BellOff, Bot, BotOff, Check, CheckCheck, Clock, MoreHorizontal, Pin, Sparkles, Star } from "lucide-react";
import { autorDelUltimo, botAtiende, ETIQUETA_DE_PALOMITAS, palomitasDelUltimo, textoDeVistaPrevia } from "../lib/resumen";
import { Avatar } from "@/components/ui/primitives";
import { useActiveAccount } from "@/features/auth/store/session.store";
import { chatTime } from "@/lib/format";
import { useVista, type DensidadLista } from "@/features/shell/store/vista.store";
import { cn } from "@/lib/utils";
import { useConversationActions, usePropuestasPendientes } from "../hooks/use-inbox";
import { ChannelIcon } from "./channel-icon";
import { ChipDeAsesor } from "./chip-de-asesor";
import { MenuDelChat } from "./menu-del-chat";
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
  asignadaAMi = false,
  consulta,
  busqueda,
  archivada = false,
  seleccion,
}: {
  c: ConversationListItem;
  active: boolean;
  assigneeName?: string;
  /** El chat es de quien tiene la sesión: sale «Tú». */
  asignadaAMi?: boolean;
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
  const activarBot = useConversationActions(c.id).setAi;
  const botActivo = botAtiende(c);
  const puedeBloquear = useActiveAccount()?.role !== "VIEWER";
  const recordatorios = c.reminders ?? { pending: 0, failed: 0, nextAt: null };
  const cuandoSale = recordatorios.nextAt ? new Intl.DateTimeFormat("es", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }).format(new Date(recordatorios.nextAt)) : null;
  // Como en WhatsApp: si hay una respuesta escrita y sin enviar, la fila la muestra como «Borrador:». No en el chat abierto
  // (ya está en la caja) ni al buscar (ahí se muestra dónde coincide lo buscado).
  const borrador = !active && !c.matchSnippet && c.draft ? c.draft.replace(/\s+/g, " ").trim() : null;
  // La IA dejó una respuesta propuesta en este chat y nadie la ha usado: se avisa en la fila (en el chat abierto ya se ve arriba del cuadro).
  const { data: conPropuestaPendiente } = usePropuestasPendientes();
  const conPropuesta = !active && !borrador && !c.matchSnippet && !!conPropuestaPendiente?.has(c.id);
  const medidas = MEDIDAS[useVista((s) => s.densidad)];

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
          "relative mx-1.5 my-0.5 flex rounded-xl transition select-none hover:bg-surface-2/70 lg:select-auto [-webkit-touch-callout:none]",
          medidas.fila,
          // Prioridad de colores: elegida (verde) > fijada (ámbar) > sin leer (rojizo). Al soltar la elegida, vuelve a su color.
          sinLeer && !active && !c.pinned && "bg-brand-soft hover:bg-brand-soft",
          c.pinned && !active && "bg-warning/15 hover:bg-warning/20",
          active && "bg-success/15 hover:bg-success/15",
          seleccion?.marcada && "bg-success/15 hover:bg-success/15",
        )}
      >
        {seleccion ? (
          <span
            role="checkbox"
            aria-checked={seleccion.marcada}
            aria-label={`Elegir ${c.person.name ?? "la conversación"}`}
            className={cn("mr-1 grid size-6 shrink-0 place-items-center self-center rounded-lg border-2 shadow-sm transition", seleccion.marcada ? "border-success bg-success text-white" : "border-foreground/45 bg-surface")}
          >
            {seleccion.marcada ? <Check className="size-4" strokeWidth={3.5} /> : null}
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
                    "relative grid size-6 cursor-pointer place-items-center rounded-md ring-1 ring-inset transition before:absolute before:-inset-2 before:content-[''] disabled:opacity-50",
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
                  {conPropuesta ? (
                    <span data-testid="fila-con-propuesta" className="font-semibold text-brand">
                      <Sparkles className="mr-1 inline size-3.5 align-[-2px]" />
                      Propuesta lista ·{" "}
                    </span>
                  ) : null}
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
            {c.assigneeId ? <ChipDeAsesor nombre={assigneeName} yo={asignadaAMi} /> : null}
          </div>
        </div>
      </Link>

      <MenuDelChat c={c} active={active} archivada={archivada} abierto={menuAbierto} onAbiertoChange={setMenuAbierto}>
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
      </MenuDelChat>
    </div>
  );
}
