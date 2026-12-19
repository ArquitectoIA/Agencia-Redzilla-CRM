"use client";

import { useState } from "react";
import { Code2, Copy, Pencil, Phone, Plus, QrCode, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/overlays";
import { Aviso, Avatar, Badge, Card, CardHeader, Field, Input, Segmented, Select, Skeleton, Switch, Tip } from "@/components/ui/primitives";
import { EmptyState } from "@/components/brand/brand";
import { PageContainer, PageHeader } from "@/components/layout/page-header";
import { useActiveAccount } from "@/features/auth/store/session.store";
import { ROLE_LABEL, type AccountRole } from "@/features/auth/types";
import { useTags } from "@/features/contacts/hooks/use-contacts";
import { ChannelIcon, CHANNEL_META } from "@/features/inbox/components/channel-icon";
import { usePipelineMutations, usePipelines } from "@/features/pipeline/hooks/use-pipeline";
import { usePushMembers } from "@/features/push";
import { PRESENCE_COLOR, PRESENCE_LABEL, useMembers, useTeamMutations } from "@/features/team";
import { timeAgo } from "@/lib/format";
import { useAccountSettings, useChannels, useSettingsMutations } from "../hooks/use-settings";
import { esDeFabrica, type AccountSettings, type Channel } from "../api/settings.service";
import { PlantillasCard } from "./plantillas-card";
import { ConectarCanal } from "./conectar-canal";
import { ConectarWhatsapp } from "./conectar-whatsapp";
import { EstadoDelHistorial } from "./estado-del-historial";
import { EditarCanal, esNumeroReal } from "./editar-canal";
import { LlamadasHorario } from "./llamadas-horario";
import { ProbarNumero } from "./probar-numero";
import { BotonWeb } from "./boton-web";
import { ApiWebhooksTab } from "./api-webhooks-tab";
import { AuditoriaTab } from "@/features/audit/components/auditoria-tab";
import type { Pipeline } from "@/features/pipeline/types";

const TABS = ["cuenta", "equipo", "canales", "etiquetas", "embudo", "api", "auditoria"] as const;
type Tab = (typeof TABS)[number];

/** Un interruptor con su nombre a la vista, para que se sepa cuál es cuál. */
function Permiso({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <span className="flex items-center gap-1.5 text-[12px] text-muted">
      {titulo}
      {children}
    </span>
  );
}

function AccountTab() {
  const { data } = useAccountSettings();
  if (!data) return null;
  return <AccountForm key={data.id} data={data} />;
}

function AccountForm({ data }: { data: AccountSettings }) {
  const { updateAccount } = useSettingsMutations();
  const [form, setForm] = useState({
    name: data.name,
    color: data.branding?.primaryColor ?? "#e52228",
    logoUrl: data.branding?.logoUrl ?? "",
    saleLabel: data.saleLabel,
    goal: data.monthlySalesGoal ? String(Number(data.monthlySalesGoal)) : "",
    slaNew: data.slaNewLeadMinutes,
    slaOngoing: data.slaOngoingMinutes,
    slaResolution: data.slaResolutionHours ? String(data.slaResolutionHours) : "",
  });

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Card>
        <CardHeader title="Marca" description="Marca blanca: cambia el color y el logo, nunca la estructura." />
        <div className="space-y-4 p-5">
          <Field label="Nombre de la cuenta">
            <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </Field>
          <Field label="Color principal">
            <div className="flex gap-2">
              <input type="color" value={form.color} onChange={(e) => setForm({ ...form, color: e.target.value })} className="h-10 max-md:h-11 w-14 cursor-pointer rounded-lg border border-border bg-surface" />
              <Input value={form.color} onChange={(e) => setForm({ ...form, color: e.target.value })} className="font-mono" />
            </div>
          </Field>
          <Field label="URL del logo (opcional)">
            <Input value={form.logoUrl} onChange={(e) => setForm({ ...form, logoUrl: e.target.value })} placeholder="https://…/logo.png" />
          </Field>
          <div className="rounded-xl border border-border p-4">
            <p className="mb-2 text-[12px] text-muted">Vista previa</p>
            <div className="flex items-center gap-3">
              <span className="rounded-lg px-3 py-1.5 text-sm font-medium text-white" style={{ background: form.color }}>
                Acción principal
              </span>
              <span className="text-sm font-semibold" style={{ color: form.color }}>
                Enlace destacado
              </span>
            </div>
          </div>
        </div>
      </Card>
      <Card>
        <CardHeader title="Operación" description="Cómo trabaja tu equipo" />
        <div className="space-y-4 p-5">
          <Field label="¿Cómo llaman a la venta?" hint="Se usa igual en todas las pantallas">
            <Select value={form.saleLabel} onChange={(e) => setForm({ ...form, saleLabel: e.target.value })}>
              {["Oportunidad", "Pedido", "Negocio", "Cotización"].map((l) => (
                <option key={l}>{l}</option>
              ))}
            </Select>
          </Field>
          <Field label="Meta de ventas del mes (COP)">
            <Input inputMode="numeric" value={form.goal} onChange={(e) => setForm({ ...form, goal: e.target.value.replace(/[^\d]/g, "") })} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Respuesta a leads nuevos" hint="Minutos antes de reasignar">
              <Input type="number" min={1} value={form.slaNew} onChange={(e) => setForm({ ...form, slaNew: Number(e.target.value) })} />
            </Field>
            <Field label="Conversaciones en curso" hint="Minutos antes de reasignar">
              <Input type="number" min={1} value={form.slaOngoing} onChange={(e) => setForm({ ...form, slaOngoing: Number(e.target.value) })} />
            </Field>
          </div>
          <Field label="Plazo para resolver un chat" hint="Horas desde que se abre; vacío = sin plazo">
            <Input type="number" min={1} max={720} placeholder="Sin plazo" value={form.slaResolution} onChange={(e) => setForm({ ...form, slaResolution: e.target.value.replace(/[^\d]/g, "") })} />
          </Field>
          <p className="text-[12px] text-muted">Sugerido: 5 minutos para leads nuevos (contactar a los 5 minutos multiplica por 21 la probabilidad de calificar) y 15 para conversaciones en curso.</p>
          <Button
            variant="primary"
            loading={updateAccount.isPending}
            onClick={() =>
              updateAccount.mutate({
                name: form.name,
                branding: { primaryColor: form.color, logoUrl: form.logoUrl || undefined },
                saleLabel: form.saleLabel,
                monthlySalesGoal: form.goal ? Number(form.goal) : undefined,
                slaNewLeadMinutes: form.slaNew,
                slaOngoingMinutes: form.slaOngoing,
                slaResolutionHours: form.slaResolution ? Number(form.slaResolution) : null,
              })
            }
          >
            Guardar ajustes
          </Button>
        </div>
      </Card>
    </div>
  );
}

function TeamTab() {
  const { data } = useMembers();
  const { invite, update } = useTeamMutations();
  const { data: push } = usePushMembers();
  const devicesByUser = new Map((push?.members ?? []).map((p) => [p.userId, p.devices]));
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<AccountRole>("ADVISOR");
  const [link, setLink] = useState<string | null>(null);
  return (
    <div className="space-y-6">
      <Card>
        <CardHeader title="Invitar al equipo" description="La persona recibe un enlace para crear su contraseña" />
        <div className="flex flex-wrap gap-2 p-5">
          <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="correo@empresa.com" className="max-w-xs" />
          <Select value={role} onChange={(e) => setRole(e.target.value as AccountRole)} className="w-44">
            {(["ADMIN", "MANAGER", "ADVISOR", "VIEWER"] as AccountRole[]).map((r) => (
              <option key={r} value={r}>
                {ROLE_LABEL[r]}
              </option>
            ))}
          </Select>
          <Button variant="primary" loading={invite.isPending} disabled={!email} onClick={() => invite.mutate({ email, role }, { onSuccess: (r) => (setLink(r.inviteUrl), setEmail(""), r.sentTo && toast.success(`Le enviamos la invitación a ${r.sentTo}`)) })}>
            <Plus /> Invitar
          </Button>
          {link ? (
            <div className="flex w-full items-center gap-2 rounded-lg bg-success/10 px-3 py-2 text-[13px] text-success">
              Enlace de invitación listo:
              <code className="truncate">{link}</code>
              <button onClick={() => (navigator.clipboard.writeText(link), toast.success("Enlace copiado"))} aria-label="Copiar">
                <Copy className="size-4" />
              </button>
            </div>
          ) : null}
        </div>
      </Card>
      <Card>
        <CardHeader title="Miembros" description="El asesor ve solo lo suyo; el observador solo lee." />
        <ul className="p-2">
          {data?.members.map((m) => (
            <li key={m.id} className="flex flex-wrap items-center gap-3 rounded-xl px-3 py-2.5 hover:bg-surface-2/50">
              <span className="relative">
                <Avatar name={m.name} size={36} />
                <span className="absolute -right-0.5 -bottom-0.5 size-3 rounded-full border-2 border-surface" style={{ background: PRESENCE_COLOR[m.presence] }} />
              </span>
              <div className="min-w-40 flex-1">
                <p className="font-medium">{m.name}</p>
                <p className="text-[12px] text-muted">
                  {m.email} · {PRESENCE_LABEL[m.presence]} {m.lastSeenAt ? `· ${timeAgo(m.lastSeenAt)}` : ""}
                </p>
              </div>
              <Badge tone={m.attentionScore >= 60 ? "success" : "danger"}>Atención {m.attentionScore}</Badge>
              {push?.enabled ? (
                (devicesByUser.get(m.userId) ?? 0) > 0 ? (
                  <Badge tone="success">Avisos activados · {devicesByUser.get(m.userId)} {devicesByUser.get(m.userId) === 1 ? "dispositivo" : "dispositivos"}</Badge>
                ) : (
                  <Badge tone="neutral">Sin avisos</Badge>
                )
              ) : null}
              {m.role === "OWNER" ? (
                <Badge tone="brand">Propietario</Badge>
              ) : (
                <Select value={m.role} onChange={(e) => update.mutate({ id: m.id, role: e.target.value as AccountRole })} className="h-8 w-40 text-[13px]">
                  {(["ADMIN", "MANAGER", "ADVISOR", "VIEWER"] as AccountRole[]).map((r) => (
                    <option key={r} value={r}>
                      {ROLE_LABEL[r]}
                    </option>
                  ))}
                </Select>
              )}
              {/* Propietario y administrador ya gestionan plantillas por su rol; el observador no escribe. */}
              {m.role === "MANAGER" || m.role === "ADVISOR" ? (
                <Permiso titulo="Plantillas">
                  <Switch checked={m.canManageTemplates} onCheckedChange={(v) => update.mutate({ id: m.id, canManageTemplates: v })} label="Puede gestionar plantillas" />
                </Permiso>
              ) : null}
              {/* Igual con difusiones: propietario y administrador siempre pueden, el observador nunca. */}
              {m.role === "MANAGER" || m.role === "ADVISOR" ? (
                <Permiso titulo="Difusiones">
                  <Switch checked={m.canSendBroadcasts} onCheckedChange={(v) => update.mutate({ id: m.id, canSendBroadcasts: v })} label="Puede enviar difusiones" />
                </Permiso>
              ) : null}
              {m.role !== "OWNER" ? (
                <Permiso titulo="Activo">
                  <Switch checked={m.isActive} onCheckedChange={(v) => update.mutate({ id: m.id, isActive: v })} label="Activo" />
                </Permiso>
              ) : null}
            </li>
          ))}
          {data?.invitations.map((i) => (
            <li key={i.id} className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-muted">
              <Avatar name={i.email} size={36} />
              <span className="flex-1">{i.email}</span>
              <Badge tone="warning">Invitación pendiente · {ROLE_LABEL[i.role]}</Badge>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}

const ESTADO_CANAL: Record<Channel["status"], { nombre: string; tono: "success" | "danger" | "neutral" }> = {
  CONNECTED: { nombre: "Conectado", tono: "success" },
  ERROR: { nombre: "Con error", tono: "danger" },
  DISCONNECTED: { nombre: "Desconectado", tono: "neutral" },
};

function ChannelsTab() {
  const { data, isPending, error, refetch, isRefetching } = useChannels();
  const { updateChannel } = useSettingsMutations();
  const role = useActiveAccount()?.role;
  const puedeEditar = role === "OWNER" || role === "ADMIN";
  const puedeLlamadas = puedeEditar || role === "MANAGER";
  const [editando, setEditando] = useState<Channel | null>(null);
  const [llamadas, setLlamadas] = useState<Channel | null>(null);
  const [conectando, setConectando] = useState(false);
  const [conectandoWhatsapp, setConectandoWhatsapp] = useState(false);
  const [desactivando, setDesactivando] = useState<Channel | null>(null);
  const [probando, setProbando] = useState<Channel | null>(null);
  const [botonWeb, setBotonWeb] = useState(false);
  const cambiarEstado = (c: Channel, activo: boolean, alTerminar?: () => void) =>
    updateChannel.mutate(
      { id: c.id, status: activo ? "CONNECTED" : "DISCONNECTED" },
      {
        onSuccess: () => {
          toast.success(activo ? "Canal activado" : "Canal desactivado");
          alTerminar?.();
        },
      },
    );
  return (
    <div className="space-y-6">
      <Card>
        <CardHeader
          title="Canales conectados"
          description="Los números de WhatsApp y el chat web de tu cuenta. Todos llegan a la misma bandeja."
          action={
            puedeEditar && data?.length ? (
              <Button size="sm" variant="primary" className="min-h-11 sm:min-h-0" onClick={() => setConectandoWhatsapp(true)}>
                <Plus /> Conectar WhatsApp
              </Button>
            ) : null
          }
        />
        {isPending ? (
          <div role="status" aria-label="Cargando canales" className="space-y-2 p-5">
            {[0, 1].map((i) => (
              <Skeleton key={i} className="h-14 w-full rounded-xl" />
            ))}
          </div>
        ) : error ? (
          <div className="p-5">
            <Aviso action={<Button size="sm" variant="secondary" loading={isRefetching} onClick={() => refetch()}>Reintentar</Button>}>No se pudieron cargar los canales. {error.message}</Aviso>
          </div>
        ) : !data.length ? (
          <EmptyState
            compact
            title="Aún no hay canales conectados"
            description="Conecta un número de WhatsApp o el chat web para empezar a recibir mensajes en la bandeja."
            action={puedeEditar ? (<Button variant="primary" className="min-h-11" onClick={() => setConectandoWhatsapp(true)}><Plus /> Conectar WhatsApp</Button>) : null}
          />
        ) : (
          <ul className="p-2">
            {data.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center gap-3 rounded-xl px-3 py-3 hover:bg-surface-2/50">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-surface-2">
                  <ChannelIcon type={c.type} className="size-5" />
                </span>
                <div className="min-w-0 flex-1 basis-40">
                  <p className="font-medium break-words">{c.name}</p>
                  <p className="text-[12px] break-words text-muted">
                    {CHANNEL_META[c.type].label} · {c.displayIdentifier ?? c.externalId} · {c.lastMessageAt ? `último mensaje ${timeAgo(c.lastMessageAt)}` : "sin mensajes"}
                  </p>
                  <EstadoDelHistorial canal={c} />
                </div>
                <div className="flex items-center gap-2">
                  {c.settings?.simulated ? <Badge tone="info">De prueba</Badge> : null}
                  <Badge tone={ESTADO_CANAL[c.status].tono}>{ESTADO_CANAL[c.status].nombre}</Badge>
                  {puedeEditar ? (
                    <Tip content={esNumeroReal(c) ? "Editar nombre, cuenta o token" : "Cambiar el nombre"}>
                      <Button size="sm" variant="ghost" aria-label={`Editar ${c.name}`} onClick={() => setEditando(c)}>
                        <Pencil />
                      </Button>
                    </Tip>
                  ) : null}
                  {puedeLlamadas && c.type === "WHATSAPP" ? (
                    <Tip content="Horario de llamadas">
                      <Button size="sm" variant="ghost" aria-label={`Llamadas de ${c.name}`} onClick={() => setLlamadas(c)}>
                        <Phone />
                      </Button>
                    </Tip>
                  ) : null}
                  {/* Apagar un canal corta los mensajes: se confirma. Encenderlo no hace daño: va directo. */}
                  <Switch
                    checked={c.status === "CONNECTED"}
                    disabled={!puedeEditar || updateChannel.isPending}
                    onCheckedChange={(v) => (v ? cambiarEstado(c, true) : setDesactivando(c))}
                    label={`Canal ${c.name} activo`}
                  />
                </div>
                {/* B3 · Probar que el número recibe y compartir su chat. */}
                {puedeLlamadas && c.type === "WHATSAPP" && c.status === "CONNECTED" ? (
                  <Button size="sm" variant="secondary" className="min-h-11 basis-full sm:min-h-9 sm:basis-auto" aria-label={`Probar ${c.name}`} onClick={() => setProbando(c)}>
                    <QrCode /> Probar mi número y compartir
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        )}
        {/* E4 · Botón de WhatsApp para la página web del cliente, con código y QR. */}
        {puedeLlamadas && data?.length ? (
          <div className="flex flex-col gap-3 border-t border-border px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <p className="text-sm font-medium">Botón de WhatsApp para tu web</p>
              <p className="text-[13px] text-muted">Pon un botón en tu página, o imprime un código QR, para que te escriban con un toque.</p>
            </div>
            <Button size="sm" variant="secondary" className="min-h-11 w-full sm:min-h-9 sm:w-auto" onClick={() => setBotonWeb(true)}>
              <Code2 /> Crear mi botón
            </Button>
          </div>
        ) : null}
        {puedeEditar ? (
          <details className="border-t border-border px-5 text-[13px]">
            <summary className="min-h-11 cursor-pointer py-3 font-medium">Avanzado</summary>
            <div className="space-y-2 pb-3">
              <p className="text-[12px] text-muted">Para conexiones hechas a mano con el ID del número y el token de Meta, un número de prueba o el chat web. Si puedes, usa «Conectar WhatsApp».</p>
              <Button size="sm" variant="secondary" className="min-h-11" onClick={() => setConectando(true)}>
                <Plus /> Conectar con ID y token
              </Button>
            </div>
          </details>
        ) : null}
        <details className="border-t border-border px-5 py-3 text-[12px] text-muted">
          <summary className="cursor-pointer font-medium">Datos técnicos</summary>
          <p className="mt-2 break-words">
            Dirección que se configura en Meta para recibir los mensajes de WhatsApp (webhook): <code>/api/webhooks/whatsapp</code>
          </p>
        </details>
      </Card>
      <PlantillasCard />
      <ConectarCanal open={conectando} onClose={() => setConectando(false)} />
      <ConectarWhatsapp open={conectandoWhatsapp} onClose={() => setConectandoWhatsapp(false)} />
      <EditarCanal channel={editando} onClose={() => setEditando(null)} />
      <LlamadasHorario channel={llamadas} onClose={() => setLlamadas(null)} />
      <ProbarNumero channel={probando} onClose={() => setProbando(null)} />
      <BotonWeb open={botonWeb} onClose={() => setBotonWeb(false)} />
      <Dialog
        open={!!desactivando}
        onOpenChange={(abierto) => !abierto && setDesactivando(null)}
        title="Desactivar canal"
        description={desactivando ? `«${desactivando.name}» dejará de recibir y enviar mensajes hasta que lo actives de nuevo. Sus chats no se borran.` : undefined}
        footer={
          <>
            <Button variant="ghost" onClick={() => setDesactivando(null)}>
              Cancelar
            </Button>
            <Button variant="danger" loading={updateChannel.isPending} onClick={() => desactivando && cambiarEstado(desactivando, false, () => setDesactivando(null))}>
              Desactivar
            </Button>
          </>
        }
      />
    </div>
  );
}

function TagsTab() {
  const { data } = useTags();
  const { createTag, deleteTag } = useSettingsMutations();
  const [name, setName] = useState("");
  const [color, setColor] = useState("#3b82f6");
  const [category, setCategory] = useState("intención");
  return (
    <Card>
      <CardHeader title="Catálogo de etiquetas" description="Catálogo cerrado: Redzy solo usa estos nombres, así filtros, reparto y difusiones hablan el mismo idioma." />
      <div className="flex flex-wrap gap-2 p-5">
        <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nombre" className="max-w-56" />
        <input type="color" value={color} onChange={(e) => setColor(e.target.value)} className="h-10 max-md:h-11 w-12 rounded-lg border border-border" />
        <Select value={category} onChange={(e) => setCategory(e.target.value)} className="w-40">
          {["servicio", "intención", "objeción", "origen", "ciudad"].map((c) => (
            <option key={c}>{c}</option>
          ))}
        </Select>
        <Button variant="primary" disabled={!name} onClick={() => createTag.mutate({ name, color, category }, { onSuccess: () => setName("") })}>
          <Plus /> Agregar
        </Button>
      </div>
      <ul className="grid gap-2 px-5 pb-5 sm:grid-cols-2 lg:grid-cols-3">
        {data?.map((t) => (
          <li key={t.id} className="flex items-center gap-2 rounded-xl border border-border px-3 py-2">
            <span className="size-3 rounded-full" style={{ background: t.color }} />
            <span className="flex-1 text-sm font-medium">{t.name}</span>
            <span className="text-[11px] text-muted">{t.category}</span>
            {esDeFabrica(t) ? null : (
              <button onClick={() => deleteTag.mutate(t.id)} className="text-muted hover:text-danger" aria-label={`Eliminar ${t.name}`}>
                <Trash2 className="size-4" />
              </button>
            )}
          </li>
        ))}
      </ul>
    </Card>
  );
}

function PipelineTab() {
  const { data } = usePipelines();
  const pipeline = data?.[0];
  if (!pipeline) return null;
  return <StagesEditor key={pipeline.stages.map((s) => s.id).join()} pipeline={pipeline} />;
}

function StagesEditor({ pipeline }: { pipeline: Pipeline }) {
  const { saveStages } = usePipelineMutations();
  const [stages, setStages] = useState(pipeline.stages);
  const open = stages.filter((s) => s.kind === "OPEN");
  return (
    <Card>
      <CardHeader title={`Etapas de «${pipeline.name}»`} description="Probabilidad de cierre y días máximos antes de marcar estancada. Ganado y perdido se renombran pero no se borran." />
      <div className="space-y-2 p-5">
        {open.map((s, i) => (
          <div key={s.id ?? i} className="flex flex-wrap items-center gap-2">
            <span className="w-6 text-center text-[12px] text-muted">{i + 1}</span>
            <Input value={s.name} onChange={(e) => setStages(stages.map((x) => (x === s ? { ...x, name: e.target.value } : x)))} className="max-w-56" />
            <Input type="number" min={0} max={100} value={s.probability} onChange={(e) => setStages(stages.map((x) => (x === s ? { ...x, probability: Number(e.target.value) } : x)))} className="w-24" aria-label="Probabilidad" />
            <span className="text-[12px] text-muted">%</span>
            <Input type="number" min={1} value={s.staleDays} onChange={(e) => setStages(stages.map((x) => (x === s ? { ...x, staleDays: Number(e.target.value) } : x)))} className="w-24" aria-label="Días a estancada" />
            <span className="text-[12px] text-muted">días</span>
            <label className="flex items-center gap-1.5 text-[12px]">
              <input type="radio" name="qualified" checked={s.isQualified} onChange={() => setStages(stages.map((x) => ({ ...x, isQualified: x === s })))} className="accent-[var(--brand)]" /> Lead calificado
            </label>
          </div>
        ))}
        <div className="flex gap-2 pt-2">
          <Button
            size="sm"
            variant="ghost"
            onClick={() => setStages([...open, { id: "", pipelineId: pipeline.id, name: "Nueva etapa", position: open.length, probability: 50, staleDays: 7, kind: "OPEN", isQualified: false, color: null }, ...stages.filter((s) => s.kind !== "OPEN")])}
          >
            <Plus /> Agregar etapa
          </Button>
          <Button
            size="sm"
            variant="primary"
            loading={saveStages.isPending}
            onClick={() =>
              saveStages.mutate({
                pipelineId: pipeline.id,
                stages: open.map((s) => ({ id: s.id || undefined, name: s.name, probability: s.probability, staleDays: s.staleDays, isQualified: s.isQualified, color: s.color ?? undefined })),
              })
            }
          >
            Guardar etapas
          </Button>
        </div>
      </div>
    </Card>
  );
}

export function SettingsPage({ tabInicial }: { tabInicial?: string }) {
  const account = useActiveAccount();
  // Llaves, webhooks y la auditoría muestran datos de toda la cuenta: solo propietario y administrador.
  const veApi = account?.role === "OWNER" || account?.role === "ADMIN";
  const [tab, setTab] = useState<Tab>(() => TABS.find((t) => t === tabInicial) ?? "cuenta");
  const tabVisible: Tab = (tab === "api" || tab === "auditoria") && !veApi ? "cuenta" : tab;
  return (
    <PageContainer className="space-y-6">
      <PageHeader title="Ajustes" description={account?.name} />
      <Segmented
        label="Secciones de Ajustes"
        deslizante
        className="max-w-full overflow-x-auto"
        value={tabVisible}
        onChange={(t) => {
          setTab(t);
          // La pestaña queda en la dirección: recargar o compartir el enlace vuelve aquí. No pide nada al servidor.
          window.history.replaceState(null, "", `/ajustes?tab=${t}`);
        }}
        options={[
          { value: "cuenta", label: "Cuenta y marca" },
          { value: "equipo", label: "Equipo" },
          { value: "canales", label: "Canales" },
          { value: "etiquetas", label: "Etiquetas" },
          { value: "embudo", label: "Embudo" },
          ...(veApi ? [{ value: "api" as const, label: "API y webhooks" }, { value: "auditoria" as const, label: "Auditoría" }] : []),
        ]}
      />
      {tabVisible === "cuenta" ? <AccountTab /> : tabVisible === "equipo" ? <TeamTab /> : tabVisible === "canales" ? <ChannelsTab /> : tabVisible === "etiquetas" ? <TagsTab /> : tabVisible === "api" ? <ApiWebhooksTab /> : tabVisible === "auditoria" ? <AuditoriaTab /> : <PipelineTab />}
    </PageContainer>
  );
}
