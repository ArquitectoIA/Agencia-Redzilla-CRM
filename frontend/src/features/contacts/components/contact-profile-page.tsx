"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { ArrowLeft, CalendarClock, Fingerprint, Maximize2, MessageCircle, Phone, Star, StickyNote, Trophy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Avatar, Badge, Card, CardHeader, Skeleton, TagChip } from "@/components/ui/primitives";
import { PageContainer } from "@/components/layout/page-header";
import { useActiveAccount } from "@/features/auth/store/session.store";
import { ChannelIcon } from "@/features/inbox/components/channel-icon";
import { formatPhone, fullDate, timeAgo } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useContactMutations, useContactProfile, useContactStats } from "../hooks/use-contacts";
import { IDENTIFIER_LABEL, SOURCE_LABEL, type PersonCall } from "../types";
import { AgendaDialog, SeguimientosCard } from "./agenda";
import { AsignadosCelda } from "./asignados-celda";
import { EtiquetasMas } from "./etiquetas-mas";
import { ProgresoCliente } from "./progreso-cliente";
import { DatosAdicionales } from "./datos-adicionales";
import { FuentesCampanas } from "./fuentes-campanas";
import { EstadoSelect } from "./estado-origen";
import { LlamadasCard, RegistroLlamadaDialog } from "./llamadas";
import { MediosArchivos } from "./medios-archivos";
import { MensajesDestacados } from "./mensajes-destacados";
import { Observaciones } from "./observaciones";
import { OrigenIcono } from "./origen-icono";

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
  return { href: volver, nombre: volver.startsWith("/pipeline") ? "Embudo de ventas" : "Volver" };
}

/** Contenedor: la página completa o el panel lateral (en ambos, las columnas se acomodan según el ancho disponible, no el de la pantalla). */
function Shell({ variant, className, children }: { variant: "page" | "panel"; className?: string; children: React.ReactNode }) {
  return variant === "panel" ? <div className={cn("@container p-5 pt-14 sm:p-8 sm:pt-14", className)}>{children}</div> : <PageContainer className={cn("@container", className)}>{children}</PageContainer>;
}

/** Hoja de vida: todo lo que la plataforma sabe de la persona en una sola página. */
export function ContactProfilePage({ personId, variant = "page" }: { personId: string; /** `panel`: dentro del panel lateral de la lista (sin barra de regreso). */ variant?: "page" | "panel" }) {
  const account = useActiveAccount();
  const volver = useDestinoDeVuelta();
  const { data, isPending } = useContactProfile(personId);
  const [filter, setFilter] = useState<string>("all");
  const [agendando, setAgendando] = useState(false);
  const [registrando, setRegistrando] = useState(false);
  const [llamadaAbierta, setLlamadaAbierta] = useState<PersonCall | null>(null);
  const [ahora] = useState(() => Date.now());
  const mutaciones = useContactMutations(personId);
  const { data: lineas } = useContactStats("");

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

  return (
    <Shell variant={variant} className="space-y-5">
      {variant === "panel" ? (
        <Link href={`/contactos/${personId}`} className="inline-flex items-center gap-1 text-sm text-muted hover:text-foreground">
          <Maximize2 className="size-3.5" /> Abrir en página completa
        </Link>
      ) : (
        <Link href={volver?.href ?? "/contactos"} className="inline-flex items-center gap-1 text-sm text-muted hover:text-foreground">
          <ArrowLeft className="size-4" /> {volver?.nombre ?? "Contactos"}
        </Link>
      )}

      {/* Encabezado: nombre grande, etapa, dueño, puntaje y accesos directos */}
      <Card className="flex flex-wrap items-start gap-4 p-5 sm:items-center sm:gap-5">
        <Avatar name={person.name} size={64} />
        <div className="min-w-0 flex-1">
          <h1 className="font-display text-xl font-bold sm:text-2xl">{person.name ?? "Sin nombre"}</h1>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-[13px] text-muted">
            <EstadoSelect personId={person.id} status={person.status} puedeEditar={puedeEditar} />
            {person.source ? (
              <span className="inline-flex items-center gap-1.5 font-medium text-foreground" title="De dónde llegó la primera vez">
                <OrigenIcono source={person.source} size={20} /> {SOURCE_LABEL[person.source]}
              </span>
            ) : null}
            <AsignadosCelda personId={person.id} ownerId={person.ownerId} assigneeIds={person.assigneeIds ?? []} puedeAsignar={puedeEditar && account?.role !== "ADVISOR"} variante="texto" />
            {person.city ? <span>· {person.city}</span> : null}
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {person.tags.map((t) => (
              <TagChip key={t.tag.id} name={t.tag.name} color={t.tag.color} ai={t.source === "AI"} />
            ))}
            {puedeEditar ? <EtiquetasMas person={person} /> : null}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {lastConversation ? (
            <Button variant="primary" asChild>
              <Link href={`/bandeja/${lastConversation.id}`}>
                <MessageCircle /> Escribir
              </Link>
            </Button>
          ) : null}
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
              <Star className={cn(person.followUp && "fill-amber-400 text-amber-500")} /> Seguimiento
            </Button>
          ) : null}
        </div>
        <div className="w-full">
          <ProgresoCliente person={person} puedeEditar={puedeEditar} ahora={ahora} />
        </div>
      </Card>

      <div className="grid gap-5 @3xl:grid-cols-[1fr_1.6fr]">
        <div className="space-y-5">
          <Card>
            <CardHeader title="Resumen Cliente" description="Escrito por la IA con cada conversación" />
            <p className="px-5 pt-2 pb-5 text-[14px] leading-relaxed text-foreground/90">{person.summary ?? "Todavía no hay suficiente información para un resumen."}</p>
          </Card>

          <DatosAdicionales person={person} puedeEditar={puedeEditar} />

          <FuentesCampanas conversations={conversations} source={person.source} />

          {person.qualification?.length ? (
            <Card>
              <CardHeader title="Precalificación" description="Cada respuesta con la frase de donde salió" />
              <dl className="space-y-3 px-5 pt-3 pb-5 text-[13.5px]">
                {person.qualification.map((q) => (
                  <div key={q.key}>
                    <dt className="text-[11px] font-semibold text-muted uppercase">{q.key}</dt>
                    <dd className="font-medium">{q.answer}</dd>
                    <dd className="text-[12px] text-muted">«{q.quote}» · {q.source === "ai" ? "agente" : "asesor"}</dd>
                  </div>
                ))}
              </dl>
            </Card>
          ) : null}

          <Card>
            <CardHeader title="Contacto e identificadores" />
            {/* Conexión uniforme: una línea une los identificadores de la misma persona */}
            <ul className="mx-5 mt-3 mb-5 space-y-2 border-l-2 border-brand/30 pl-4 text-[13px]">
              {lineaCarga ? (
                <li>
                  <span className="text-muted">Línea de carga</span>
                  <p className="font-medium">{lineaCarga.displayIdentifier ?? lineaCarga.name}</p>
                </li>
              ) : null}
              {tieneWhatsApp && person.name ? (
                <li>
                  <span className="text-muted">Nombre en WhatsApp</span>
                  <p className="font-medium">{person.name}</p>
                </li>
              ) : null}
              {idWhatsApp ? (
                <li>
                  <span className="text-muted">@id de WhatsApp</span>
                  <p className="font-medium break-all">@{idWhatsApp}</p>
                </li>
              ) : null}
              {person.identifiers.map((i) => (
                <li key={i.id}>
                  <span className="text-muted">{IDENTIFIER_LABEL[i.type] ?? i.type}</span>
                  <p className="font-medium">{i.type === "PHONE" ? formatPhone(i.value) : i.value}</p>
                  <p className="text-[11px] text-muted">
                    Unión {i.method.toLowerCase()} · {timeAgo(i.createdAt)}
                  </p>
                </li>
              ))}
            </ul>
          </Card>

          <Card>
            <CardHeader title="Consentimientos" />
            <div className="space-y-1 px-5 pt-3 pb-5 text-[13px]">
              <p>Tratamiento de datos: {person.consentAt ? <b>autorizado {fullDate(person.consentAt)}</b> : <span className="text-warning">pendiente</span>}</p>
              <p>Promociones: {person.optedOutAt ? <span className="text-danger">dada de baja {fullDate(person.optedOutAt)}</span> : "activo"}</p>
            </div>
          </Card>
        </div>

        <div className="space-y-5">
          <SeguimientosCard tareas={data.tasks} puedeEditar={puedeEditar} personId={personId} onAgendar={() => setAgendando(true)} />

          <LlamadasCard personId={personId} llamadas={data.calls} puedeEditar={puedeEditar} onRegistrar={(l) => {
              setLlamadaAbierta(l ?? null);
              setRegistrando(true);
            }}
          />

          <Observaciones person={person} puedeEditar={puedeEditar} />

          <MensajesDestacados personId={person.id} puedeEditar={puedeEditar} />

          <MediosArchivos personId={person.id} />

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
                  <Badge tone={c.status === "RESOLVED" ? "neutral" : c.status === "BOT" ? "info" : "brand"}>{c.status === "RESOLVED" ? "Resuelta" : c.status === "BOT" ? "IA" : "Abierta"}</Badge>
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
            <div className="px-5 pt-3 pb-5">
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
      <AgendaDialog open={agendando} onOpenChange={setAgendando} personId={personId} tareas={data.tasks} llamadas={data.calls} />
      <RegistroLlamadaDialog open={registrando} onOpenChange={setRegistrando} personId={personId} llamada={llamadaAbierta} />
    </Shell>
  );
}
