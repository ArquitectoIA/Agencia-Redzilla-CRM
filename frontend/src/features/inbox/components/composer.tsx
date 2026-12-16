"use client";

import { useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref } from "react";
import { Clock, FileText, MessageCircleDashed, Workflow, Film, FolderOpen, Zap, Image as ImageIcon, Lock, MapPin, Mic, Music, Paperclip, Plus, SendHorizontal, Sparkles, StickyNote, X } from "lucide-react";
import { toast } from "sonner";
import { ChannelIcon } from "./channel-icon";
import { OcultarNotas } from "./filtro-de-notas";
import { Button } from "@/components/ui/button";
import { Tip } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";
import { inboxService } from "../api/inbox.service";
import { ApiError } from "@/lib/api/client";
import { useCorregirPropuestaIa, useDescartarPropuestaIa, useEnviarArchivo, useGuardarBorrador, usePedirPropuestaIa, usePropuestaIa, useQuickReplies, useSendMessage } from "../hooks/use-inbox";
import { useGrabadora } from "../hooks/use-grabadora";
import { PanelDeVoz } from "./panel-de-voz";
import { BibliotecaDeArchivos } from "./biblioteca-de-archivos";
import { ACEPTA_ARCHIVOS, GRUPOS_DE_ADJUNTO, normalizarArchivo, revisarArchivo, revisarGrupo, tamanoLegible, type ClaseDeArchivo, type GrupoDeAdjunto } from "../lib/archivos";
import { DropdownContent, DropdownItem, DropdownMenu, DropdownTrigger } from "@/components/ui/overlays";
import { useSession } from "@/features/auth/store/session.store";
import type { ConversationDetail, Message } from "../types";
import { anunciarEscribiendo } from "../hooks/use-presencia";
import { EmojiPicker } from "./emoji-picker";
import { RespuestasRapidas } from "./respuestas-rapidas";
import { EnviarUbicacion } from "./enviar-ubicacion";
import { SelectorPlantillas } from "./selector-plantillas";
import { PropuestaIa } from "./propuesta-ia";
import { aunNoTeEscribio, useVentanaCerrada } from "./window-countdown";
import { IniciarFlujo } from "./iniciar-flujo";
import { useMediaQuery } from "@/lib/use-media";

type Mode = "reply" | "note";

const ICONO_DE_GRUPO: Record<GrupoDeAdjunto, typeof FileText> = { MULTIMEDIA: ImageIcon, AUDIO: Music, DOCUMENTO: FileText };
const COLOR_DE_GRUPO: Record<GrupoDeAdjunto, string> = {
  MULTIMEDIA: "bg-sky-500/15 text-sky-600 dark:text-sky-400",
  AUDIO: "bg-orange-500/15 text-orange-600 dark:text-orange-400",
  DOCUMENTO: "bg-violet-500/15 text-violet-600 dark:text-violet-400",
};

/** Archivo elegido que todavía no se envió, o que se está enviando. */
interface Adjunto {
  file: File;
  clase: ClaseDeArchivo;
  /** Identificador de este envío: un reintento lo repite y el servidor no manda el archivo dos veces. */
  clientId: string;
  /** Vista previa de las imágenes; se libera al quitar el archivo. */
  vista?: string;
  progreso: number;
  enviando: boolean;
}
/** Largo máximo del texto que acompaña a un archivo en WhatsApp. */
const MAX_PIE = 1024;

const ETIQUETAS_DE_TIPO: Partial<Record<Message["type"], string>> = { IMAGE: "📷 Imagen", AUDIO: "🎤 Audio", VIDEO: "🎬 Video", DOCUMENT: "📄 Documento", LOCATION: "📍 Ubicación" };
/** Resumen de un mensaje sin texto (imagen, audio, ubicación…) para mostrarlo citado. */
const textoDeCita = (m: Message) => ETIQUETAS_DE_TIPO[m.type] ?? "Mensaje";

/**
 * Caja de respuesta: responder o nota interna, «/» para respuestas rápidas con vista previa,
 * sugerencia de IA y plantillas. Fuera de la ventana de 24 h el texto libre se cambia por plantillas.
 */
/** Lo que el chat puede pedirle a la caja: adjuntar archivos que la persona suelta sobre la conversación. */
export interface ManejoDeComposer {
  soltar: (archivos: File[]) => void;
  /** Desde el menú ⋮ del encabezado (celular): abre las plantillas de Meta y pide una sugerencia de la IA. */
  abrirPlantillas: () => void;
  sugerir: () => void;
}

export function Composer({ conversation, readOnly, cita, onQuitarCita, manejoRef }: { conversation: ConversationDetail; readOnly?: boolean; cita?: Message | null; onQuitarCita?: () => void; manejoRef?: Ref<ManejoDeComposer> }) {
  const [mode, setMode] = useState<Mode>("reply");
  // Un borrador por conversación, por modo (respuesta y nota no se mezclan) y por persona del equipo en el mismo equipo.
  const userId = useSession((s) => s.user?.id) ?? "anon";
  const draftKey = (m: Mode) => `redzy.draft.${userId}.${conversation.id}.${m}`;
  const [textos, setTextos] = useState<Record<Mode, string>>(() => {
    const leer = (clave: string) => {
      try {
        return window.localStorage.getItem(clave) ?? "";
      } catch {
        return "";
      }
    };
    // La respuesta viene del servidor (la misma en todos los dispositivos). Solo si allí no hay nada se aprovecha lo que
    // este navegador guardó antes de que existiera el borrador en el servidor; se borra al leerlo, así no vuelve a salir.
    const heredado = leer(draftKey("reply")) || leer(`redzy.draft.${conversation.id}`);
    return { reply: conversation.draft ?? heredado, note: leer(draftKey("note")) };
  });
  const text = textos[mode];
  const setText = (valor: string) => setTextos((t) => ({ ...t, [mode]: valor }));
  const [quickIndex, setQuickIndex] = useState(0);
  const ref = useRef<HTMLTextAreaElement>(null);
  const send = useSendMessage(conversation.id);
  const enviarArchivo = useEnviarArchivo(conversation.id);
  const grabadora = useGrabadora();
  const avisoDeGrabacion = grabadora.aviso;
  useEffect(() => {
    if (avisoDeGrabacion) toast.error(avisoDeGrabacion);
  }, [avisoDeGrabacion]);
  const [adjunto, setAdjunto] = useState<Adjunto | null>(null);
  const selector = useRef<HTMLInputElement>(null);
  const grupo = useRef<GrupoDeAdjunto | null>(null);
  const cancelar = useRef<AbortController | null>(null);
  const vistaDelAdjunto = adjunto?.vista;
  // La vista previa de una imagen es un enlace temporal del navegador: se libera al quitarla o al salir.
  useEffect(() => (vistaDelAdjunto ? () => URL.revokeObjectURL(vistaDelAdjunto) : undefined), [vistaDelAdjunto]);
  const { data: quickReplies } = useQuickReplies();
  const [plantillas, setPlantillas] = useState(false);
  const [rapidas, setRapidas] = useState(false);
  const [biblioteca, setBiblioteca] = useState(false);
  const [ubicacion, setUbicacion] = useState(false);
  const enCelular = useMediaQuery("(max-width: 639px)");
  // Donde, en el celular, se abre el panel de emojis y stickers: debajo de la caja de texto, como en WhatsApp (el chat se encoge, la caja sigue a la vista).
  const [ranuraDelPanel, setRanuraDelPanel] = useState<HTMLDivElement | null>(null);
  const windowClosed = useVentanaCerrada(conversation.window);
  const nuncaEscribio = aunNoTeEscribio(conversation.window);
  const [flujo, setFlujo] = useState(false);
  const firstName = conversation.person.name?.split(" ")[0] ?? "";

  // La propuesta de la IA (modo entrenamiento o «Sugerir»). Si hay cuadro de texto y está vacío, se pone una sola vez;
  // si la persona ya escribió, su texto no se toca. Sin cuadro (ventana cerrada, contacto bloqueado) solo se muestra.
  const puedeEscribir = conversation.send.canSend && !windowClosed;
  const { data: propuesta } = usePropuestaIa(conversation.id);
  const pedirPropuesta = usePedirPropuestaIa(conversation.id);
  const descartarPropuesta = useDescartarPropuestaIa(conversation.id);
  const corregirPropuesta = useCorregirPropuestaIa(conversation.id);
  const [propuestaPuesta, setPropuestaPuesta] = useState<string | null>(null);
  const propuestaId = propuesta?.id;
  const propuestaTexto = propuesta?.text;
  // Se ajusta al renderizar (patrón de React para estado derivado de lo que llega): cada propuesta se pone una sola vez.
  if (propuestaId && propuestaTexto && propuestaPuesta !== propuestaId) {
    setPropuestaPuesta(propuestaId);
    if (puedeEscribir && !textos.reply.trim()) setTextos((t) => ({ ...t, reply: propuestaTexto }));
  }

  // La nota interna se guarda sola en este navegador (diseño tolerante a errores). La respuesta ya no: va al servidor.
  useEffect(() => {
    try {
      const clave = `redzy.draft.${userId}.${conversation.id}.note`;
      if (textos.note) window.localStorage.setItem(clave, textos.note);
      else window.localStorage.removeItem(clave);
      window.localStorage.removeItem(`redzy.draft.${userId}.${conversation.id}.reply`);
      window.localStorage.removeItem(`redzy.draft.${conversation.id}`);
    } catch {
      /* sin almacenamiento */
    }
  }, [textos.note, userId, conversation.id]);

  // Borrador de la respuesta en el servidor: se guarda solo, con una pequeña espera, y al salir del chat se guarda lo
  // pendiente. Así acompaña a la persona a otro dispositivo y la lista lo muestra como «Borrador: …».
  const guardarBorrador = useGuardarBorrador(conversation.id);
  const respuesta = textos.reply;
  const sync = useRef({ guardado: conversation.draft ?? "", visto: conversation.draft ?? "", actual: respuesta });
  useEffect(() => {
    sync.current.actual = respuesta;
    if (respuesta === sync.current.guardado) return;
    const espera = setTimeout(() => {
      guardarBorrador(respuesta).then(
        () => {
          sync.current.guardado = respuesta;
        },
        () => undefined, // sin aviso: se reintenta con el siguiente cambio
      );
    }, 600);
    return () => clearTimeout(espera);
  }, [respuesta, guardarBorrador]);
  useEffect(() => {
    const estado = sync.current;
    return () => {
      if (estado.actual !== estado.guardado) void guardarBorrador(estado.actual).catch(() => undefined);
    };
  }, [guardarBorrador]);
  // Si el borrador cambió desde otro dispositivo, se adopta, salvo que aquí haya texto nuevo sin guardar (ese gana).
  const remoto = conversation.draft ?? "";
  useEffect(() => {
    const estado = sync.current;
    if (remoto === estado.visto) return;
    estado.visto = remoto;
    if (remoto === estado.guardado || estado.actual !== estado.guardado) return;
    estado.guardado = remoto;
    setTextos((t) => ({ ...t, reply: remoto }));
  }, [remoto]);

  const slash = text.startsWith("/") && !text.includes(" ") ? text.slice(1).toLowerCase() : null;
  const matches = useMemo(() => (slash === null ? [] : (quickReplies ?? []).filter((q) => q.shortcut.includes(slash)).slice(0, 6)), [slash, quickReplies]);

  function autosize() {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
  }
  useEffect(autosize, [text]);

  /** Inserta texto donde está el cursor (o al final) y deja el cursor justo después. */
  function insertar(fragmento: string) {
    const el = ref.current;
    const inicio = el?.selectionStart ?? text.length;
    const fin = el?.selectionEnd ?? text.length;
    setText(text.slice(0, inicio) + fragmento + text.slice(fin));
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(inicio + fragmento.length, inicio + fragmento.length);
    });
  }

  function applyQuick(i: number) {
    const q = matches[i];
    if (!q) return;
    setText(q.content.replace(/\{\{\s*nombre\s*\}\}/g, firstName));
    void inboxService.useQuickReply(q.id);
    ref.current?.focus();
  }

  /** Abre el selector del sistema ya filtrado a lo que se pidió (foto o video, audio, documento). */
  function elegirDe(g: GrupoDeAdjunto) {
    grupo.current = g;
    if (selector.current) selector.current.accept = GRUPOS_DE_ADJUNTO[g].accept;
    // El menú se cierra con su animación; el selector se abre después para que el foco no se pierda.
    setTimeout(() => selector.current?.click(), 0);
  }

  function elegirArchivo(elegido: File | undefined) {
    if (!elegido) return;
    const file = normalizarArchivo(elegido);
    const revision = revisarArchivo(file);
    if (!revision.ok) return void toast.error(revision.motivo);
    // Sin haber pasado por el menú (por ejemplo, soltando un archivo) no se exige un grupo.
    const pedido = grupo.current ? revisarGrupo(revision.clase, grupo.current) : null;
    grupo.current = null;
    if (pedido && !pedido.ok) return void toast.error(pedido.motivo);
    setAdjunto({ file, clase: revision.clase, clientId: crypto.randomUUID(), vista: revision.clase === "IMAGE" ? URL.createObjectURL(file) : undefined, progreso: 0, enviando: false });
    ref.current?.focus();
  }

  /**
   * Archivos soltados sobre el chat. Primero se revisa el formato (un video MOV se rechaza con su aviso aunque la ventana esté
   * cerrada) y luego si ahora se puede enviar. Solo se adjunta uno a la vez.
   */
  function soltar(archivos: File[]) {
    const primero = archivos[0];
    if (!primero) return;
    const file = normalizarArchivo(primero);
    const revision = revisarArchivo(file);
    if (!revision.ok) return void toast.error(revision.motivo);
    if (readOnly) return void toast.error("Tienes acceso de solo lectura: no puedes enviar archivos.");
    if (mode !== "reply") return void toast.error("Las notas internas no llevan archivos. Cambia a «Mensaje» para enviarlos.");
    if (!conversation.send.canSend) return void toast.error("Ahora no se puede enviar nada a este chat.");
    if (nuncaEscribio) return void toast.error("Aún no te ha escrito", { description: "Primero envíale una plantilla aprobada." });
    if (windowClosed) return void toast.error("La ventana de 24 h cerró", { description: "Envía una plantilla aprobada para retomar la conversación." });
    if (adjunto?.enviando) return void toast.error("Espera a que termine el envío del archivo anterior.");
    if (archivos.length > 1) toast.info(`Solo se adjunta un archivo a la vez: se adjuntó «${file.name}». Para enviar varios, usa la biblioteca de archivos.`);
    elegirArchivo(file);
  }

  function quitarAdjunto() {
    // Si se está subiendo, se corta la subida: el mensaje no llega a crearse.
    cancelar.current?.abort();
    setAdjunto(null);
  }

  async function enviarAdjunto(actual: Adjunto) {
    // WhatsApp no admite texto de pie en un audio: el texto se queda en la caja.
    const pie = actual.clase === "AUDIO" ? "" : text.trim();
    if (pie.length > MAX_PIE) return void toast.error(`El texto que acompaña al archivo pasa de ${MAX_PIE} letras`);
    const control = new AbortController();
    cancelar.current = control;
    setAdjunto({ ...actual, enviando: true, progreso: 0 });
    try {
      await enviarArchivo.mutateAsync({
        file: actual.file,
        caption: pie || undefined,
        clientId: actual.clientId,
        signal: control.signal,
        onProgress: (fraccion) => setAdjunto((a) => (a ? { ...a, progreso: fraccion } : a)),
      });
      setAdjunto(null);
      if (pie) setText("");
      onQuitarCita?.();
    } catch (e) {
      setAdjunto((a) => (a ? { ...a, enviando: false, progreso: 0 } : a));
      if ((e as Error).name === "AbortError") return;
      if (e instanceof ApiError && e.code === "WINDOW_CLOSED") toast.error("La ventana de 24 h cerró", { description: "Envía una plantilla aprobada para retomar la conversación." });
      else toast.error((e as Error).message);
    } finally {
      cancelar.current = null;
    }
  }

  function submit() {
    if (adjunto && mode === "reply") return void (adjunto.enviando || enviarAdjunto(adjunto));
    const body = text.trim();
    if (!body || send.isPending) return;
    const clientId = crypto.randomUUID();
    if (mode === "note") {
      send.mutate({ type: "NOTE", body, clientId });
      // En el celular, al guardar la nota la caja vuelve sola a «Mensaje» (lo normal es seguir conversando).
      if (enCelular) setMode("reply");
    } else {
      // Si se está citando un mensaje, la respuesta lo lleva citado; después la cita se quita.
      const citaVista = cita ? { id: cita.id, preview: (cita.body ?? textoDeCita(cita)).slice(0, 120), fromContact: cita.direction === "INBOUND" } : undefined;
      send.mutate({ type: "TEXT", body, clientId, replyToMessageId: cita?.id, cita: citaVista });
      onQuitarCita?.();
    }
    setText("");
  }

  /** «Corregir»: igual que «Pedir otra», nunca pisa lo que la persona escribió. Devuelve si salió bien. */
  async function corregir(feedback: string, asLesson: boolean) {
    const anterior = propuestaTexto;
    try {
      const res = await corregirPropuesta.mutateAsync({ feedback, asLesson });
      setPropuestaPuesta(res.id);
      if (puedeEscribir) {
        const nueva = res.text;
        setTextos((t) => (!t.reply.trim() || (!!anterior && t.reply === anterior) ? { ...t, reply: nueva } : t));
        ref.current?.focus();
      }
      return true;
    } catch {
      // El aviso de error ya lo mostró el hook; la propuesta sigue como estaba.
      return false;
    }
  }

  /** «Sugerir» y «Pedir otra». Nunca pisa lo que la persona escribió: solo llena un cuadro vacío o con la propuesta anterior sin tocar. */
  async function suggest() {
    // Desde el menú ⋮ del celular no hay botón que se bloquee: se evita pedir dos veces a la IA.
    if (pedirPropuesta.isPending) return toast("Redzy ya está pensando una respuesta…");
    const anterior = propuestaTexto;
    try {
      const res = await pedirPropuesta.mutateAsync();
      if (!res.id || !res.text) return;
      const nueva = res.text;
      setMode("reply");
      setPropuestaPuesta(res.id);
      if (!puedeEscribir) return;
      setTextos((t) => (!t.reply.trim() || (!!anterior && t.reply === anterior) ? { ...t, reply: nueva } : t));
      ref.current?.focus();
    } catch {
      // El aviso de error ya lo mostró el hook.
    }
  }

  /** Copia la propuesta, para cuando no hay cuadro de texto (por ejemplo con la ventana de 24 h cerrada). */
  async function copiarPropuesta() {
    if (!propuestaTexto) return;
    try {
      await navigator.clipboard.writeText(propuestaTexto);
      toast.success("Respuesta copiada");
    } catch {
      toast.error("No se pudo copiar: selecciona el texto y cópialo a mano");
    }
  }

  useImperativeHandle(manejoRef, () => ({
    soltar,
    abrirPlantillas: () => {
      setMode("reply");
      setPlantillas(true);
    },
    sugerir: () => void suggest(),
  }));

  if (readOnly) {
    return <div className="border-t border-border bg-surface px-4 py-3 text-center text-sm text-muted">Tienes acceso de solo lectura.</div>;
  }

  // Sin pestañas en el celular, la nota interna es este botón: enciende o apaga el modo nota.
  // Como en WhatsApp: sin nada escrito (ni archivo elegido) el botón de la derecha es el micrófono; al escribir se cambia por «Enviar».
  // Redondo y rojo en todas las pantallas; en las anchas se sube 3 px para quedar centrado con el campo (que es algo más alto que el botón).
  const redondo = cn("size-11 shrink-0 rounded-full", !enCelular && "mb-[3px]");
  const botonVozOEnviar =
    mode === "reply" && !text.trim() && !adjunto ? (
      <Tip content="Grabar una nota de voz">
        <Button size="icon-sm" variant="primary" className={redondo} onClick={() => void grabadora.empezar()} disabled={grabadora.estado !== "inactiva"} aria-label="Grabar una nota de voz">
          <Mic />
        </Button>
      </Tip>
    ) : (
      <Button size="icon-sm" variant={mode === "note" ? "secondary" : "primary"} className={redondo} onClick={submit} disabled={Boolean(adjunto?.enviando) || (!text.trim() && !(adjunto && mode === "reply"))} aria-label="Enviar">
        <SendHorizontal />
      </Button>
    );
  const botonNota = (
            <Button
              type="button"
              size="icon-sm"
              variant={mode === "note" ? "secondary" : "ghost"}
              aria-pressed={mode === "note"}
              aria-label="Nota interna"
              title={mode === "note" ? "Nota interna activada: pulsa para volver al mensaje" : "Nota interna: solo la ve el equipo"}
              onClick={() => setMode(mode === "note" ? "reply" : "note")}
              className={mode === "note" ? "text-warning" : undefined}
            >
              <StickyNote />
            </Button>
  );

  // El clip: en el escritorio va a la izquierda del cuadro; en el celular, a la derecha, con la biblioteca y las respuestas rápidas dentro.
  const menuAdjuntar = (
  <DropdownMenu>
    <Tip content="Adjuntar">
      <DropdownTrigger asChild>
        <Button size="icon-sm" variant="ghost" disabled={Boolean(adjunto?.enviando)} aria-label="Adjuntar un archivo">
          <Paperclip />
        </Button>
      </DropdownTrigger>
    </Tip>
    <DropdownContent align="start" side="top" className="min-w-64 p-1.5">
      {(Object.keys(GRUPOS_DE_ADJUNTO) as GrupoDeAdjunto[]).map((g) => {
        const Icono = ICONO_DE_GRUPO[g];
        return (
          <DropdownItem key={g} onSelect={() => elegirDe(g)} className="gap-3 rounded-xl py-2">
            {/* Un icono de color por tipo, como en WhatsApp. */}
            <span aria-hidden className={cn("grid size-10 shrink-0 place-items-center rounded-full", COLOR_DE_GRUPO[g])}>
              <Icono className="!size-5 !text-current" />
            </span>
            <span className="flex flex-col">
              <span className="text-[14px] font-semibold">{GRUPOS_DE_ADJUNTO[g].etiqueta}</span>
              <span className="text-[11.5px] text-muted">{GRUPOS_DE_ADJUNTO[g].ayuda}</span>
            </span>
          </DropdownItem>
        );
      })}
      <DropdownItem onSelect={() => setUbicacion(true)} className="gap-3 rounded-xl py-2">
        <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
          <MapPin className="!size-5 !text-current" />
        </span>
        <span className="flex flex-col">
          <span className="text-[14px] font-semibold">Ubicación</span>
          <span className="text-[11.5px] text-muted">Tu ubicación o un lugar del mapa</span>
        </span>
      </DropdownItem>
      {enCelular ? (
        <>
          <DropdownItem onSelect={() => setBiblioteca(true)} disabled={Boolean(adjunto)} className="gap-3 rounded-xl py-2">
            <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-full bg-sky-500/15 text-sky-600 dark:text-sky-400">
              <FolderOpen className="!size-5 !text-current" />
            </span>
            <span className="flex flex-col">
              <span className="text-[14px] font-semibold">Biblioteca de archivos</span>
              <span className="text-[11.5px] text-muted">Los archivos que guardaste</span>
            </span>
          </DropdownItem>
        </>
      ) : null}
    </DropdownContent>
  </DropdownMenu>
  );

  // Respuestas rápidas: el rayo de siempre (en el celular va a la derecha del campo, como en WhatsApp Business).
  const botonRapidas = (
    <RespuestasRapidas
      nombre={firstName}
      alElegir={(q) => {
        insertar(q.content);
        void inboxService.useQuickReply(q.id);
      }}
      {...(enCelular ? { abierto: rapidas, alCambiarAbierto: setRapidas, ancla: true } : {})}
    />
  );

  // El «+» del celular, a la izquierda del campo: lo que es de enviar mensajes (plantilla de Meta y sugerencia de la IA).
  const puedeConPlantilla = conversation.window.applies && !windowClosed && conversation.send.canSend;
  const menuMas = (
    <DropdownMenu>
      <Tip content="Más para responder">
        <DropdownTrigger asChild>
          <Button size="icon-sm" variant="subtle" className="size-11 shrink-0 rounded-full" aria-label="Más para responder">
            <Plus className="!size-6" />
          </Button>
        </DropdownTrigger>
      </Tip>
      <DropdownContent align="start" side="top" className="min-w-64 p-1.5">
        {puedeConPlantilla ? (
          <DropdownItem onSelect={() => setPlantillas(true)} className="gap-3 rounded-xl py-2">
            <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-full bg-success/15 text-success">
              <FileText className="!size-5 !text-current" />
            </span>
            <span className="flex flex-col">
              <span className="text-[14px] font-semibold">Enviar una plantilla</span>
              <span className="text-[11.5px] text-muted">Plantillas aprobadas por Meta</span>
            </span>
          </DropdownItem>
        ) : null}
        <DropdownItem onSelect={suggest} className="gap-3 rounded-xl py-2">
          <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-full bg-brand/15 text-brand">
            <Sparkles className="!size-5 !text-current" />
          </span>
          <span className="flex flex-col">
            <span className="text-[14px] font-semibold">Sugerir respuesta con Redzy</span>
            <span className="text-[11.5px] text-muted">No se envía sola</span>
          </span>
        </DropdownItem>
        <DropdownItem onSelect={() => window.setTimeout(() => setRapidas(true), 60)} className="gap-3 rounded-xl py-2">
          <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-400">
            <Zap className="!size-5 !text-current" />
          </span>
          <span className="flex flex-col">
            <span className="text-[14px] font-semibold">Respuestas rápidas</span>
            <span className="text-[11.5px] text-muted">Textos que usas seguido</span>
          </span>
        </DropdownItem>
        <DropdownItem onSelect={() => setMode("note")} className="gap-3 rounded-xl py-2">
          <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-full bg-warning/15 text-warning">
            <StickyNote className="!size-5 !text-current" />
          </span>
          <span className="flex flex-col">
            <span className="text-[14px] font-semibold">Nota interna</span>
            <span className="text-[11.5px] text-muted">Solo la ve el equipo</span>
          </span>
        </DropdownItem>
      </DropdownContent>
    </DropdownMenu>
  );

  return (
    <div className="border-t border-border bg-surface">
      {/* Pestañas como las del navegador: la elegida se une al cuadro de abajo y las otras quedan hundidas en la barra. */}
      {enCelular ? null : (
      <div className="flex items-end gap-1 border-b border-border bg-surface-2 px-3 pt-2">
        {(["reply", "note"] as Mode[]).map((m) => (
          <button
            key={m}
            type="button"
            aria-pressed={mode === m}
            onClick={() => setMode(m)}
            className={cn(
              "relative inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-t-xl border border-b-0 px-3 text-[13px] whitespace-nowrap transition sm:px-4",
              mode === m
                ? cn("-mb-px z-10 font-semibold shadow-[0_-2px_6px_-3px_rgba(0,0,0,0.15)]", m === "note" ? "border-warning/50 border-t-2 border-t-warning bg-note text-warning" : "border-border border-t-2 border-t-brand bg-surface text-brand")
                : "border-transparent font-medium text-muted hover:border-border hover:bg-surface/70 hover:text-foreground",
            )}
          >
            {m === "reply" ? <SendHorizontal className="size-3.5" /> : <StickyNote className="size-3.5" />}
            {m === "reply" ? "Mensaje" : <>Nota<span className="max-sm:sr-only"> interna</span></>}
          </button>
        ))}
        <div className="mb-1 ml-auto flex items-center gap-1">
          <OcultarNotas />
          {mode === "reply" && conversation.window.applies && !windowClosed && conversation.send.canSend ? (
            <Tip content="Enviar una plantilla de Meta">
              <Button size="sm" variant="ghost" onClick={() => setPlantillas(true)} aria-label="Plantillas">
                <FileText /> <span className="hidden sm:inline">Plantillas</span>
              </Button>
            </Tip>
          ) : null}
          <Tip content="Pídele a Redzy una respuesta para este chat (no se envía sola)">
            <Button size="sm" variant="subtle" onClick={suggest} loading={pedirPropuesta.isPending} className="text-brand" aria-label={pedirPropuesta.isPending ? "Pensando…" : "Sugerir"}>
              {!pedirPropuesta.isPending ? <Sparkles /> : null} <span className={pedirPropuesta.isPending ? undefined : "hidden sm:inline"}>{pedirPropuesta.isPending ? "Pensando…" : "Sugerir"}</span>
            </Button>
          </Tip>
        </div>
      </div>
      )}

      {mode === "reply" && propuestaId && propuestaTexto ? (
        <PropuestaIa
          texto={propuestaTexto}
          puedeEscribir={puedeEscribir}
          motivoSinCaja={nuncaEscribio ? "Aún no te ha escrito: no se puede escribir texto libre. Copia la idea o envía una plantilla." : windowClosed ? "La ventana de 24 h está cerrada: no se puede escribir texto libre. Copia la idea y envía una plantilla." : "En este chat no se puede escribir ahora. Si te sirve, copia la idea."}
          enLaCaja={textos.reply === propuestaTexto}
          pensando={pedirPropuesta.isPending}
          onUsar={() => {
            setTextos((t) => ({ ...t, reply: propuestaTexto }));
            ref.current?.focus();
          }}
          onCopiar={copiarPropuesta}
          onOtra={suggest}
          onCorregir={corregir}
          corrigiendo={corregirPropuesta.isPending}
          onDescartar={() => {
            // Si la persona no la cambió, también se vacía el cuadro; si ya la editó, su texto no se toca.
            if (textos.reply === propuestaTexto) setTextos((t) => ({ ...t, reply: "" }));
            descartarPropuesta.mutate();
          }}
        />
      ) : null}

      {mode === "reply" && !conversation.send.canSend ? (
        <div className="p-3">
          <div role="alert" className="flex items-center gap-2 rounded-lg bg-surface-2 px-3 py-2 text-[13px] text-muted">
            <Lock className="size-4 shrink-0" />
            {conversation.send.reason === "BLOCKED"
              ? "Este contacto está bloqueado: no se le puede escribir. Puedes dejar una nota interna o desbloquearlo desde el menú ⋯ del chat en la lista."
              : conversation.send.reason === "CHANNEL_DISCONNECTED"
                ? "No se puede responder: la cuenta del canal está desconectada. Puedes dejar una nota interna."
                : "No se puede responder: esta persona no tiene un identificador para este canal. Puedes dejar una nota interna."}
          </div>
          {enCelular ? <div className="mt-2 flex justify-end">{botonNota}</div> : null}
        </div>
      ) : mode === "reply" && nuncaEscribio ? (
        <div className="p-3">
          <div role="status" className="mb-2.5 flex items-start gap-3 rounded-xl border border-border bg-surface-2 px-3.5 py-3 text-[13px] leading-snug max-sm:mb-2 max-sm:gap-2.5 max-sm:py-2.5">
            <MessageCircleDashed className="mt-0.5 size-5 shrink-0 text-info" />
            <p className="min-w-0">
              <strong className="block text-[14px] font-semibold">Aún no te ha escrito.</strong>
              <span className="sm:hidden">Empieza con una plantilla o un flujo.</span>
              <span className="max-sm:hidden">En este chat todavía no hay mensajes suyos. WhatsApp solo permite escribirle primero con una plantilla aprobada: envíala tú o inicia un flujo que la envíe.</span>
            </p>
          </div>
          <div className="flex gap-2 max-sm:flex-col">
            <Button size="sm" variant="primary" className="max-sm:h-11 max-sm:w-full" onClick={() => setPlantillas(true)}>
              <span aria-hidden className="grid size-5 place-items-center rounded-full bg-white">
                <ChannelIcon type="WHATSAPP" className="size-3.5" />
              </span>
              Elegir plantilla
            </Button>
            <Button size="sm" variant="secondary" className="max-sm:h-11 max-sm:w-full" onClick={() => setFlujo(true)}>
              <Workflow /> Iniciar con un flujo
            </Button>
          </div>
          {enCelular ? <div className="mt-2 flex justify-end [&_button]:size-11">{botonNota}</div> : null}
        </div>
      ) : mode === "reply" && windowClosed ? (
        <div className="p-3">
          <div role="status" className="mb-2.5 flex items-start gap-3 rounded-xl border border-amber-300/70 bg-amber-50 px-3.5 py-3 max-sm:mb-2 max-sm:gap-2.5 max-sm:py-2.5 text-[13px] leading-snug text-amber-950 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-100">
            <Clock className="mt-0.5 size-5 shrink-0 text-amber-600 dark:text-amber-400" />
            <p className="min-w-0">
              <strong className="block text-[14px] font-semibold">La ventana de 24 horas está cerrada.</strong>
              <span className="sm:hidden">Solo puedes escribirle con una plantilla aprobada.</span>
              <span className="max-sm:hidden">WhatsApp solo permite texto libre dentro de las 24 horas siguientes al último mensaje del cliente. Para retomar la conversación, espera a que el cliente responda o envía una plantilla aprobada.</span>
            </p>
          </div>
          <Button size="sm" variant="primary" className="max-sm:h-11 max-sm:w-full" onClick={() => setPlantillas(true)}>
            <span aria-hidden className="grid size-5 place-items-center rounded-full bg-white">
              <ChannelIcon type="WHATSAPP" className="size-3.5" />
            </span>
            Elegir plantilla
          </Button>
          {enCelular ? <div className="mt-2 flex justify-end [&_button]:size-11">{botonNota}</div> : null}
        </div>
      ) : (
        <div className="relative p-3 pt-2">
          {matches.length ? (
            <div className="absolute right-3 bottom-full left-3 mb-1 overflow-hidden rounded-xl border border-border bg-surface shadow-pop">
              {matches.map((q, i) => (
                <button
                  key={q.id}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    applyQuick(i);
                  }}
                  className={cn("block w-full px-3 py-2 text-left", i === quickIndex && "bg-surface-2")}
                >
                  <span className="text-[13px] font-semibold text-brand">/{q.shortcut}</span>
                  <span className="ml-2 line-clamp-1 text-[13px] text-muted">{q.content}</span>
                </button>
              ))}
            </div>
          ) : null}
          {mode === "reply" && adjunto ? (
            <div className="mb-2 flex items-center gap-3 rounded-lg border border-border bg-surface-2 px-3 py-2" data-testid="adjunto-pendiente">
              {adjunto.vista ? (
                // eslint-disable-next-line @next/next/no-img-element -- vista previa local (enlace temporal del navegador), no una imagen del sitio
                <img src={adjunto.vista} alt="" className="size-12 shrink-0 rounded-md object-cover" />
              ) : (
                <span className="inline-flex size-12 shrink-0 items-center justify-center rounded-md bg-surface text-muted">
                  {adjunto.clase === "VIDEO" ? <Film className="size-5" /> : adjunto.clase === "AUDIO" ? <Music className="size-5" /> : <FileText className="size-5" />}
                </span>
              )}
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] font-medium">{adjunto.file.name}</p>
                <p className="text-[11.5px] text-muted">
                  {tamanoLegible(adjunto.file.size)}
                  {adjunto.enviando ? ` · Enviando ${Math.round(adjunto.progreso * 100)}%` : ""}
                </p>
                {adjunto.enviando ? (
                  <div role="progressbar" aria-label="Avance del envío" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(adjunto.progreso * 100)} className="mt-1 h-1.5 overflow-hidden rounded-full bg-border">
                    <div className="h-full bg-brand transition-[width]" style={{ width: `${Math.round(adjunto.progreso * 100)}%` }} />
                  </div>
                ) : null}
              </div>
              <button type="button" aria-label={adjunto.enviando ? "Cancelar el envío" : "Quitar el archivo"} disabled={adjunto.enviando && adjunto.progreso >= 1} onClick={quitarAdjunto} className="inline-flex size-7 shrink-0 items-center justify-center rounded-full text-muted hover:bg-surface hover:text-foreground">
                <X className="size-4" />
              </button>
            </div>
          ) : null}
          {mode === "reply" && cita ? (
            <div className="mb-2 flex items-start gap-2 rounded-lg border-l-4 border-brand/60 bg-surface-2 px-3 py-1.5 text-[12.5px]">
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-semibold text-brand">Respondiendo a {cita.direction === "INBOUND" ? "la persona" : "un mensaje del equipo"}</p>
                <p className="line-clamp-2 break-words text-muted">{cita.body ?? textoDeCita(cita)}</p>
              </div>
              <button type="button" aria-label="Quitar la cita" onClick={onQuitarCita} className="inline-flex size-6 shrink-0 items-center justify-center rounded-full text-muted hover:bg-surface hover:text-foreground">
                <X className="size-4" />
              </button>
            </div>
          ) : null}
          {/* Celular, en una nota: una franja lo deja claro y vuelve al mensaje de un toque. */}
          {enCelular && mode === "note" ? (
            <div role="status" className="mb-2 flex items-center gap-2 rounded-xl border border-warning/40 bg-warning/10 py-1.5 pr-1.5 pl-3 text-[12.5px] text-warning">
              <StickyNote className="size-4 shrink-0" />
              <span className="min-w-0 flex-1 font-medium">Nota interna · solo la ve el equipo</span>
              <Button type="button" size="sm" variant="secondary" onClick={() => setMode("reply")}>
                Volver al mensaje
              </Button>
            </div>
          ) : null}
          <input
            ref={selector}
            type="file"
            accept={ACEPTA_ARCHIVOS}
            className="hidden"
            data-testid="selector-de-adjunto"
            aria-label="Elegir un archivo"
            tabIndex={-1}
            onChange={(e) => {
              elegirArchivo(e.target.files?.[0]);
              // Así se puede elegir el mismo archivo otra vez después de quitarlo.
              e.target.value = "";
            }}
          />
          {mode === "reply" && grabadora.estado !== "inactiva" ? (
            <PanelDeVoz conversationId={conversation.id} grabadora={grabadora} onEnviada={() => onQuitarCita?.()} />
          ) : (
          <div className="flex items-end gap-2">
          {enCelular && mode === "reply" ? menuMas : null}
          <div className={cn("flex items-end border transition focus-within:ring-4", "min-w-0 flex-1", enCelular ? "gap-1 rounded-3xl px-2 py-[5px]" : "gap-2 rounded-xl px-3 py-2", mode === "note" ? "border-note-border bg-note/50 focus-within:ring-warning/15" : "border-border bg-surface-2/60 focus-within:border-brand/40 focus-within:ring-ring/25")}>
            {mode === "reply" ? (
              <div className="flex shrink-0 items-center">
                <EmojiPicker alElegir={insertar} ranura={ranuraDelPanel} stickers={{ conversationId: conversation.id, puedeEnviar: conversation.send.canSend && !windowClosed }} />
                {enCelular ? null : menuAdjuntar}
                {enCelular ? null : (
                <Tip content="Biblioteca de archivos">
                  <Button size="icon-sm" variant="ghost" onClick={() => setBiblioteca(true)} disabled={Boolean(adjunto)} aria-label="Biblioteca de archivos">
                    <FolderOpen />
                  </Button>
                </Tip>
                )}
                {botonRapidas}
              </div>
            ) : (
              <div className="flex shrink-0 items-center">
                <EmojiPicker alElegir={insertar} ranura={ranuraDelPanel} />
              </div>
            )}
            <textarea
              ref={ref}
              value={text}
              rows={1}
              onChange={(e) => {
                setText(e.target.value);
                setQuickIndex(0);
                // Solo cuando se escribe una respuesta al cliente (no una nota interna).
                if (mode === "reply" && e.target.value) anunciarEscribiendo(conversation.id);
              }}
              onKeyDown={(e) => {
                if (matches.length) {
                  if (e.key === "ArrowDown") return (e.preventDefault(), setQuickIndex((i) => Math.min(i + 1, matches.length - 1)));
                  if (e.key === "ArrowUp") return (e.preventDefault(), setQuickIndex((i) => Math.max(i - 1, 0)));
                  if (e.key === "Enter" || e.key === "Tab") return (e.preventDefault(), applyQuick(quickIndex));
                }
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  submit();
                }
              }}
              placeholder={mode === "note" ? (enCelular ? "Nota visible solo para el equipo" : "Nota visible solo para el equipo…") : enCelular ? "Escribe un mensaje" : "Escribe un mensaje · «/» para respuestas rápidas"}
              className="max-h-44 min-h-6 min-w-0 flex-1 resize-none bg-transparent text-[14px] leading-6 outline-none max-sm:my-1 placeholder:text-muted max-sm:[&::placeholder]:overflow-hidden max-sm:[&::placeholder]:text-ellipsis max-sm:[&::placeholder]:whitespace-nowrap"
            />
            {/* En el celular, a la derecha del cuadro: el clip (con la biblioteca). Respuestas rápidas y nota interna van en el «+». */}
            {enCelular && mode === "reply" ? menuAdjuntar : null}
            {/* La nota interna se elige desde el «+»; mientras está activa, este botón (encendido) sirve para volver al mensaje. */}
            {enCelular && mode === "note" ? botonNota : null}
          </div>
          {/* Como en WhatsApp, en todas las pantallas: el micrófono (o «Enviar») es un botón redondo y rojo aparte, a la derecha del campo. */}
          {botonVozOEnviar}
          </div>
          )}
          <p className="mt-1.5 px-1 text-[11px] text-muted max-sm:hidden">Enter para enviar · Shift + Enter para nueva línea</p>
        </div>
      )}
      <BibliotecaDeArchivos
        conversationId={conversation.id}
        open={biblioteca}
        onOpenChange={setBiblioteca}
        texto={textos.reply}
        puedeEnviar={conversation.send.canSend && !windowClosed}
        onEnviado={(conPie) => {
          if (conPie) setTextos((t) => ({ ...t, reply: "" }));
          onQuitarCita?.();
        }}
      />
      <EnviarUbicacion conversationId={conversation.id} open={ubicacion} onOpenChange={setUbicacion} puedeEnviar={conversation.send.canSend && !windowClosed} />
      <SelectorPlantillas conversationId={conversation.id} firstName={firstName} open={plantillas} onOpenChange={setPlantillas} />
      <IniciarFlujo conversationId={conversation.id} open={flujo} onOpenChange={setFlujo} />
      <div ref={setRanuraDelPanel} />
    </div>
  );
}
