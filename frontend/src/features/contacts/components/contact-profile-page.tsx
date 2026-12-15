"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { useState } from "react";
import { Activity, AlertTriangle, ArrowLeft, AtSign, CreditCard, History, Paperclip, User, CalendarClock, Fingerprint, Mail, Maximize2, MessageCircle, Phone, Radio, Star, StickyNote, Trophy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useRaya } from "./raya-pestana";
import { Avatar, Badge, Card, CardHeader, Skeleton } from "@/components/ui/primitives";
import { PageContainer } from "@/components/layout/page-header";
import { useActiveAccount } from "@/features/auth/store/session.store";
import { ChannelIcon } from "@/features/inbox/components/channel-icon";
import { formatPhone, fullDate, timeAgo } from "@/lib/format";
import { cn } from "@/lib/utils";
import { citaDelCliente } from "../cita";
import { contactsService } from "../api/contacts.service";
import { useBilling } from "../hooks/use-billing";
import { useContactMutations, useContactProfile, useContactStats } from "../hooks/use-contacts";
import { formatMoney as dinero } from "@/lib/format";
import { IDENTIFIER_LABEL, SOURCE_LABEL, type PersonCall } from "../types";
import { AgendaDialog, SeguimientosCard } from "./agenda";
import { AsignadosCelda } from "./asignados-celda";
import { EtiquetasMas } from "./etiquetas-mas";
import { EtiquetasAnimadas } from "./etiquetas-animadas";
import { PagosCobros, frase } from "./pagos-cobros";
import { RegistroCambios } from "./registro-cambios";
import { ResumenIA } from "./resumen-ia";
import { EmbudoContacto } from "./embudo-contacto";
import { DatosAdicionales } from "./datos-adicionales";
import { FuentesCampanas } from "./fuentes-campanas";
import { LlamadasCard, RegistroLlamadaDialog } from "./llamadas";
import { LlamadasDeWhatsapp } from "@/features/calls";
import { ArchivosPorTipo } from "./medios-archivos";
import { MensajesDestacados } from "./mensajes-destacados";
import { Observaciones } from "./observaciones";
import { OrigenIcono } from "./origen-icono";

type PestanaHoja = "resumen" | "actividad" | "pagos" | "archivos" | "cambios";
const PESTANAS: { id: PestanaHoja; nombre: string; icono: typeof User }[] = [
  { id: "resumen", nombre: "Resumen", icono: User },
  { id: "actividad", nombre: "Actividad", icono: Activity },
  { id: "pagos", nombre: "Pagos", icono: CreditCard },
  { id: "archivos", nombre: "Archivos", icono: Paperclip },
  { id: "cambios", nombre: "Cambios", icono: History },
];

const TIMELINE_ICON = {
  conversation: MessageCircle,
  opportunity: Trophy,
  task: CalendarClock,
  note: StickyNote,
  identity: Fingerprint,
  call: Phone,
};

/**
 * Si se llegó desde el embudo, la flecha de arriba regresa al embudo (con sus filtros) y no a Contactos.
 * Solo se acepta una dirección interna (empieza con una sola «/»): nunca una que lleve a otro sitio.
 */
function useDestinoDeVuelta(): { href: string; nombre: string } | null {
  const volver = useSearchParams().get("volver");
  if (!volver || !volver.startsWith("/") || volver.startsWith("//") || volver.startsWith("/\\")) return null;
  return { href: volver, nombre: volver.startsWith("/pipeline") ? "Embudo de ventas" : volver.startsWith("/bandeja") ? "Bandeja" : "Volver" };
}

/** Contenedor: la página completa o el panel lateral (en ambos, las columnas se acomodan según el ancho disponible, no el de la pantalla). */
function Shell({ variant, className, children }: { variant: "page" | "panel"; className?: string; children: React.ReactNode }) {
  return variant === "panel" ? <div className={cn("@container p-5 pt-14 sm:p-8 sm:pt-14", className)}>{children}</div> : <PageContainer className={cn("@container", className)}>{children}</PageContainer>;
}

/** Hoja de vida: todo lo que la plataforma sabe de la persona en una sola página. */
export function ContactProfilePage({ personId, variant = "page", onChat, canalId, hrefPaginaCompleta }: { personId: string; /** A dónde lleva «Abrir en página completa» (por ejemplo, con la vuelta marcada al embudo). */ hrefPaginaCompleta?: string; /** Embudo de un número: el chat que se abre es el de ese número. */ canalId?: string; /** `panel`: dentro del panel lateral de la lista (sin barra de regreso). */ variant?: "page" | "panel"; /** Si se da, el botón «Chat» abre el chat al lado en vez de ir a la Bandeja. */ onChat?: (conversationId: string) => void }) {
  const account = useActiveAccount();
  const volver = useDestinoDeVuelta();
  const { data, isPending } = useContactProfile(personId);
  const [filter, setFilter] = useState<string>("all");
  const [pestana, setPestana] = useState<PestanaHoja>("resumen");
  const { lista: listaPestanas, raya } = useRaya();
  const [agendando, setAgendando] = useState(false);
  const [registrando, setRegistrando] = useState(false);
  const [llamadaAbierta, setLlamadaAbierta] = useState<PersonCall | null>(null);
  const [ahora] = useState(() => Date.now());
  const mutaciones = useContactMutations(personId);
  const router = useRouter();
  // «Chat» siempre está: si el contacto todavía no tiene conversación, se deja una vacía y se abre.
  const abrirChat = useMutation({
    mutationFn: () => contactsService.openChat(personId, canalId),
    onSuccess: ({ conversationId }) => (onChat ? onChat(conversationId) : router.push(`/bandeja/${conversationId}`)),
    onError: (e) => toast.error(e instanceof Error ? e.message : "No se pudo abrir el chat"),
  });
  const { data: lineas } = useContactStats("");
  const { data: cobros } = useBilling(personId);

  if (isPending || !data) {
    return (
      <Shell variant={variant} className="space-y-4">
        <Skeleton className="h-28 rounded-2xl" />
        <div className="grid gap-4 @3xl:grid-cols-3">
          <Skeleton className="h-64 rounded-2xl" />
          <Skeleton className="h-64 rounded-2xl @3xl:col-span-2" />
        </div>
      </Shell>
    );
  }

  const { person, conversations, timeline } = data;
  const lineaCarga = person.lineId ? lineas?.channels.find((c) => c.id === person.lineId) : undefined;
  const puedeEditar = account?.role !== "VIEWER";
  const telefono = person.identifiers.find((i) => i.type === "PHONE" && !i.retiredAt)?.value;
  // En WhatsApp el nombre lo pone la persona en su perfil, y su identificador de usuario (BSUID) es su «@id».
  const tieneWhatsApp = conversations.some((c) => c.channel.type === "WHATSAPP");
  const idWhatsApp = person.identifiers.find((i) => i.type === "BSUID" && !i.retiredAt)?.value;
  const lastConversation = conversations[0];

  const urgente = (cobros?.plans ?? []).filter((x) => x.active && x.state !== "PAID_UP").sort((a, b) => a.daysToDue - b.daysToDue);
  const debe = Object.entries(cobros?.pending ?? {});
  const avisoCobro = urgente.length
    ? { vencido: urgente[0].state === "OVERDUE" || urgente[0].state === "DUE_TODAY", texto: debe.length ? `Pago pendiente: ${debe.map(([c, v]) => dinero(v, c)).join(" + ")} · ${urgente[0].name}: ${frase(urgente[0]).toLowerCase()}` : `${urgente[0].name}: ${frase(urgente[0]).toLowerCase()}` }
    : null;

  return (
    <Shell variant={variant} className="cascada space-y-5">
      {variant === "panel" ? (
        <Link href={hrefPaginaCompleta ?? `/contactos/${personId}`} className="inline-flex items-center gap-1 text-sm text-muted hover:text-foreground">
          <Maximize2 className="size-3.5" /> Abrir en página completa
        </Link>
      ) : (
        <Link href={volver?.href ?? "/contactos"} className="inline-flex items-center gap-1 text-sm text-muted hover:text-foreground">
          <ArrowLeft className="size-4" /> {volver?.nombre ?? "Contactos"}
        </Link>
      )}

      {/* Encabezado: nombre grande, etapa, dueño, puntaje y accesos directos */}
      <Card className="relative flex flex-wrap items-start gap-4 overflow-hidden p-4 pt-6 sm:items-center sm:gap-5 @md:p-6 @md:pt-7">
        <span className="absolute inset-x-0 top-0 h-1 bg-brand" aria-hidden />
        <span className="anim-2-avatar rounded-full ring-4 ring-border/70 ring-offset-2 ring-offset-surface">
          <Avatar name={person.name} size={68} />
        </span>
        <div className="min-w-0 flex-1">
          <h1 className="font-display text-xl font-bold tracking-tight sm:text-[26px]">{person.name ?? "Sin nombre"}</h1>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-[13px] text-muted">
            {person.source ? (
              <span className="inline-flex items-center gap-1.5 font-medium text-foreground" title="De dónde llegó la primera vez">
                <OrigenIcono source={person.source} size={20} /> {SOURCE_LABEL[person.source]}
              </span>
            ) : null}
            <AsignadosCelda personId={person.id} ownerId={person.ownerId} assigneeIds={person.assigneeIds ?? []} puedeAsignar={puedeEditar && account?.role !== "ADVISOR"} variante="texto" />
            {person.city ? <span>· {person.city}</span> : null}
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <EtiquetasAnimadas tags={person.tags} />
            {puedeEditar ? <EtiquetasMas person={person} /> : null}
          </div>
        </div>
        <div className="flex w-full flex-wrap gap-2 @2xl:w-auto">
          {!canalId && !onChat && lastConversation ? (
            <Button variant="primary" asChild>
              <Link href={`/bandeja/${lastConversation.id}`}>
                <MessageCircle /> Chat
              </Link>
            </Button>
          ) : (
            <Button variant="primary" loading={abrirChat.isPending} onClick={() => abrirChat.mutate()}>
              <MessageCircle /> Chat
            </Button>
          )}
          {telefono ? (
            <Button variant="secondary" asChild>
              {/* Abre la llamada en el teléfono y la deja registrada al instante; después se anota cómo le fue. */}
              <a href={`tel:+${telefono.replace(/\D/g, "")}`} onClick={() => mutaciones.logCall.mutate({ direction: "OUTBOUND", outcome: "STARTED" })}>
                <Phone /> Llamar
              </a>
            </Button>
          ) : null}
          {puedeEditar ? (
            <Button variant="secondary" aria-pressed={!!person.followUp} onClick={() => mutaciones.update.mutate({ followUp: !person.followUp })} loading={mutaciones.update.isPending} title={person.followUp ? "Quitar de Seguimiento" : "Marcar para Seguimiento"} className={cn(person.followUp && "border-amber-400/60 bg-amber-400/10 text-amber-700 hover:bg-amber-400/15")}>
              <Star key={person.followUp ? "on" : "off"} className={cn(person.followUp && "anim-4-estrella fill-amber-400 text-amber-500")} /> Seguimiento
            </Button>
          ) : null}
        </div>
        <div className="w-full">
          <EmbudoContacto person={person} oportunidades={data.opportunities} puedeEditar={puedeEditar} ahora={ahora} />
        </div>
        <ResumenIA texto={person.summary} />
      </Card>

      {/* Aviso: si hay un cobro vencido o por vencer, se ve sin entrar a la pestaña. */}
      {avisoCobro ? (
        <button type="button" onClick={() => setPestana("pagos")} className={cn("flex w-full cursor-pointer items-center gap-3 rounded-xl border px-4 py-2.5 text-left text-[13.5px] transition", avisoCobro.vencido ? "border-danger/30 bg-danger/5 text-danger hover:bg-danger/10" : "border-amber-400/40 bg-amber-400/10 text-amber-800 hover:bg-amber-400/15")}>
          <AlertTriangle className="size-4 shrink-0" aria-hidden />
          <span className="min-w-0 flex-1 font-medium">{avisoCobro.texto}</span>
          <span className="shrink-0 text-[12.5px] font-semibold underline-offset-2 hover:underline">Ver pagos</span>
        </button>
      ) : null}

      {/* Pestañas: lo importante a la vista y lo demás a un clic, así la hoja no se ve cargada. */}
      <div ref={listaPestanas} role="tablist" aria-label="Secciones de la hoja de vida" className="relative flex gap-0.5 overflow-x-auto @md:justify-center @md:gap-1 overflow-y-hidden border-b border-border [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {PESTANAS.map((t) => {
          const on = pestana === t.id;
          const n = t.id === "actividad" ? data.tasks.filter((x) => x.status === "OPEN").length : t.id === "pagos" ? (cobros?.plans.filter((x) => x.active && (x.state === "OVERDUE" || x.state === "DUE_TODAY")).length ?? 0) : undefined;
          return (
            <button key={t.id} type="button" role="tab" id={`hoja-${t.id}`} aria-selected={on} aria-controls="hoja-panel" onClick={() => setPestana(t.id)} className={cn("flex shrink-0 cursor-pointer items-center gap-1.5 px-2 py-2.5 text-[12px] font-medium transition-colors @md:gap-2 @md:px-3.5 @md:text-[13.5px]", on ? "text-foreground" : "text-muted hover:text-foreground")}>
              <t.icono className="hidden size-4 @md:block" aria-hidden />
              {t.nombre}
              {n ? <span className="inline-flex h-[22px] min-w-[22px] items-center justify-center rounded-full bg-brand px-1.5 text-[11.5px] leading-none font-semibold text-white tabular-nums">{n}</span> : null}
            </button>
          );
        })}
        {raya}
      </div>

      <div key={pestana} id="hoja-panel" role="tabpanel" aria-labelledby={`hoja-${pestana}`} className="entra-pestana space-y-5">
        {pestana === "resumen" ? (
          <div className="grid items-start gap-5 @3xl:grid-cols-2">
          <Card>
            <CardHeader title="Contacto e identificadores" />
            <dl className="space-y-1 px-3 pt-2 pb-3">
              <FilaDato icono={<Fingerprint className="size-4" />} etiqueta="ID del contacto" valor={person.id} mono />
              {lineaCarga ? <FilaDato icono={<Radio className="size-4" />} etiqueta="Línea de carga" valor={lineaCarga.displayIdentifier ?? lineaCarga.name} /> : null}
              {tieneWhatsApp && person.name ? <FilaDato icono={<MessageCircle className="size-4" />} etiqueta="Nombre en WhatsApp" valor={person.name} /> : null}
              {idWhatsApp ? <FilaDato icono={<AtSign className="size-4" />} etiqueta="@id de WhatsApp" valor={`@${idWhatsApp}`} /> : null}
              {person.identifiers.map((i) => (
                <FilaDato key={i.id} icono={i.type === "PHONE" ? <Phone className="size-4" /> : i.type === "EMAIL" ? <Mail className="size-4" /> : <Fingerprint className="size-4" />} etiqueta={IDENTIFIER_LABEL[i.type] ?? i.type} valor={i.type === "PHONE" ? formatPhone(i.value) : i.value} nota={`Unión ${i.method.toLowerCase()} · ${timeAgo(i.createdAt)}`} />
              ))}
            </dl>
          </Card>


          <DatosAdicionales person={person} puedeEditar={puedeEditar} />
          <FuentesCampanas conversations={conversations} source={person.source} />
          <Card>
            <CardHeader title="Consentimientos" />
            <div className="space-y-1 px-5 pt-3 pb-5 text-[13px]">
              <p>Tratamiento de datos: {person.consentAt ? <b>autorizado {fullDate(person.consentAt)}</b> : <span className="text-warning">pendiente</span>}</p>
              <p>Promociones: {person.optedOutAt ? <span className="text-danger">dada de baja {fullDate(person.optedOutAt)}</span> : "activo"}</p>
            </div>
          </Card>
          {person.qualification?.length ? (
            <Card>
              <CardHeader title="Precalificación" description="Cada respuesta con la frase de donde salió" />
              <dl className="space-y-3 px-5 pt-3 pb-5 text-[13.5px]">
                {person.qualification.map((q) => (
                  <div key={q.key} className="break-words">
                    <dt className="text-[11px] font-semibold text-muted uppercase">{q.key}</dt>
                    <dd className="font-medium">{q.answer}</dd>
                    <dd className="text-[12px] text-muted">
                      {citaDelCliente(q.quote) ? `«${citaDelCliente(q.quote)}» · ` : ""}
                      {q.source === "ai" ? "Redzy" : "asesor"}
                    </dd>
                  </div>
                ))}
              </dl>
            </Card>
          ) : null}

          </div>
        ) : null}

        {pestana === "actividad" ? (
          <div className="grid items-start gap-5 @3xl:grid-cols-2">
            <div className="space-y-5">
          <SeguimientosCard tareas={data.tasks} puedeEditar={puedeEditar} personId={personId} onAgendar={() => setAgendando(true)} />

          <MensajesDestacados personId={person.id} puedeEditar={puedeEditar} />
          <Observaciones person={person} puedeEditar={puedeEditar} />
        </div>
            <div className="space-y-5">
          <LlamadasDeWhatsapp personId={personId} />
          <LlamadasCard personId={personId} llamadas={data.calls} puedeEditar={puedeEditar} onRegistrar={(l) => {
              setLlamadaAbierta(l ?? null);
              setRegistrando(true);
            }}
          />

          <Card>
            <CardHeader title="Conversaciones" description="Por canal y por número, cada una con su resumen" />
            <div className="space-y-2 p-3">
              {conversations.map((c) => (
                <Link key={c.id} href={`/bandeja/${c.id}`} className="flex gap-3 rounded-xl border border-border px-3 py-2.5 transition hover:border-brand/30">
                  <ChannelIcon type={c.channel.type} className="mt-0.5" />
                  <div className="min-w-0 flex-1">
                    <p className="text-[13px] font-medium">
                      {c.channel.name} <span className="font-normal text-muted">· {timeAgo(c.lastMessageAt)}</span>
                    </p>
                    <p className="line-clamp-2 text-[12.5px] text-muted">{c.summary ?? c.lastMessagePreview}</p>
                  </div>
                  <Badge tone={c.status === "RESOLVED" ? "neutral" : c.status === "BOT" ? "info" : "brand"}>{c.status === "RESOLVED" ? "Resuelta" : c.status === "BOT" ? "Redzy" : "Abierta"}</Badge>
                </Link>
              ))}
            </div>
          </Card>


          <Card>
            <CardHeader
              title="Línea de tiempo"
              action={
                <select value={filter} onChange={(e) => setFilter(e.target.value)} className="rounded-md border border-border bg-surface px-2 py-1 text-[12px]">
                  <option value="all">Todo</option>
                  <option value="conversation">Mensajes</option>
                  <option value="opportunity">Etapas</option>
                  <option value="task">Seguimientos</option>
                  <option value="call">Llamadas</option>
                  <option value="note">Notas</option>
                  <option value="identity">Identidad</option>
                </select>
              }
            />
            {/* Con scroll propio: una historia larga no alarga toda la hoja de vida. */}
            <div className="scroll-brand max-h-[26rem] overflow-y-auto px-5 pt-3 pb-5">
              {/* Continuidad: una sola línea */}
              <ol className="relative space-y-4 border-l-2 border-border pl-5">
                {timeline
                  .filter((t) => filter === "all" || t.type === filter)
                  .map((t, i) => {
                    const Icon = TIMELINE_ICON[t.type];
                    return (
                      <li key={`${t.refId}-${i}`} className="relative">
                        <span className="absolute top-0.5 -left-[31px] grid size-5 place-items-center rounded-full border-2 border-surface bg-surface-2 text-muted">
                          <Icon className="size-3" />
                        </span>
                        <p className="text-[13.5px]">{t.title}</p>
                        <p className="text-[11.5px] text-muted">{fullDate(t.at)}</p>
                      </li>
                    );
                  })}
              </ol>
            </div>
          </Card>
        </div>
          </div>
        ) : null}

        {pestana === "pagos" ? <PagosCobros personId={person.id} puedeEditar={puedeEditar} puedeGestionar={account?.role === "OWNER" || account?.role === "ADMIN" || account?.role === "MANAGER"} /> : null}
        {pestana === "archivos" ? <ArchivosPorTipo personId={person.id} /> : null}
        {pestana === "cambios" ? <RegistroCambios personId={person.id} activo /> : null}
      </div>
      <AgendaDialog open={agendando} onOpenChange={setAgendando} personId={personId} tareas={data.tasks} llamadas={data.calls} />
      <RegistroLlamadaDialog open={registrando} onOpenChange={setRegistrando} personId={personId} llamada={llamadaAbierta} />
    </Shell>
  );
}

/** Una fila de datos con ícono, igual que en «Datos adicionales». */
function FilaDato({ icono, etiqueta, valor, nota, mono }: { icono: React.ReactNode; etiqueta: string; valor: string; nota?: string; mono?: boolean }) {
  return (
    <div className="flex items-center gap-3 rounded-lg px-2 py-1.5 hover:bg-surface-2/60">
      <span className="text-muted">{icono}</span>
      <div className="min-w-0 flex-1">
        <dt className="text-[11px] font-semibold tracking-wide text-muted uppercase">{etiqueta}</dt>
        <dd className={cn("text-[13.5px] font-medium break-all", mono && "font-mono text-[12.5px] select-all")}>{valor}</dd>
        {nota ? <dd className="text-[11px] text-muted">{nota}</dd> : null}
      </div>
    </div>
  );
}
