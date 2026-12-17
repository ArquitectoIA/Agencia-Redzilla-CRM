"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { Fragment, useEffect, useLayoutEffect, useRef, useState, type DragEvent } from "react";
import { ArrowDown, ArrowLeft, Archive, ArchiveRestore, BellOff, Bot, BotOff, ChevronDown, ChevronLeft, Eye, EyeOff, ChevronRight, Clock, Forward, Loader2, MoreVertical, Paperclip, Star, Tag, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Avatar, Badge, Skeleton } from "@/components/ui/primitives";
import { DropdownItem } from "@/components/ui/overlays";
import { botAtiende } from "../lib/resumen";
import { porDia } from "../lib/dias";
import { plazosDelChat } from "../lib/plazos";
import { useVista } from "@/features/shell/store/vista.store";
import { cn } from "@/lib/utils";
import { useActiveAccount, useSession } from "@/features/auth/store/session.store";
import { useCloseConversationNotices } from "@/features/push";
import { useMemberMap } from "@/features/team";
import { SelectorDeAsesor } from "./selector-de-asesor";
import { dayLabel } from "@/lib/format";
import { ANCHO, useMediaQuery } from "@/lib/use-media";
import { useCargarAnteriores, useConversation, useConversationActions, useEstadoPersonal, useGuardarStickerDeMensaje, useMessages, useReaccionar, useDestacarMensaje } from "../hooks/use-inbox";
import { textoDePresencia, usePresenciaDeConversacion } from "../hooks/use-presencia";
import type { Message } from "../types";
import { sigueALaRacha } from "../lib/racha";
import { estaAlFinal, etiquetaDeNuevos, inicioDeNuevos, PAGINA_DE_MENSAJES } from "../lib/historial";
import { CHANNEL_META } from "./channel-icon";
import { ChannelIcon } from "./channel-icon";
import { DatosDelCliente } from "./datos-del-cliente";
import { MenuDelChat } from "./menu-del-chat";
import { Composer, type ManejoDeComposer } from "./composer";
import { EtiquetasDialogo } from "./etiquetas-dialogo";
import { ContactSidebar, type ModoFicha } from "./contact-sidebar";
import { MessageBubble, type AccionesDeMensaje } from "./message-bubble";
import { MAX_MENSAJES_REENVIO } from "../lib/reenviar";
import { NextMessageBar } from "./next-message-bar";
import { AvisoIaAgotada } from "./aviso-ia-agotada";
import { iaAgotadaEnChat } from "../lib/ia-agotada";
import { ReenviarDialogo } from "./reenviar-dialogo";
import { WindowCountdown } from "./window-countdown";
import { BotonRedzyChat } from "@/features/redzy";

/** Los plazos que corren en el chat, cada uno con su nombre (primera respuesta, siguiente respuesta, resolución). */
function InsigniasDePlazo({ conversation }: { conversation: Parameters<typeof plazosDelChat>[0] }) {
  return (
    <>
      {plazosDelChat(conversation).map((p) => (
        <Badge key={p.tipo} tone={p.vencido ? "danger" : "warning"}>
          <Clock /> {p.texto}
        </Badge>
      ))}
    </>
  );
}

/** ¿Lo que se arrastra son archivos y cae dentro del propio chat (no en una ventana emergente que también lo reciba)? */
const esArrastreDeArchivos = (e: DragEvent<HTMLElement>) => e.currentTarget.contains(e.target as Node) && Array.from(e.dataTransfer.types).includes("Files");

/**
 * `enPanel`: el chat vive dentro de un panel lateral (por ejemplo, el del embudo). Ahí la ficha se abre sobre el chat,
 * la «×» cierra el panel en vez de volver a la lista y el nombre lleva al contacto con la vuelta marcada.
 */
/**
 * Lo que en el escritorio vive en la barra de la caja de respuesta (plantillas, sugerencia de la IA, ocultar notas) y en el celular
 * pasa al menú ⋮ del encabezado, para que la caja de texto quede limpia como la de WhatsApp.
 */
function OpcionesDeCaja() {
  const verNotas = useVista((s) => s.verNotas);
  const verSistema = useVista((s) => s.verNotasDelSistema);
  const setVerNotas = useVista((s) => s.setVerNotas);
  const setVerSistema = useVista((s) => s.setVerNotasDelSistema);
  const [notasAbiertas, setNotasAbiertas] = useState(false);
  const notasVisibles = verNotas || verSistema;
  return (
    <>
      {/* Las dos opciones de notas se juntan en una: al tocarla se despliegan, sin cerrar el menú. */}
      <DropdownItem
        onSelect={(e) => {
          e.preventDefault();
          setNotasAbiertas((a) => !a);
        }}
        aria-expanded={notasAbiertas}
      >
        {notasVisibles ? <Eye /> : <EyeOff />} Notas
        <span className="ml-auto text-xs text-muted">{notasVisibles ? "Visibles" : "Ocultas"}</span>
        <ChevronDown className={cn("transition-transform", notasAbiertas && "rotate-180")} />
      </DropdownItem>
      {notasAbiertas ? (
        <div className="ml-4 border-l border-border pl-1">
          <DropdownItem onSelect={(e) => (e.preventDefault(), setVerNotas(!verNotas))}>{verNotas ? "Ocultar notas de asesores" : "Mostrar notas de asesores"}</DropdownItem>
          <DropdownItem onSelect={(e) => (e.preventDefault(), setVerSistema(!verSistema))}>{verSistema ? "Ocultar notas del sistema" : "Mostrar notas del sistema"}</DropdownItem>
        </div>
      ) : null}
    </>
  );
}

export function ChatPanel({ conversationId, volverHref = "/bandeja", archivada = false, enPanel = false, onCerrar, hrefContacto }: { conversationId: string; volverHref?: string; archivada?: boolean; enPanel?: boolean; onCerrar?: () => void; hrefContacto?: string }) {
  const { data: conversation, isPending } = useConversation(conversationId);
  const { data: messages } = useMessages(conversationId);
  const actions = useConversationActions(conversationId);
  // Teléfonos: menos botones en la barra y el resto en el menú ⋮.
  const enCelular = useMediaQuery("(max-width: 639px)");
  // Al abrir la ficha del cliente desde aquí, «atrás» debe volver a este mismo chat y no a la lista de contactos.
  const consultaActual = useSearchParams().toString();
  const dondeEstoy = usePathname() + (consultaActual ? `?${consultaActual}` : "");
  const volverAqui = `?volver=${encodeURIComponent(dondeEstoy)}`;
  const personal = useEstadoPersonal(conversationId);
  const router = useRouter();
  const [etiquetando, setEtiquetando] = useState(false);
  const [programando, setProgramando] = useState(false);
  const account = useActiveAccount();
  const me = useSession((s) => s.user);
  const members = useMemberMap();
  const scrollRef = useRef<HTMLDivElement>(null);
  const markRead = actions.markRead.mutate;
  // Mensaje que se está citando para la próxima respuesta (solo vale en la conversación donde se eligió).
  const [citaElegida, setCitaElegida] = useState<{ conversationId: string; m: Message } | null>(null);
  const citado = citaElegida?.conversationId === conversationId ? citaElegida.m : null;
  const reaccionar = useReaccionar(conversationId);
  const destacar = useDestacarMensaje(conversationId);
  const composer = useRef<ManejoDeComposer>(null);
  const [arrastrando, setArrastrando] = useState(false);
  const guardarSticker = useGuardarStickerDeMensaje();
  // Reenviar: los mensajes que se van marcando (solo valen en el chat donde se eligieron) y, al pulsar «Reenviar», los que van al diálogo de destinos.
  const [marcados, setMarcados] = useState<{ conversationId: string; ids: string[] } | null>(null);
  const [reenviando, setReenviando] = useState<{ conversationId: string; ids: string[] } | null>(null);
  const idsMarcados = marcados?.conversationId === conversationId ? marcados.ids : null;
  const salirDeSeleccion = () => setMarcados(null);
  useEffect(() => {
    if (!idsMarcados) return;
    const alTeclear = (e: KeyboardEvent) => e.key === "Escape" && !reenviando && setMarcados(null);
    window.addEventListener("keydown", alTeclear);
    return () => window.removeEventListener("keydown", alTeclear);
  }, [idsMarcados, reenviando]);
  const alternarMarca = (id: string) =>
    setMarcados((actual) => {
      const ids = actual?.conversationId === conversationId ? actual.ids : [];
      if (ids.includes(id)) return { conversationId, ids: ids.filter((x) => x !== id) };
      if (ids.length >= MAX_MENSAJES_REENVIO) {
        toast.error(`Máximo ${MAX_MENSAJES_REENVIO} mensajes por reenvío`);
        return { conversationId, ids };
      }
      return { conversationId, ids: [...ids, id] };
    });
  const verNotas = useVista((s) => s.verNotas);
  const verNotasDelSistema = useVista((s) => s.verNotasDelSistema);
  const otrosEnElChat = usePresenciaDeConversacion(conversationId);

  // La ficha: columna fija en pantallas anchas, panel sobre el chat en las medianas y pantalla completa en el celular.
  // En pantallas anchas se queda como la dejó la persona (abierta o cerrada) al cambiar de contacto, hasta que pulse la flecha
  // otra vez; al recargar la página arranca cerrada. En medianas y celular se abre solo para el chat donde se pulsó.
  const hayColumna = useMediaQuery(ANCHO.columna) && !enPanel;
  const hayEscritorio = useMediaQuery(ANCHO.escritorio) || enPanel;
  // La primera vez la ficha entra cerrada; si la persona la abre, se recuerda así (abierta o cerrada) en este navegador.
  const fichaEnColumna = useVista((s) => s.ficha) ?? false;
  const setFichaEnColumna = useVista((s) => s.setFicha);
  const [fichaAbiertaDe, setFichaAbiertaDe] = useState<string | null>(null);
  const fichaAbierta = hayColumna ? fichaEnColumna : fichaAbiertaDe === conversationId;
  const modoFicha: ModoFicha = hayColumna ? "columna" : hayEscritorio ? "superpuesta" : "pantalla";
  const alternarFicha = () => (hayColumna ? setFichaEnColumna(!fichaEnColumna) : setFichaAbiertaDe((actual) => (actual === conversationId ? null : conversationId)));
  const cerrarFicha = () => (hayColumna ? setFichaEnColumna(false) : setFichaAbiertaDe(null));
  useEffect(() => {
    if (!fichaAbierta || hayColumna) return;
    const alTeclear = (e: KeyboardEvent) => e.key === "Escape" && setFichaAbiertaDe(null);
    window.addEventListener("keydown", alTeclear);
    return () => window.removeEventListener("keydown", alTeclear);
  }, [fichaAbierta, hayColumna]);

  // Al abrir una conversación queda leída para mí (también quita el punto de «marcada como no leída»); y si llegan
  // mensajes con ella abierta, se leen al llegar. Marcarla como no leída desde la lista no la vuelve a leer sola.
  // Solo se avisa al servidor si hay algo que leer (mensajes nuevos o el punto de «marcada como no leída»): abrir un chat ya
  // leído no cuesta ninguna petición, y cada una de esas peticiones obligaba a refrescar la lista y los contadores.
  const abierta = conversation?.id;
  const pendientes = conversation?.unreadCount ?? 0;
  const hayAlgoSinLeer = pendientes > 0 || !!conversation?.markedUnread;
  const sinLeerAlAbrir = useRef(false);
  useEffect(() => {
    sinLeerAlAbrir.current = hayAlgoSinLeer;
  });
  useEffect(() => {
    if (abierta && sinLeerAlAbrir.current) markRead();
  }, [abierta, markRead]);
  useEffect(() => {
    if (pendientes > 0) markRead();
  }, [pendientes, markRead]);
  // Y se cierran sus avisos del dispositivo, también cuando llega otro mensaje con la conversación abierta.
  useCloseConversationNotices(abierta, pendientes);

  // Historial: al abrir va al último mensaje; si llega algo mientras se lee más arriba no se mueve (aparece «N mensajes
  // nuevos»); al cargar anteriores se conserva exactamente lo que se estaba leyendo.
  const cargarAnteriores = useCargarAnteriores(conversationId);
  const [agotado, setAgotado] = useState<string | null>(null);
  const [alFinal, setAlFinal] = useState(true);
  const [sinVer, setSinVer] = useState(0);
  const listo = !!conversation;
  const alFinalRef = useRef(true);
  const altoZonaRef = useRef(0);
  const previo = useRef<{ id: string; largo: number; primero?: string; ultimo?: string; altura: number }>({ id: "", largo: 0, altura: 0 });
  // Lo que estaba sin leer al abrir (antes de que se marque como leído): fija dónde va el divisor.
  const [nuevosAlAbrir, setNuevosAlAbrir] = useState<{ id: string; cuantos: number; desde: string | null | undefined }>({ id: "", cuantos: 0, desde: undefined });
  if (conversation && nuevosAlAbrir.id !== conversationId) {
    setNuevosAlAbrir({ id: conversationId, cuantos: conversation.unreadCount, desde: undefined });
  } else if (messages && nuevosAlAbrir.id === conversationId && nuevosAlAbrir.desde === undefined) {
    setNuevosAlAbrir({ ...nuevosAlAbrir, desde: inicioDeNuevos(messages, nuevosAlAbrir.cuantos) });
  }
  const divisorEn = nuevosAlAbrir.id === conversationId ? nuevosAlAbrir.desde : null;

  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el || !messages) return;
    const p = previo.current;
    const ultimo = messages.at(-1);
    if (p.id !== conversationId || p.largo === 0) {
      el.scrollTop = el.scrollHeight;
      alFinalRef.current = true;
      setAlFinal(true);
      setSinVer(0);
      // El tamaño de las burbujas puede terminar de asentarse un instante después: se vuelve a ir al final.
      requestAnimationFrame(() => {
        if (alFinalRef.current && scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
      });
    } else if (messages[0]?.id !== p.primero && ultimo?.id === p.ultimo) {
      // Llegaron mensajes anteriores: se compensa la altura que se sumó arriba.
      el.scrollTop += el.scrollHeight - p.altura;
    } else if (ultimo?.id !== p.ultimo) {
      const mio = ultimo?.direction === "OUTBOUND" && ultimo.senderUserId === me?.id;
      if (alFinalRef.current || mio) {
        el.scrollTop = el.scrollHeight;
      } else {
        const llegaron = messages.length - p.largo;
        if (llegaron > 0) setSinVer((n) => n + llegaron);
      }
    }
    previo.current = { id: conversationId, largo: messages.length, primero: messages[0]?.id, ultimo: ultimo?.id, altura: el.scrollHeight };
    // `listo`: la zona de mensajes solo existe cuando ya cargó la conversación (puede ser después de los mensajes).
  }, [messages, conversationId, me?.id, listo]);

  // Las franjas de arriba y abajo (propuesta, insignias) llegan después de los mensajes y encogen la zona: si se estaba al
  // final, se vuelve a él para que el último mensaje no quede tapado.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    altoZonaRef.current = el.clientHeight;
    const observador = new ResizeObserver(() => {
      altoZonaRef.current = el.clientHeight;
      if (alFinalRef.current) el.scrollTop = el.scrollHeight;
    });
    observador.observe(el);
    return () => observador.disconnect();
  }, [conversationId, listo]);

  const alDesplazar = () => {
    const el = scrollRef.current;
    if (!el) return;
    // Un desplazamiento pendiente puede llegar con la zona ya encogida y antes que el observador: no es que se haya subido.
    if (alFinalRef.current && el.clientHeight < altoZonaRef.current) return;
    const final = estaAlFinal(el);
    alFinalRef.current = final;
    setAlFinal((v) => (v === final ? v : final));
    if (final) setSinVer(0);
  };
  const irAlUltimo = () => scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  const hayMasAnteriores = !!messages && messages.length >= PAGINA_DE_MENSAJES && agotado !== conversationId;

  if (isPending || !conversation) {
    return (
      <div className="flex flex-1 flex-col">
        <div className="flex h-16 items-center gap-3 border-b border-border px-4">
          <Skeleton className="size-10 rounded-full" />
          <Skeleton className="h-4 w-40" />
        </div>
        <div className="chat-pattern flex-1" />
      </div>
    );
  }

  // Si el chat es mío, mi nombre sale de mi sesión: no depende de que yo aparezca en la lista del equipo.
  const assignee = conversation.assigneeId
    ? conversation.assigneeId === me?.id
      ? { userId: me.id, name: me.name }
      : members.get(conversation.assigneeId)
    : undefined;
  const readOnly = account?.role === "VIEWER";
  // Citar y reaccionar solo si se puede responder ahora (no es solo lectura, hay a quién escribirle y la ventana sigue abierta).
  const puedeResponder = !readOnly && conversation.send.canSend && !(conversation.window.applies && !conversation.window.isOpen);
  const acciones: AccionesDeMensaje | undefined = !readOnly
    ? {
        puedeResponder,
        puedeReaccionar: conversation.channel.type === "WHATSAPP",
        onCitar: (m) => setCitaElegida({ conversationId, m }),
        onReaccionar: (m, emoji) => reaccionar.mutate({ messageId: m.id, emoji }),
        onReenviar: (m) => setMarcados({ conversationId, ids: [m.id] }),
        onDestacar: (m) => destacar.mutate({ messageId: m.id, starred: !m.starredAt }),
        onGuardarSticker: (m) =>
          guardarSticker.mutate(
            { conversationId, messageId: m.id },
            { onSuccess: (r) => toast.success(r.yaEstaba ? "Ese sticker ya está en tus stickers" : "Sticker añadido a tus stickers"), onError: (e) => toast.error(e.message) },
          ),
      }
    : undefined;
  // Las notas se pueden ocultar (las internas del equipo y las del sistema por separado): solo cambia lo que se ve, nada se borra.
  const visibles = messages?.filter((m) => m.type !== "NOTE" || (m.senderType === "SYSTEM" ? verNotasDelSistema : verNotas));
  const canAssignOthers = account && ["OWNER", "ADMIN", "MANAGER"].includes(account.role);
  // «WhatsApp · WhatsApp Ventas» repite la plataforma: si el nombre de la cuenta ya la dice, no se repite.
  const plataforma = CHANNEL_META[conversation.channel.type].label;
  // Plazo, IA y ventana: bajo el encabezado en pantalla grande; en el celular, pegados a la barra de mensaje.
  const insignias = (
    <div className={cn("flex flex-wrap items-center gap-2 bg-surface px-4 py-1.5 empty:hidden", enCelular ? "border-t border-border px-3" : "border-b border-border")}>
      <InsigniasDePlazo conversation={conversation} />
      {/* En el celular el interruptor del encabezado ya dice si la IA atiende: aquí sobra y quita sitio a la ventana. */}
      {botAtiende(conversation) && !enCelular ? (
        <Badge tone="info">
          <Bot /> Redzy atendiendo
        </Badge>
      ) : null}
      <WindowCountdown window={conversation.window} />
    </div>
  );
  const cuenta = conversation.channel.name.toLowerCase().startsWith(plataforma.toLowerCase()) ? conversation.channel.name : `${plataforma} · ${conversation.channel.name}`;

  return (
    <div className="relative flex min-w-0 flex-1">
      <div
        className="relative flex min-w-0 flex-1 flex-col"
        onDragOver={(e) => {
          if (!esArrastreDeArchivos(e)) return;
          e.preventDefault();
          setArrastrando(true);
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setArrastrando(false);
        }}
        onDrop={(e) => {
          if (!esArrastreDeArchivos(e)) return;
          // Sin esto el navegador abriría el archivo y saldría de la bandeja.
          e.preventDefault();
          setArrastrando(false);
          composer.current?.soltar(Array.from(e.dataTransfer.files));
        }}
      >
        {arrastrando ? (
          <div aria-hidden className="pointer-events-none absolute inset-2 z-40 grid place-items-center rounded-2xl border-2 border-dashed border-brand bg-brand-soft/80 backdrop-blur-[1px]">
            <p className="flex items-center gap-2 text-[15px] font-semibold text-brand">
              <Paperclip className="size-5" /> Suelta el archivo para adjuntarlo
            </p>
          </div>
        ) : null}
        {/* La flecha que pliega y despliega la ficha: pegada al borde derecho del chat, sin nombre y chica para no estorbar (la zona de toque es mayor que lo que se ve). */}
        <button
          type="button"
          onClick={alternarFicha}
          aria-pressed={fichaAbierta}
          aria-label={fichaAbierta ? "Ocultar ficha" : "Ver ficha"}
          title={fichaAbierta ? "Ocultar la información del contacto" : "Ver la información del contacto"}
          className={cn(
            "absolute top-24 right-0 z-10 grid h-14 w-4 place-items-center rounded-l-lg border border-r-0 shadow-pop ring-2 ring-brand/20 transition-colors before:absolute before:-inset-y-2 before:-left-3 before:right-0 before:content-[''] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand",
            fichaAbierta ? "border-border bg-surface text-brand hover:bg-brand hover:text-brand-foreground" : "border-brand bg-brand text-brand-foreground hover:brightness-110",
          )}
        >
          {fichaAbierta ? <ChevronRight className="size-3" strokeWidth={3} /> : <ChevronLeft className="size-3" strokeWidth={3} />}
        </button>
        {/* Con la ficha abierta en pantallas de 1366 px el encabezado va justo: menos aire entre botones hasta 1536 px para no cortar el nombre ni la cuenta. */}
        <header className="flex h-16 shrink-0 items-center gap-1.5 border-b border-border bg-surface px-2 sm:gap-2 sm:px-3 min-[1536px]:gap-3 md:px-4">
          {enPanel ? (
            <button onClick={onCerrar} className="cursor-pointer rounded-md p-1.5 text-muted hover:bg-surface-2" aria-label="Cerrar el chat">
              <X className="size-5" />
            </button>
          ) : (
            <Link href={volverHref} className="rounded-md p-1.5 text-muted hover:bg-surface-2 lg:hidden" aria-label="Volver">
              <ArrowLeft className="size-5" />
            </Link>
          )}
          {/* En el celular el nombre manda: sin foto, para que no quede cortado. */}
          <Avatar name={conversation.person.name} size={40} className="max-sm:hidden" />
          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 items-center gap-1.5">
              {/* El canal, antes del nombre: con el nombre de la cuenta al pasar el mouse. */}
              <span data-testid="cuenta-del-chat" role="img" title={cuenta} aria-label={cuenta} className="grid size-5 shrink-0 place-items-center">
                <ChannelIcon type={conversation.channel.type} className="size-4" />
              </span>
              <Link href={hrefContacto ?? `/contactos/${conversation.personId}${volverAqui}`} title={conversation.person.name ?? undefined} className="min-w-0 truncate font-semibold hover:underline">
                {conversation.person.name ?? "Sin nombre"}
              </Link>
              {/* Lo que antes decía la campana: si el chat está silenciado o en favoritos. */}
              {conversation.muted ? <BellOff role="img" aria-label="Chat silenciado" className="size-3.5 shrink-0 text-muted" /> : null}
              {conversation.favorite ? <Star role="img" aria-label="Chat favorito" className="size-3.5 shrink-0 fill-current text-[#b45309] dark:text-warning" /> : null}
            </div>
            <DatosDelCliente identificadores={conversation.person.identifiers} canal={conversation.channel.type} soloTelefono={enCelular} />
          </div>
          {/* Celular, dentro de un chat no hay barra de abajo: Redzy, la asistente, se abre con su carita aquí (D1). */}
          {!readOnly && enCelular ? <BotonRedzyChat /> : null}
          {/* Celular: «Etiquetas» es solo el icono, a la izquierda del interruptor de la IA. */}
          {!readOnly && enCelular ? (
            <Button size="icon-sm" variant="ghost" onClick={() => setEtiquetando(true)} aria-label="Etiquetas" title="Etiquetas de esta conversación" className="shrink-0 text-muted">
              <Tag />
            </Button>
          ) : null}
          {/* El agente de IA se enciende o se pausa aquí, a un toque, sin abrir la ficha. */}
          {!readOnly ? (
            <button
              type="button"
              role="switch"
              aria-checked={botAtiende(conversation)}
              aria-label="Redzy en esta conversación"
              title={botAtiende(conversation) ? "Redzy atendiendo: pulsa para pausarlo en este chat" : conversation.aiState === "HANDED_OFF" ? "Entregada a un asesor: pulsa para devolver el chat a Redzy" : "Redzy en pausa: pulsa para activarlo en este chat"}
              disabled={actions.setAi.isPending}
              onClick={() => actions.setAi.mutate(!botAtiende(conversation))}
              className={cn(
                "inline-flex h-8 shrink-0 items-center gap-1 rounded-lg px-2 text-[13px] font-semibold ring-1 ring-inset transition disabled:opacity-50 max-sm:size-8 max-sm:justify-center max-sm:px-0",
                botAtiende(conversation) ? "bg-success/15 text-success ring-success/40" : "bg-surface-2 text-muted ring-border hover:text-foreground",
              )}
            >
              {botAtiende(conversation) ? <Bot className="size-4" /> : <BotOff className="size-4" />} <span className="max-sm:hidden">Redzy</span>
            </button>
          ) : null}
          {!readOnly ? (
            <Button size="sm" variant="ghost" onClick={() => setEtiquetando(true)} aria-label="Etiquetas" title="Etiquetas de esta conversación" className="max-sm:hidden">
              <Tag />
              <span className="hidden min-[1536px]:inline">Etiquetas</span>
            </Button>
          ) : null}
          {!readOnly ? (
            <SelectorDeAsesor tieneAsesor={!!conversation.assigneeId} asignadoA={assignee ? { id: assignee.userId, name: assignee.name } : undefined} yo={me ? { id: me.id, name: me.name } : null} puedeAsignarAOtros={!!canAssignOthers} onAsignar={(id) => actions.assign.mutate(id)} />
          ) : null}
          {!readOnly ? (
            <Button
              size="sm"
              variant="primary"
              className="max-sm:hidden"
              aria-label={archivada ? "Desarchivar" : "Archivar"}
              title={archivada ? "Desarchivar" : "Archivar"}
              loading={personal.archivar.isPending}
              onClick={() => personal.archivar.mutate(!archivada, { onSuccess: () => router.push(volverHref) })}
            >
              {archivada ? <ArchiveRestore /> : <Archive />} <span className="hidden min-[1536px]:inline">{archivada ? "Desarchivar" : "Archivar"}</span>
            </Button>
          ) : null}
          {/* El mismo menú que el ⋯ de la fila de la lista; sin «Archivar chat» porque el botón de arriba ya lo hace. */}
          {!readOnly ? (
            <MenuDelChat c={conversation} active archivada={archivada} sinArchivar={!enCelular} extras={<OpcionesDeCaja />} onProgramar={() => setProgramando(true)}>
              <Button size="icon-sm" variant="ghost" aria-label="Más opciones del chat" title="Más opciones">
                <MoreVertical />
              </Button>
            </MenuDelChat>
          ) : null}
        </header>
        <EtiquetasDialogo persona={conversation.person} open={etiquetando} onOpenChange={setEtiquetando} />
        {reenviando?.conversationId === conversationId ? <ReenviarDialogo conversationId={conversationId} messageIds={reenviando.ids} open onOpenChange={(v) => !v && setReenviando(null)} onTerminado={salirDeSeleccion} /> : null}

        {/* El estado (plazo, IA, ventana) va siempre en su propia franja bajo el encabezado: así la fila de arriba no se amontona. */}
        {/* En el celular la franja de estado y «Programa el siguiente mensaje» comparten renglón: ventana a la izquierda, mensaje a la derecha. */}
        <div className="max-sm:bg-surface">
        {/* En el celular el plazo y la ventana bajan junto a la barra de mensaje: arriba estorbaban y se perdían. */}
        {enCelular ? null : insignias}
        {!readOnly ? (
          <NextMessageBar conversationId={conversation.id} channelType={conversation.channel.type} nombre={conversation.person.name} window={conversation.window} abierto={programando} onAbiertoChange={setProgramando} />
        ) : null}
        </div>

        <div className="relative flex min-h-0 flex-1 flex-col">
        <div ref={scrollRef} onScroll={alDesplazar} className="chat-pattern scroll-fino flex-1 space-y-1.5 overflow-y-auto px-4 py-4 md:px-8">
          {hayMasAnteriores ? (
            <div className="flex justify-center pb-2">
              <Button
                size="sm"
                variant="secondary"
                disabled={cargarAnteriores.isPending}
                onClick={() => cargarAnteriores.mutate(undefined, { onSuccess: (r) => r.traidos < PAGINA_DE_MENSAJES && setAgotado(conversationId) })}
              >
                {cargarAnteriores.isPending ? <Loader2 className="animate-spin" /> : null} Cargar mensajes anteriores
              </Button>
            </div>
          ) : null}
          {/* Cada día va en su propio bloque: la etiqueta del día se queda pegada arriba solo mientras ese día está a la vista y la
              siguiente la empuja (como en WhatsApp). Sueltas, todas se pegaban arriba y se amontonaban unas sobre otras. */}
          {porDia(visibles ?? []).map((dia) => (
            // La clave lleva también el primer mensaje: si la lista llega desordenada, un mismo día puede salir en dos bloques y la clave no se repite.
            <div key={`${dia.clave}-${dia.mensajes[0].id}`} data-dia={dia.clave} className="space-y-1.5">
              <div className="sticky top-0 z-10 my-3 flex justify-center">
                <span className="rounded-full bg-surface/90 px-3 py-1 text-[11px] font-medium text-muted capitalize shadow-card backdrop-blur">{dayLabel(dia.mensajes[0].createdAt)}</span>
              </div>
              {dia.mensajes.map((m, i) => (
                <Fragment key={m.id}>
                  {divisorEn === m.id && nuevosAlAbrir.cuantos > 0 ? (
                    <div role="separator" className="my-3 flex items-center gap-3 text-[11px] font-semibold text-brand">
                      <span className="h-px flex-1 bg-brand/30" />
                      {etiquetaDeNuevos(nuevosAlAbrir.cuantos)}
                      <span className="h-px flex-1 bg-brand/30" />
                    </div>
                  ) : null}
                  <MessageBubble m={m} continuacion={divisorEn !== m.id && sigueALaRacha(dia.mensajes[i - 1], m)} contactName={conversation.person.name ?? undefined} authorName={m.senderName ?? (m.senderUserId ? (m.senderUserId === me?.id ? me.name : members.get(m.senderUserId)?.name) : undefined)} acciones={m.type === "NOTE" ? undefined : acciones} seleccion={idsMarcados ? { marcado: idsMarcados.includes(m.id), onAlternar: () => alternarMarca(m.id) } : undefined} />
                </Fragment>
              ))}
            </div>
          ))}
        </div>
        {otrosEnElChat.length > 0 ? (
          <p role="status" className="pointer-events-none absolute bottom-2 left-3 z-10 max-w-[60%] truncate rounded-full bg-surface/95 px-3 py-1 text-[12px] font-medium text-brand shadow-card">
            {textoDePresencia(otrosEnElChat, (id) => members.get(id)?.name?.split(" ")[0] ?? "Alguien del equipo")}
          </p>
        ) : null}
        {!alFinal ? (
          <Button size="sm" variant="secondary" onClick={irAlUltimo} className="absolute right-4 bottom-3 z-10 rounded-full shadow-card" aria-label={sinVer > 0 ? etiquetaDeNuevos(sinVer) : "Ir al último mensaje"}>
            <ArrowDown /> {sinVer > 0 ? etiquetaDeNuevos(sinVer) : "Ir al último"}
          </Button>
        ) : null}
        </div>

        {/* Al elegir mensajes, la barra de «Reenviar» ocupa el lugar del campo de escribir (como en WhatsApp). El campo sigue montado, solo oculto, para no perder lo escrito. */}
        {idsMarcados ? (
          <div role="toolbar" aria-label="Reenviar mensajes" className="flex items-center gap-2 border-t border-border bg-brand-soft px-4 py-3">
            <Button size="sm" variant="ghost" aria-label="Cancelar selección" title="Cancelar" onClick={salirDeSeleccion}>
              <X />
            </Button>
            <p role="status" className="min-w-0 flex-1 truncate text-sm font-semibold">
              {idsMarcados.length === 0 ? "Elige los mensajes" : idsMarcados.length === 1 ? "1 seleccionado" : `${idsMarcados.length} seleccionados`}
            </p>
            <Button size="lg" variant="primary" className="h-11 gap-2 px-6 text-base font-bold shadow-pop ring-4 ring-brand/25" disabled={idsMarcados.length === 0} onClick={() => setReenviando({ conversationId, ids: idsMarcados })}>
              <Forward className="size-5" strokeWidth={2.5} /> Reenviar
            </Button>
          </div>
        ) : null}
        {enCelular && !idsMarcados ? insignias : null}
        {!idsMarcados && iaAgotadaEnChat(conversation.aiState, messages) ? <AvisoIaAgotada /> : null}
        <div hidden={!!idsMarcados}>
          <Composer key={conversation.id} manejoRef={composer} conversation={conversation} readOnly={readOnly} cita={citado} onQuitarCita={() => setCitaElegida(null)} />
        </div>
      </div>
      {fichaAbierta ? (
        <>
          {modoFicha === "superpuesta" ? <div aria-hidden onClick={cerrarFicha} className="absolute inset-0 z-20 bg-black/25" /> : null}
          <ContactSidebar conversation={conversation} modo={modoFicha} onCerrar={cerrarFicha} />
        </>
      ) : null}
    </div>
  );
}
