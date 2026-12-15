"use client";

import { Brain, FlaskConical, MessageCircle, Plus, ShieldCheck, Sparkles, Trash2, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge, Card, CardHeader, Field, Input, Select, Switch, TagChip, Textarea } from "@/components/ui/primitives";
import { Mascot } from "@/components/brand/brand";
import { formatNumber, formatUsd } from "@/lib/format";
import type { AgentConfig, AgentConfigUpdate, UsageReport, PreviewResult } from "../api/ai-agent.service";
import { EntrenamientoCard } from "./entrenamiento-card";
import { LeccionesCard } from "./lecciones-card";
import { PreguntasCard } from "./preguntas-card";
import { Avanzado } from "./avanzado";
import { ConsumoIa } from "./consumo-ia";
import { ROLES } from "./proveedores-card";
import type { PestanaId } from "./pestanas-agente";

const TASK_LABEL: Record<string, string> = { REPLY: "Responder", SUGGEST: "Sugerir", SUMMARIZE: "Resumir", TAG: "Etiquetar", QUALIFY: "Calificar", LAB: "Laboratorio" };

/** Lo que cada panel necesita: la configuración (con lo editado sin guardar), cómo cambiarla y si puede hacerlo. */
export interface ContextoAgente {
  cfg: AgentConfig;
  v: AgentConfig;
  set: <K extends keyof AgentConfigUpdate>(k: K, val: AgentConfigUpdate[K]) => void;
  canEdit: boolean;
}

/** Frase corta de cómo atiende hoy la IA al cliente. */
function modoDeAtencion(v: AgentConfig) {
  if (!v.enabled) return "Apagada en toda la cuenta.";
  if (v.trainingMode) return "En entrenamiento: propone la respuesta y una persona la envía o la corrige.";
  return v.autoReply ? "Atiende sola y entrega a un asesor cuando hace falta." : "Solo sugiere respuestas al asesor.";
}

/** La barra en dólares del tope mensual: solo en «Avanzado», para las cuentas que ya fijaron un tope. */
function BarraDolares({ cfg, v }: { cfg: AgentConfig; v: AgentConfig }) {
  const pct = v.monthlyBudgetUsd ? Math.min(100, (cfg.monthSpendUsd / v.monthlyBudgetUsd) * 100) : 0;
  return (
    <div>
      <div className="mb-1.5 flex justify-between text-[13px]">
        <span className="flex items-center gap-1.5">
          <Wallet className="size-4 text-muted" /> Gasto del mes
        </span>
        <span className="font-semibold tabular">
          {formatUsd(cfg.monthSpendUsd, 2)} {v.monthlyBudgetUsd ? `de ${formatUsd(v.monthlyBudgetUsd, 0)}` : ""}
        </span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-surface-2">
        <div className="h-full rounded-full bg-brand transition-all" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

/** Resumen: el estado general y los dos roles de la IA, uno junto al otro, para entender de un vistazo qué hace cada una. */
export function PanelResumen({ ctx, ir }: { ctx: ContextoAgente; ir: (p: PestanaId) => void }) {
  const { v, set, canEdit } = ctx;
  return (
    <div className="space-y-6">
      <Card className="flex flex-wrap items-center gap-5 p-5">
        <Mascot pose="trabajando" size={84} />
        <div className="min-w-48 flex-1">
          <p className="font-display text-lg font-bold">{v.name}</p>
          <p className="text-sm text-muted">{v.enabled ? "Un agente por cuenta. Tú decides qué hace cada IA." : "Apagado en toda la cuenta."}</p>
        </div>
        <label className="flex items-center gap-3 text-sm font-medium">
          Encendido <Switch checked={v.enabled} onCheckedChange={(x) => set("enabled", x)} disabled={!canEdit} label="Agente encendido" />
        </label>
      </Card>

      <div className="grid gap-6 md:grid-cols-2">
        <Card data-testid="rol-atencion" className="flex flex-col gap-3 p-5">
          <div className="flex items-center gap-2">
            <MessageCircle className="size-5 text-brand" />
            <h3 className="text-[15px] font-semibold">{ROLES.ATENCION.titulo}</h3>
          </div>
          <p className="text-sm text-muted">{ROLES.ATENCION.que}</p>
          <p className="text-sm">{modoDeAtencion(v)}</p>
          <label className="flex items-center justify-between gap-3 text-sm">
            Responde sola <Switch checked={v.autoReply} onCheckedChange={(x) => set("autoReply", x)} disabled={!canEdit} label="Responde solo" />
          </label>
          <Button size="sm" variant="ghost" className="mt-auto self-start" onClick={() => ir("atencion")}>
            Configurar la atención
          </Button>
        </Card>
        <Card data-testid="rol-interno" className="flex flex-col gap-3 p-5">
          <div className="flex items-center gap-2">
            <Brain className="size-5 text-brand" />
            <h3 className="text-[15px] font-semibold">{ROLES.INTERNO.titulo}</h3>
          </div>
          <p className="text-sm text-muted">{ROLES.INTERNO.que}</p>
          <p className="text-sm">Lo que aprende le sirve a la atención al cliente, pero tú decides qué se aplica.</p>
          <Button size="sm" variant="ghost" className="mt-auto self-start" onClick={() => ir("aprendizaje")}>
            Ver el aprendizaje
          </Button>
        </Card>
      </div>

      <ConsumoIa />
    </div>
  );
}

/** Atención al cliente: lo que sabe, cómo habla, qué pregunta y una prueba sin enviar mensajes reales. */
export function PanelAtencion({ ctx, probar, mensaje, setMensaje }: { ctx: ContextoAgente; probar: { mutate: (m: string) => void; isPending: boolean; data?: PreviewResult }; mensaje: string; setMensaje: (m: string) => void }) {
  const { v, set, canEdit } = ctx;
  return (
    <div className="grid gap-6 lg:grid-cols-[1.5fr_1fr]">
      <div className="space-y-6">
        <Card>
          <CardHeader title="Instrucciones y conocimiento" description="El agente nunca da precios ni datos que no estén en su base (mínima sorpresa)." />
          <div className="space-y-4 p-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Nombre del agente">
                <Input value={v.name} onChange={(e) => set("name", e.target.value)} disabled={!canEdit} />
              </Field>
              <Field label="Espera antes de responder" hint="Agrupa mensajes seguidos (cada respuesta de servicio se cobra)">
                <Select value={v.replyDelaySeconds} onChange={(e) => set("replyDelaySeconds", Number(e.target.value))} disabled={!canEdit}>
                  {[0, 5, 8, 15, 30, 60].map((s) => (
                    <option key={s} value={s}>
                      {s === 0 ? "Inmediato" : `${s} segundos`}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
            <Field label="Tono de la marca">
              <Input value={v.tone ?? ""} onChange={(e) => set("tone", e.target.value)} placeholder="Cercano, profesional, tutea…" disabled={!canEdit} />
            </Field>
            <Field label="Instrucciones">
              <Textarea value={v.instructions} onChange={(e) => set("instructions", e.target.value)} rows={4} disabled={!canEdit} />
            </Field>
            <Field label="Base de conocimiento" hint="Servicios, precios, horarios, medios de pago, preguntas frecuentes.">
              <Textarea value={v.knowledgeBase} onChange={(e) => set("knowledgeBase", e.target.value)} rows={8} className="font-mono text-[13px]" disabled={!canEdit} />
            </Field>
          </div>
        </Card>

        <Card>
          <CardHeader title="Precalificación" description="El agente pregunta solo lo que falta, uno a la vez y sin formularios." />
          <div className="space-y-2 p-5">
            {v.qualificationCriteria.map((c, i) => (
              <div key={i} className="flex gap-2">
                <Input
                  value={c.key}
                  onChange={(e) => set("qualificationCriteria", v.qualificationCriteria.map((x, j) => (j === i ? { ...x, key: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, "") } : x)))}
                  className="w-36 font-mono text-[13px]"
                  disabled={!canEdit}
                />
                <Input value={c.question} onChange={(e) => set("qualificationCriteria", v.qualificationCriteria.map((x, j) => (j === i ? { ...x, question: e.target.value } : x)))} disabled={!canEdit} />
                {canEdit ? (
                  <Button size="icon" variant="ghost" onClick={() => set("qualificationCriteria", v.qualificationCriteria.filter((_, j) => j !== i))} aria-label="Quitar criterio">
                    <Trash2 />
                  </Button>
                ) : null}
              </div>
            ))}
            {canEdit ? (
              <Button size="sm" variant="ghost" onClick={() => set("qualificationCriteria", [...v.qualificationCriteria, { key: "nuevo", question: "" }])}>
                <Plus /> Agregar criterio
              </Button>
            ) : null}
          </div>
        </Card>
      </div>

      <Card className="h-fit">
        <CardHeader title="Probar el agente" description="Sin enviar mensajes reales" />
        <div className="space-y-3 p-5">
          <Textarea value={mensaje} onChange={(e) => setMensaje(e.target.value)} rows={3} />
          <Button className="w-full" onClick={() => probar.mutate(mensaje)} loading={probar.isPending}>
            <FlaskConical /> Probar
          </Button>
          {probar.data ? (
            <div className="animate-slide-up space-y-3 rounded-xl bg-surface-2 p-3 text-[13px]">
              <div className="rounded-xl rounded-tr-md bg-bubble-out px-3 py-2">{probar.data.reply || <i className="text-muted">(sin texto)</i>}</div>
              <div className="flex flex-wrap gap-1.5">
                {probar.data.tags.map((t) => (
                  <TagChip key={t} name={t} ai color="#e52228" />
                ))}
              </div>
              <p>
                Puntaje <b>{probar.data.score}</b> · {probar.data.handoff ? <Badge tone="brand">Pasa a asesor: {probar.data.handoffReason}</Badge> : <Badge>Sigue la IA</Badge>}
              </p>
              <p className="text-muted">{probar.data.summary}</p>
              <details data-testid="probar-avanzado" className="text-[11px] text-muted">
                <summary className="flex min-h-11 cursor-pointer items-center">Avanzado</summary>
                <p>
                  {probar.data.model}
                  {probar.data.isFallback ? " (respaldo)" : ""} · {formatUsd(probar.data.costUsd, 5)}
                </p>
              </details>
            </div>
          ) : null}
        </div>
      </Card>
    </div>
  );
}

/** Trabajo interno y aprendizaje: qué hace la IA interna y el entrenamiento que mide qué tan bien responde la de atención. */
export function PanelAprendizaje() {
  return (
    <div className="space-y-6">
      <Card data-testid="aprendizaje-interno" className="space-y-2 p-5">
        <div className="flex items-center gap-2">
          <Brain className="size-5 text-brand" />
          <h3 className="text-[15px] font-semibold">{ROLES.INTERNO.titulo}</h3>
        </div>
        <p className="text-sm text-muted">
          La IA interna lee todas las conversaciones para resumirlas, etiquetarlas y calificarlas, y de ahí aprende cómo atiende tu equipo. Nunca le escribe a un cliente. Lo que aprende alimenta a la IA que atiende al cliente solo cuando tú lo
          apruebas.
        </p>
        <p className="flex items-start gap-2 text-sm text-muted">
          <Sparkles className="mt-0.5 size-4 shrink-0 text-brand" />
          Con lo que lee propone lecciones: tú las apruebas con un clic y la IA que atiende a tus clientes las usa desde ese momento.
        </p>
      </Card>
      <PreguntasCard />
      <LeccionesCard />
      <EntrenamientoCard />
    </div>
  );
}

/** Consumo: el porcentaje de la IA de hoy, en simple; el tope en dólares, los modelos y los tokens quedan en «Avanzado». */
export function PanelConsumo({ ctx, usage }: { ctx: ContextoAgente; usage?: UsageReport }) {
  const { cfg, v, set, canEdit } = ctx;
  return (
    <div className="space-y-6">
      <ConsumoIa />
      <Avanzado testId="avanzado-consumo" ayuda="Tope en dólares y detalle por modelo">
        <div className="grid gap-6 lg:grid-cols-2">
          <Card className="h-fit">
            <CardHeader title="Tope mensual en dólares" description="Para quien ya fijó un tope de gasto. Al llegar, las conversaciones pasan a un asesor." />
            <div className="space-y-4 p-5">
              <BarraDolares cfg={cfg} v={v} />
              <Field label="Tope mensual (USD)" hint="Vacío: sin tope.">
                <Input type="number" inputMode="decimal" min={0} value={v.monthlyBudgetUsd ?? ""} onChange={(e) => set("monthlyBudgetUsd", e.target.value === "" ? null : Number(e.target.value))} disabled={!canEdit} placeholder="Sin tope" />
              </Field>
            </div>
          </Card>
          {usage ? (
            <Card>
              <CardHeader title="Consumo del mes" description="Por modelo y por tarea" />
              <div className="space-y-4 p-5 text-[13px]">
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-xl bg-surface-2 p-2">
                    <p className="text-[11px] text-muted">Llamadas</p>
                    <p className="font-bold tabular">{formatNumber(usage.totals.calls)}</p>
                  </div>
                  <div className="rounded-xl bg-surface-2 p-2">
                    <p className="text-[11px] text-muted">Tokens</p>
                    <p className="font-bold tabular">{formatNumber(usage.totals.inputTokens + usage.totals.outputTokens)}</p>
                  </div>
                  <div className="rounded-xl bg-surface-2 p-2">
                    <p className="text-[11px] text-muted">Respaldo</p>
                    <p className="font-bold tabular">{usage.totals.fallbackCalls}</p>
                  </div>
                </div>
                {usage.byModel.map((m) => (
                  <div key={m.model} className="flex justify-between gap-3">
                    <span className="min-w-0 break-all font-mono text-[12px]">{m.model}</span>
                    <span className="shrink-0 tabular">
                      {formatUsd(m.costUsd)} · {m.calls}
                    </span>
                  </div>
                ))}
                <div className="flex flex-wrap gap-1.5 border-t border-border pt-3">
                  {usage.byTask.map((t) => (
                    <Badge key={t.task}>
                      {TASK_LABEL[t.task] ?? t.task}: {formatUsd(t.costUsd, 3)}
                    </Badge>
                  ))}
                </div>
              </div>
            </Card>
          ) : null}
        </div>
      </Avanzado>

      <Card className="flex items-start gap-3 p-4 text-[13px] text-muted">
        <ShieldCheck className="mt-0.5 size-4 shrink-0 text-success" />
        <p>Tus llaves se guardan cifradas y nunca se muestran completas. El agente se limita al negocio de la cuenta, como exige la política de Meta.</p>
      </Card>
    </div>
  );
}
