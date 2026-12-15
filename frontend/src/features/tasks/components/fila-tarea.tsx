"use client";

import { useRef, useState, type PointerEvent, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation } from "@tanstack/react-query";
import { format, isSameDay } from "date-fns";
import { toast } from "sonner";
import { es } from "date-fns/locale";
import { Check, ChevronDown, CircleX, Clock, Ellipsis, Flag, History, MessageCircle, NotebookPen, Pencil, Pin, PinOff, Repeat2, RotateCcw, Timer, Sparkles, StickyNote } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Avatar } from "@/components/ui/primitives";
import { DropdownContent, DropdownItem, DropdownMenu, DropdownTrigger } from "@/components/ui/overlays";
import { contactsService } from "@/features/contacts/api/contacts.service";
import { ChannelIcon } from "@/features/inbox/components/channel-icon";
import { cn } from "@/lib/utils";
import { COLOR_EQUIPO, COLOR_PRIORIDAD, COLUMNAS, ESTADOS, EQUIPOS, PRIORIDADES, REPETICIONES, TIPOS, equipoDe, estadoDe, tipoDe } from "../agenda";
import { useTaskMutations } from "../hooks/use-tasks";
import type { Task, TaskPriority } from "../types";
import { DescartarDialog, HistorialDialog, ResultadoDialog } from "./cierre-dialogos";

/** Una pastilla de color; si trae opciones, al tocarla se cambia ahí mismo. */
function Etiqueta<T extends string>({ nombre, texto, color, icono, sinFondo, opciones, onElegir }: { nombre: string; texto: string; color: string; icono?: ReactNode; sinFondo?: boolean; opciones?: { valor: T; texto: string; color: string }[]; onElegir?: (v: T) => void }) {
  const estilo = { color: `color-mix(in oklab, ${color} 70%, var(--foreground))`, background: sinFondo ? undefined : `color-mix(in oklab, ${color} 18%, var(--surface))` };
  const clase = cn("inline-flex items-center gap-1 rounded-md py-1 text-[11.5px] font-bold whitespace-nowrap", sinFondo ? "px-0" : "px-2");
  if (!opciones)
    return (
      <span className={clase} style={estilo}>
        {icono}
        {texto}
      </span>
    );
  return (
    <DropdownMenu>
      <DropdownTrigger asChild>
        <button type="button" className={cn(clase, "transition hover:brightness-95")} style={estilo} aria-label={`${nombre}: ${texto}. Cambiar`} title={`Cambiar ${nombre.toLowerCase()}`}>
          {icono}
          {texto}
          <ChevronDown className="size-3 opacity-60" aria-hidden />
        </button>
      </DropdownTrigger>
      <DropdownContent align="start">
        {opciones.map((o) => (
          <DropdownItem key={o.valor} onSelect={() => onElegir?.(o.valor)}>
            <span className="size-2 rounded-full" style={{ background: o.color }} aria-hidden /> {o.texto}
          </DropdownItem>
        ))}
      </DropdownContent>
    </DropdownMenu>
  );
}

const Nueva = () => <span className="ml-1.5 inline-block rounded-full border border-success px-1.5 align-middle text-[10px] leading-4 font-bold text-success uppercase">Nueva</span>;

/** Cuánto hay que arrastrar la tarjeta con el dedo para que cuente. */
const UMBRAL = 90;

/** Una tarea de la agenda: una tarjeta con el color suave de su tipo y la hora dentro. */
export function FilaTarea({ t, ahora, responsable, fotoResponsable, onEdit, puedeChatear, puedeRecuperar, sinDeslizar, orden = 0, esAsesor, apruebaDescartes, onHecha, elegida, onElegir }: { /** El asesor pide el descarte; el gerente lo aprueba o no. */ esAsesor?: boolean; apruebaDescartes?: boolean; /** Se llama cuando quedó guardada como hecha. */ onHecha?: (t: Task) => void; /** En modo selección: si está marcada y cómo marcarla. */ elegida?: boolean; onElegir?: () => void; /** Puesto en la lista: las tarjetas entran una tras otra. */ orden?: number; /** En el tablero el dedo arrastra entre columnas, no desliza. */ sinDeslizar?: boolean; puedeRecuperar?: boolean; t: Task; ahora: Date; responsable?: string; fotoResponsable?: string | null; /** Sin esto (observador o tarea cerrada) no se ofrece cambiarla. */ onEdit?: () => void; puedeChatear?: boolean }) {
  const { complete, update, reopen, keep } = useTaskMutations();
  const [historial, setHistorial] = useState(false);
  const [anotando, setAnotando] = useState(false);
  /** Descartada: se desvanece antes de irse. */
  const [yendose, setYendose] = useState(false);
  const router = useRouter();
  const [descartando, setDescartando] = useState(false);
  // Sin conversación todavía, se abre una vacía con el contacto (como el botón «Chat» de su ficha).
  const abrirChat = useMutation({
    mutationFn: () => contactsService.openChat(t.person!.id),
    onSuccess: ({ conversationId }) => router.push(`/bandeja/${conversationId}`),
    onError: (e) => toast.error(e instanceof Error ? e.message : "No se pudo abrir el chat"),
  });
  const abierta = t.status === "OPEN";
  const atrasada = abierta && new Date(t.dueAt) < ahora;
  const tipo = TIPOS[tipoDe(t)];
  const Icono = tipo.icono;
  const [cerrando, setCerrando] = useState(false);
  const [notaAbierta, setNotaAbierta] = useState(false);
  /** Primero se ve que quedó hecha (el chulo salta y la fila se va) y después se guarda. */
  function marcar() {
    setCerrando(true);
    const quieto = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setTimeout(() => complete.mutateAsync({ id: t.id }).then(() => onHecha?.(t), () => setCerrando(false)), quieto ? 0 : 750);
  }
  function descartar(reason: string) {
    setDescartando(false);
    const guardar = () => complete.mutate({ id: t.id, status: "DISMISSED", reason }, { onError: () => setYendose(false) });
    // Al asesor la tarjeta se le queda (espera aprobación), así que no se va.
    if (esAsesor || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return guardar();
    setYendose(true);
    setTimeout(guardar, 450);
  }
  const minutos = Math.ceil((new Date(t.dueAt).getTime() - ahora.getTime()) / 60_000);
  const porVencer = abierta && minutos > 0 && minutos <= 60;

  // Con el dedo: a la derecha queda hecha, a la izquierda se pregunta si descartarla.
  const inicio = useRef<{ x: number; y: number } | null>(null);
  const arrastrado = useRef(false);
  const [dx, setDx] = useState(0);
  const deslizable = abierta && !!onEdit && !cerrando && !sinDeslizar && !onElegir;
  const alTocar = (e: PointerEvent) => {
    arrastrado.current = false;
    if (deslizable && e.pointerType === "touch") inicio.current = { x: e.clientX, y: e.clientY };
  };
  const alMover = (e: PointerEvent) => {
    if (!inicio.current) return;
    const x = e.clientX - inicio.current.x;
    if (!arrastrado.current && (Math.abs(x) < 12 || Math.abs(x) < Math.abs(e.clientY - inicio.current.y))) return;
    arrastrado.current = true;
    setDx(Math.max(-140, Math.min(140, x)));
  };
  const alSoltar = (e: PointerEvent) => {
    if (inicio.current && arrastrado.current && e.type === "pointerup") {
      const x = e.clientX - inicio.current.x;
      if (x >= UMBRAL) marcar();
      else if (x <= -UMBRAL) setDescartando(true);
    }
    inicio.current = null;
    setDx(0);
  };
  const reciente = !!t.createdAt && ahora.getTime() - new Date(t.createdAt).getTime() < 3_600_000;
  const nivel: TaskPriority = t.priority ?? "MEDIA";
  const estadoActual = ESTADOS[estadoDe(t, ahora)];
  const estado = <Etiqueta nombre="Estado" texto={estadoActual.texto} color={estadoActual.color} />;
  const prioridad = (
    <Etiqueta
      nombre="Prioridad"
      sinFondo
      texto={PRIORIDADES[nivel]}
      color={COLOR_PRIORIDAD[nivel]}
      icono={<Flag className="size-3" aria-hidden />}
      opciones={onEdit ? (Object.keys(PRIORIDADES) as TaskPriority[]).map((k) => ({ valor: k, texto: PRIORIDADES[k], color: COLOR_PRIORIDAD[k] })) : undefined}
      onElegir={(priority) => update.mutate({ id: t.id, priority })}
    />
  );
  const fin = new Date(t.dueAt);
  // Lo arrastrado de otro día lleva también la fecha: sin ella, la hora engaña.
  const hora = (
    <span className={cn("inline-flex items-center gap-1.5 text-[13px] font-semibold whitespace-nowrap tabular-nums", atrasada ? "text-danger" : "text-muted")}>
      <Clock className="size-3.5 shrink-0" aria-hidden />
      {atrasada && !isSameDay(fin, ahora) ? `${format(fin, "d MMM", { locale: es })} · ` : ""}
      {format(fin, "HH:mm")}
    </span>
  );

  // Editar, descartar e ir al chat, siempre a la vista. Lo cerrado solo conserva el chat.
  const conChat = !!t.conversationId || (!!t.person && puedeChatear);
  const acciones = (
    <div className="flex items-center justify-center gap-0.5">
      {onEdit ? (
        <>
          <Button size="icon-sm" variant="ghost" onClick={onEdit} aria-label="Editar" title="Editar">
            <Pencil />
          </Button>
          <Button size="icon-sm" variant="ghost" onClick={() => setDescartando(true)} aria-label="Descartar" title="Descartar" className="hover:text-danger">
            <CircleX />
          </Button>
        </>
      ) : null}
      {!abierta && puedeRecuperar ? (
        <Button size="icon-sm" variant="ghost" disabled={reopen.isPending} onClick={() => reopen.mutate(t.id)} aria-label="Recuperar" title="Recuperar: vuelve a pendientes">
          <RotateCcw />
        </Button>
      ) : null}
      {onEdit || puedeRecuperar || (t.history?.length ?? 0) > 0 ? (
        <DropdownMenu>
          <DropdownTrigger asChild>
            <Button size="icon-sm" variant="ghost" aria-label="Más opciones" title="Más opciones">
              <Ellipsis />
            </Button>
          </DropdownTrigger>
          <DropdownContent align="end">
            {onEdit ? (
              <DropdownItem onSelect={() => update.mutate({ id: t.id, pinned: !t.pinned })}>
                {t.pinned ? <PinOff className="size-4" aria-hidden /> : <Pin className="size-4" aria-hidden />} {t.pinned ? "Quitar de arriba" : "Fijar arriba"}
              </DropdownItem>
            ) : null}
            {t.status === "DONE" && puedeRecuperar ? (
              <DropdownItem onSelect={() => setAnotando(true)}>
                <NotebookPen className="size-4" aria-hidden /> {t.outcome ? "Cambiar resultado" : "Anotar resultado"}
              </DropdownItem>
            ) : null}
            <DropdownItem onSelect={() => setHistorial(true)}>
              <History className="size-4" aria-hidden /> Historial
            </DropdownItem>
          </DropdownContent>
        </DropdownMenu>
      ) : null}
      <Button size="icon-sm" variant="ghost" disabled={!conChat || abrirChat.isPending} onClick={() => (t.conversationId ? router.push(`/bandeja/${t.conversationId}`) : abrirChat.mutate())} aria-label="Ir al chat" title={conChat ? "Ir al chat" : "Esta tarea no tiene contacto"}>
        <MessageCircle />
      </Button>
    </div>
  );
  const asignado = (
    <span title={responsable ? `Asignado: ${responsable}` : undefined} className="flex justify-center">
      <Avatar name={responsable} src={fotoResponsable} size={30} />
    </span>
  );

  return (
    <li className={cn("animate-[aparece_0.4s_ease-out_backwards] transition-all delay-[400ms] duration-300 motion-reduce:animate-none motion-reduce:transition-none", cerrando && "translate-x-6 opacity-0", yendose && "scale-90 opacity-0 blur-sm delay-0 duration-[450ms]")} style={{ animationDelay: `${Math.min(orden, 8) * 60}ms` }}>
      <div className="relative">
      {dx ? (
        <div aria-hidden className={cn("absolute inset-0 flex items-center rounded-2xl px-4 text-[13px] font-bold text-white", dx > 0 ? "justify-start bg-success" : "justify-end bg-danger")}>
          {dx > 0 ? "✓ Hecha" : "✕ Descartar"}
        </div>
      ) : null}
      <div
        onPointerDown={alTocar}
        onPointerMove={alMover}
        onPointerUp={alSoltar}
        onPointerCancel={alSoltar}
        onClickCapture={(e) => {
          // Soltar después de arrastrar no cuenta como toque.
          if (arrastrado.current) {
            e.preventDefault();
            e.stopPropagation();
            arrastrado.current = false;
          }
        }}
        className={cn("flex flex-wrap items-center gap-2 rounded-2xl border border-l-4 border-border px-3 py-3 transition [--tinte:6%] hover:shadow-card sm:gap-3 dark:border-white/15 dark:[--tinte:14%] dark:hover:border-white/30", COLUMNAS)} style={{ ...(abierta ? { background: `color-mix(in oklab, ${tipo.color} var(--tinte), var(--surface))`, borderLeftColor: tipo.color } : { background: "var(--surface)" }), transform: dx ? `translateX(${dx}px)` : undefined, position: "relative", touchAction: deslizable ? "pan-y" : undefined }}>
        {onElegir ? (
          <input type="checkbox" checked={!!elegida} onChange={onElegir} aria-label={`Seleccionar «${t.title}»`} className="size-5 shrink-0 self-start accent-[var(--brand)] @[46rem]:self-center" />
        ) : (
        <button
          type="button"
          onClick={marcar}
          disabled={!abierta || !onEdit || cerrando}
          className={cn("grid size-6 shrink-0 place-items-center self-start rounded-full border-2 transition duration-300 @[46rem]:self-center", cerrando && "scale-125", t.status === "DONE" || cerrando ? "border-success bg-success text-white" : "border-border-input bg-surface text-transparent enabled:hover:border-success enabled:hover:text-success")}
          aria-label="Marcar hecho"
          title={abierta && onEdit ? "Marcar como hecha" : undefined}
        >
          <Check className="size-3.5" strokeWidth={3} />
        </button>
        )}
        <div className="min-w-0 flex-1">
          {t.pinned && abierta ? (
            <span className="mb-0.5 inline-flex items-center gap-1 text-[11px] font-bold text-brand">
              <Pin className="size-3 fill-current" aria-hidden /> Fijada
            </span>
          ) : null}
          {onEdit ? (
            <button type="button" onClick={onEdit} className="block max-w-full text-left text-[14.5px] font-semibold hover:text-brand">
              {/* Al marcarla, la raya la va tachando de izquierda a derecha. */}
              <span data-tachando={cerrando || undefined} className={cn("bg-[linear-gradient(currentColor,currentColor)] bg-[position:0_55%] bg-no-repeat transition-[background-size] duration-500 ease-out motion-reduce:transition-none", cerrando ? "bg-[length:100%_2px]" : "bg-[length:0%_2px]")}>{t.title}</span>
              {reciente ? <Nueva /> : null}
            </button>
          ) : (
            <p className={cn("text-[14.5px] font-semibold", !abierta && "text-muted line-through")}>
              {t.title}
              {abierta && reciente ? <Nueva /> : null}
            </p>
          )}
          {t.notes ? (
            <button type="button" onClick={() => setNotaAbierta((v) => !v)} aria-expanded={notaAbierta} title={notaAbierta ? "Recoger la nota" : "Ver la nota completa"} className="mt-0.5 flex w-full min-w-0 items-start gap-1 text-left text-[12px] text-muted hover:text-foreground">
              <StickyNote className="mt-0.5 size-3 shrink-0" aria-label="Nota" />
              <span className={cn("min-w-0", notaAbierta ? "whitespace-pre-wrap break-words" : "truncate")}>{t.notes}</span>
            </button>
          ) : null}
          {t.outcome ? <p className="mt-0.5 text-[12px] font-medium text-success">Resultado: {t.outcome}</p> : null}
          {t.status === "DISMISSED" && t.discardReason ? <p className="mt-0.5 text-[12px] text-muted">Motivo: {t.discardReason}</p> : null}
          {abierta && t.discardRequestedAt ? (
            <div className="mt-1 flex flex-wrap items-center gap-2 text-[12px]">
              <span className="rounded-full border border-warning px-2 py-px font-bold" style={{ color: "color-mix(in oklab, var(--warning) 70%, var(--foreground))" }}>
                Descarte por aprobar{t.discardReason ? `: ${t.discardReason}` : ""}
              </span>
              {apruebaDescartes ? (
                <>
                  <Button size="sm" variant="danger" disabled={complete.isPending} onClick={() => complete.mutate({ id: t.id, status: "DISMISSED" })}>
                    Aprobar
                  </Button>
                  <Button size="sm" variant="secondary" disabled={keep.isPending} onClick={() => keep.mutate(t.id)}>
                    Rechazar
                  </Button>
                </>
              ) : null}
            </div>
          ) : null}
          <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-muted">
            {porVencer ? (
              <span className="inline-flex animate-pulse items-center gap-1 rounded-full bg-brand px-2 py-px text-[11px] font-bold text-white motion-reduce:animate-none">
                <Timer className="size-3" aria-hidden /> en {minutos} min
              </span>
            ) : null}
            <span className="inline-flex items-center gap-1 font-medium" style={abierta ? { color: `color-mix(in oklab, ${tipo.color} 75%, var(--foreground))` } : undefined}>
              <Icono className="size-3" aria-hidden /> {tipo.texto}
            </span>
            {t.person ? (
              <Link href={`/contactos/${t.person.id}?volver=%2Fseguimientos`} className="inline-flex min-w-0 items-center gap-1 text-foreground/80 hover:text-brand hover:underline">
                {t.person.canal ? <ChannelIcon type={t.person.canal} className="size-3.5 shrink-0" /> : null}
                <span className="truncate">{t.person.name ?? "Sin nombre"}</span>
              </Link>
            ) : null}
            <span className="rounded-full border px-2 py-px text-[11px] font-semibold" style={{ borderColor: COLOR_EQUIPO[equipoDe(t)], color: `color-mix(in oklab, ${COLOR_EQUIPO[equipoDe(t)]} 80%, var(--foreground))` }}>
              {EQUIPOS[equipoDe(t)]}
            </span>
            {t.repeat ? (
              <span className="inline-flex items-center gap-0.5">
                <Repeat2 className="size-3" aria-hidden /> {REPETICIONES[t.repeat]}
              </span>
            ) : null}
            {t.suggestedByAi ? (
              <span className="inline-flex items-center gap-0.5 text-brand">
                <Sparkles className="size-3" /> Redzy
              </span>
            ) : null}
          </p>
        </div>
        <div className="hidden @[46rem]:flex @[46rem]:justify-center">{estado}</div>
        <div className="hidden @[46rem]:flex @[46rem]:justify-center">{prioridad}</div>
        <div className="hidden @[46rem]:flex @[46rem]:justify-center">{hora}</div>
        <div className="hidden @[46rem]:block">{asignado}</div>
        <div className="hidden @[46rem]:block">{acciones}</div>
        {/* Sin ancho para columnas, el estado, la prioridad, la hora y los botones van en una línea abajo. */}
        <div className="flex basis-full flex-wrap items-center gap-2 @[46rem]:hidden">
          {estado}
          {prioridad}
          {hora}
          <span className="ml-auto">{acciones}</span>
        </div>
      </div>
      </div>
      {descartando ? (
        <DescartarDialog
          titulo="¿Descartar esta tarea?"
          texto={esAsesor ? `«${t.title}» sigue pendiente hasta que el gerente lo apruebe.` : `«${t.title}» pasará a «Descartadas»${t.repeat ? " y dejará de repetirse" : ""}. Si fue un error, la puedes recuperar desde ahí.`}
          pide={esAsesor}
          onClose={() => setDescartando(false)}
          onConfirmar={descartar}
        />
      ) : null}
      {historial ? <HistorialDialog t={t} onClose={() => setHistorial(false)} /> : null}
      {anotando ? <ResultadoDialog t={t} onClose={() => setAnotando(false)} /> : null}
    </li>
  );
}
