"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Fragment, useEffect, useLayoutEffect, useRef, useState, type DragEvent } from "react";
import { ArrowDown, ArrowLeft, Archive, ArchiveRestore, Bell, BellOff, Bot, ChevronLeft, ChevronRight, Clock, Forward, Loader2, Paperclip, Star, Tag, UserPlus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Avatar, Badge, Skeleton } from "@/components/ui/primitives";
import { botAtiende } from "../lib/resumen";
import { porDia } from "../lib/dias";
import { plazosDelChat } from "../lib/plazos";
import { useVista } from "@/features/shell/store/vista.store";
import { cn } from "@/lib/utils";
import { DropdownContent, DropdownItem, DropdownLabel, DropdownMenu, DropdownTrigger } from "@/components/ui/overlays";
import { useActiveAccount, useSession } from "@/features/auth/store/session.store";
import { useCloseConversationNotices } from "@/features/push";
import { PRESENCE_COLOR, useMemberMap, useMembers } from "@/features/team";
import { dayLabel, formatPhone } from "@/lib/format";
import { ANCHO, useMediaQuery } from "@/lib/use-media";
import { useCargarAnteriores, useConversation, useConversationActions, useEstadoPersonal, useGuardarStickerDeMensaje, useMessages, useReaccionar } from "../hooks/use-inbox";
import { textoDePresencia, usePresenciaDeConversacion } from "../hooks/use-presencia";
import type { Message } from "../types";
import { estaAlFinal, etiquetaDeNuevos, inicioDeNuevos, PAGINA_DE_MENSAJES } from "../lib/historial";
import { ChannelIcon, CHANNEL_META } from "./channel-icon";
import { Composer, type ManejoDeComposer } from "./composer";
import { EtiquetasDialogo } from "./etiquetas-dialogo";
import { ContactSidebar, type ModoFicha } from "./contact-sidebar";
import { MessageBubble, type AccionesDeMensaje } from "./message-bubble";
import { MAX_MENSAJES_REENVIO } from "../lib/reenviar";
import { NextActionBar } from "./next-action-bar";
import { ReenviarDialogo } from "./reenviar-dialogo";
import { WindowCountdown } from "./window-countdown";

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

export function ChatPanel({ conversationId, volverHref = "/bandeja", archivada = false }: { conversationId: string; volverHref?: string; archivada?: boolean }) {
  const { data: conversation, isPending } = useConversation(conversationId);
  const { data: messages } = useMessages(conversationId);
  const actions = useConversationActions(conversationId);
  const personal = useEstadoPersonal(conversationId);
  const router = useRouter();
  const [etiquetando, setEtiquetando] = useState(false);
  const account = useActiveAccount();
  const me = useSession((s) => s.user);
  const members = useMemberMap();
  const { data: team } = useMembers();
  const scrollRef = useRef<HTMLDivElement>(null);
  const markRead = actions.markRead.mutate;
  // Mensaje que se está citando para la próxima respuesta (solo vale en la conversación donde se eligió).
  const [citaElegida, setCitaElegida] = useState<{ conversationId: string; m: Message } | null>(null);
  const citado = citaElegida?.conversationId === conversationId ? citaElegida.m : null;
  const reaccionar = useReaccionar(conversationId);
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
  const hayColumna = useMediaQuery(ANCHO.columna);
  const hayEscritorio = useMediaQuery(ANCHO.escritorio);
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

  const alDesplazar = () => {
    const el = scrollRef.current;
    if (!el) return;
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

  const assignee = conversation.assigneeId ? members.get(conversation.assigneeId) : undefined;
  const phone = conversation.person.identifiers.find((i) => i.type === "PHONE")?.value;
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
  const cuenta = conversation.channel.name.toLowerCase().startsWith(plataforma.toLowerCase()) ? conversation.channel.name : `${plataforma} · ${conversation.channel.name}`;
  const detalleCuenta = `${cuenta}${phone ? ` · ${formatPhone(phone)}` : ""}`;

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
        {/* La flecha que pliega y despliega la ficha: pegada al borde derecho del chat, sin nombre y bien visible. */}
        <button
          type="button"
          onClick={alternarFicha}
          aria-pressed={fichaAbierta}
          aria-label={fichaAbierta ? "Ocultar ficha" : "Ver ficha"}
          title={fichaAbierta ? "Ocultar la información del contacto" : "Ver la información del contacto"}
          className={cn(
            "absolute top-24 right-0 z-10 grid h-28 w-8 place-items-center rounded-l-xl border-2 border-r-0 shadow-pop ring-4 ring-brand/20 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand",
            fichaAbierta ? "border-border bg-surface text-brand hover:bg-brand hover:text-brand-foreground" : "border-brand bg-brand text-brand-foreground hover:brightness-110",
          )}
        >
          {fichaAbierta ? <ChevronRight className="size-6" strokeWidth={3} /> : <ChevronLeft className="size-6" strokeWidth={3} />}
        </button>
        {/* Con la ficha abierta en pantallas de 1366 px el encabezado va justo: menos aire entre botones hasta 1536 px para no cortar el nombre ni la cuenta. */}
        <header className="flex h-16 shrink-0 items-center gap-1.5 border-b border-border bg-surface px-2 sm:gap-2 sm:px-3 min-[1536px]:gap-3 md:px-4">
          <Link href={volverHref} className="rounded-md p-1.5 text-muted hover:bg-surface-2 md:hidden" aria-label="Volver">
            <ArrowLeft className="size-5" />
          </Link>
          <Avatar name={conversation.person.name} size={40} />
          <div className="min-w-0 flex-1">
            <Link href={`/contactos/${conversation.personId}`} title={conversation.person.name ?? undefined} className="block truncate font-semibold hover:underline">
              {conversation.person.name ?? "Sin nombre"}
            </Link>
            <p title={detalleCuenta} className="flex items-center gap-1.5 text-[12px] text-muted">
              <ChannelIcon type={conversation.channel.type} className="size-3.5 shrink-0" />
              <span className="truncate">{detalleCuenta}</span>
            </p>
          </div>
          <div className="hidden items-center gap-2 min-[1700px]:flex">
            <InsigniasDePlazo conversation={conversation} />
            {botAtiende(conversation) ? (
              <Badge tone="info">
                <Bot /> IA atendiendo
              </Badge>
            ) : null}
            <WindowCountdown window={conversation.window} />
          </div>
          {!readOnly ? (
            // Un solo botón para favorito y sonido: el encabezado no tiene sitio para dos más.
            <DropdownMenu>
              <DropdownTrigger asChild>
                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-label="Favorito y sonido"
                  title={conversation.muted ? "Chat silenciado" : conversation.favorite ? "Favorita" : "Favorito y sonido"}
                  className={cn((conversation.muted || conversation.favorite) && "text-[#b45309] dark:text-warning")}
                >
                  {conversation.muted ? <BellOff /> : conversation.favorite ? <Star className="fill-current" /> : <Bell />}
                </Button>
              </DropdownTrigger>
              <DropdownContent align="end">
                <DropdownItem onSelect={() => personal.favorito.mutate(!conversation.favorite)}>
                  <Star /> {conversation.favorite ? "Quitar de favoritos" : "Agregar a favoritos"}
                </DropdownItem>
                {conversation.muted ? (
                  <DropdownItem onSelect={() => personal.silenciar.mutate(null)}>
                    <Bell /> Activar sonido
                  </DropdownItem>
                ) : (
                  <>
                    <DropdownItem onSelect={() => personal.silenciar.mutate("8h")}>
                      <BellOff /> Silenciar 8 horas
                    </DropdownItem>
                    <DropdownItem onSelect={() => personal.silenciar.mutate("1w")}>
                      <BellOff /> Silenciar 1 semana
                    </DropdownItem>
                    <DropdownItem onSelect={() => personal.silenciar.mutate("always")}>
                      <BellOff /> Silenciar siempre
                    </DropdownItem>
                  </>
                )}
              </DropdownContent>
            </DropdownMenu>
          ) : null}
          {!readOnly ? (
            <Button size="sm" variant="ghost" onClick={() => setEtiquetando(true)} aria-label="Etiquetas" title="Etiquetas de esta conversación">
              <Tag />
              <span className="hidden min-[1536px]:inline">Etiquetas</span>
            </Button>
          ) : null}
          {!readOnly ? (
            <DropdownMenu>
              <DropdownTrigger asChild>
                <Button size="sm" variant="secondary" className="max-w-40" aria-label={assignee ? `Asignada a ${assignee.name}` : "Asignar"} title={assignee ? `Asignada a ${assignee.name}` : "Asignar conversación"}>
                  {assignee ? <Avatar name={assignee.name} size={20} /> : <UserPlus />}
                  <span className="hidden truncate min-[1536px]:inline">{assignee ? assignee.name.split(" ")[0] : "Asignar"}</span>
                </Button>
              </DropdownTrigger>
              <DropdownContent align="end">
                <DropdownLabel>Asignar a</DropdownLabel>
                {me ? <DropdownItem onSelect={() => actions.assign.mutate(me.id)}>Tomarla yo</DropdownItem> : null}
                {canAssignOthers
                  ? team?.members
                      .filter((m) => ["ADVISOR", "MANAGER"].includes(m.role) && m.userId !== me?.id)
                      .map((m) => (
                        <DropdownItem key={m.userId} onSelect={() => actions.assign.mutate(m.userId)}>
                          <span className="size-2 rounded-full" style={{ background: PRESENCE_COLOR[m.presence] }} />
                          {m.name}
                          <span className="ml-auto text-[11px] text-muted">{m.attentionScore}</span>
                        </DropdownItem>
                      ))
                  : null}
                {canAssignOthers && conversation.assigneeId ? <DropdownItem onSelect={() => actions.assign.mutate(null)}>Quitar asignación</DropdownItem> : null}
              </DropdownContent>
            </DropdownMenu>
          ) : null}
          {!readOnly ? (
            <Button
              size="sm"
              variant="primary"
              aria-label={archivada ? "Desarchivar" : "Archivar"}
              title={archivada ? "Desarchivar" : "Archivar"}
              loading={personal.archivar.isPending}
              onClick={() => personal.archivar.mutate(!archivada, { onSuccess: () => router.push(volverHref) })}
            >
              {archivada ? <ArchiveRestore /> : <Archive />} <span className="hidden min-[1536px]:inline">{archivada ? "Desarchivar" : "Archivar"}</span>
            </Button>
          ) : null}
        </header>
        <EtiquetasDialogo persona={conversation.person} open={etiquetando} onOpenChange={setEtiquetando} />
        {reenviando?.conversationId === conversationId ? <ReenviarDialogo conversationId={conversationId} messageIds={reenviando.ids} open onOpenChange={(v) => !v && setReenviando(null)} onTerminado={salirDeSeleccion} /> : null}

        {/* En pantallas medianas el estado (SLA, IA, ventana) baja a su propia franja */}
        <div className="flex items-center gap-2 border-b border-border bg-surface px-4 py-1.5 min-[1700px]:hidden empty:hidden">
          <InsigniasDePlazo conversation={conversation} />
          {botAtiende(conversation) ? (
            <Badge tone="info">
              <Bot /> IA atendiendo
            </Badge>
          ) : null}
          <WindowCountdown window={conversation.window} />
        </div>
        {!readOnly ? <NextActionBar conversationId={conversation.id} personId={conversation.personId} /> : null}

        <div className="relative flex min-h-0 flex-1 flex-col">
        <div ref={scrollRef} onScroll={alDesplazar} className="chat-pattern scroll-thin flex-1 space-y-1.5 overflow-y-auto px-4 py-4 md:px-8">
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
              {dia.mensajes.map((m) => (
                <Fragment key={m.id}>
                  {divisorEn === m.id && nuevosAlAbrir.cuantos > 0 ? (
                    <div role="separator" className="my-3 flex items-center gap-3 text-[11px] font-semibold text-brand">
                      <span className="h-px flex-1 bg-brand/30" />
                      {etiquetaDeNuevos(nuevosAlAbrir.cuantos)}
                      <span className="h-px flex-1 bg-brand/30" />
                    </div>
                  ) : null}
                  <MessageBubble m={m} contactName={conversation.person.name ?? undefined} authorName={m.senderName ?? (m.senderUserId ? (m.senderUserId === me?.id ? me.name : members.get(m.senderUserId)?.name) : undefined)} acciones={m.type === "NOTE" ? undefined : acciones} seleccion={idsMarcados ? { marcado: idsMarcados.includes(m.id), onAlternar: () => alternarMarca(m.id) } : undefined} />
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
