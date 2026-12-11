"use client";

import { useState } from "react";
import { Bot, FlaskConical, KeyRound, Plus, ShieldCheck, Sparkles, Trash2, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge, Card, CardHeader, Field, Input, Select, Skeleton, Switch, TagChip, Textarea } from "@/components/ui/primitives";
import { PageContainer, PageHeader } from "@/components/layout/page-header";
import { Mascot } from "@/components/brand/brand";
import { useActiveAccount } from "@/features/auth/store/session.store";
import { formatNumber, formatUsd } from "@/lib/format";
import { useAgentConfig, useAgentMutations, useAiUsage, useTrainingStats } from "../hooks/use-ai-agent";
import type { AgentConfigUpdate, Provider } from "../api/ai-agent.service";

const PROVIDERS: { value: Provider; label: string }[] = [
  { value: "anthropic", label: "Anthropic (Claude)" },
  { value: "openai", label: "OpenAI" },
  { value: "gemini", label: "Google Gemini" },
  { value: "openrouter", label: "OpenRouter" },
  { value: "mock", label: "Simulado (demo, sin costo real)" },
];

const TASK_LABEL: Record<string, string> = { REPLY: "Responder", SUGGEST: "Sugerir", SUMMARIZE: "Resumir", TAG: "Etiquetar", QUALIFY: "Calificar", LAB: "Laboratorio" };

export function AiAgentPage() {
  const account = useActiveAccount();
  const { data: cfg, isPending } = useAgentConfig();
  const { data: usage } = useAiUsage();
  const { data: training } = useTrainingStats();
  const { update, preview } = useAgentMutations();
  const [draft, setDraft] = useState<AgentConfigUpdate>({});
  const [keys, setKeys] = useState({ primary: "", fallback: "" });
  const [testMessage, setTestMessage] = useState("Hola, ¿cuánto cuesta el plan Pro? Estoy en Bogotá y lo quiero ya");
  const canEdit = account && ["OWNER", "ADMIN"].includes(account.role);

  if (isPending || !cfg) {
    return (
      <PageContainer>
        <Skeleton className="h-96 rounded-2xl" />
      </PageContainer>
    );
  }

  const v = { ...cfg, ...draft };
  const set = <K extends keyof AgentConfigUpdate>(k: K, val: AgentConfigUpdate[K]) => setDraft((d) => ({ ...d, [k]: val }));
  const dirty = Object.keys(draft).length > 0 || keys.primary || keys.fallback;
  const budgetPct = v.monthlyBudgetUsd ? Math.min(100, (cfg.monthSpendUsd / v.monthlyBudgetUsd) * 100) : 0;
  const sameProvider = v.primaryProvider === v.fallbackProvider && v.primaryProvider !== "mock";

  function save() {
    update.mutate(
      {
        ...draft,
        ...(keys.primary ? { primaryApiKey: keys.primary } : {}),
        ...(keys.fallback ? { fallbackApiKey: keys.fallback } : {}),
      },
      { onSuccess: () => (setKeys({ primary: "", fallback: "" }), setDraft({})) },
    );
  }

  return (
    <PageContainer className="space-y-6">
      <PageHeader
        title="Agente de IA"
        description="Uno por cuenta: responde, etiqueta, precalifica, califica y pasa a un asesor cuando la persona está lista para comprar."
        actions={
          canEdit ? (
            <Button variant="primary" onClick={save} disabled={!dirty} loading={update.isPending}>
              Guardar cambios
            </Button>
          ) : null
        }
      />

      <Card className="flex flex-wrap items-center gap-5 p-5">
        <Mascot pose="trabajando" size={84} />
        <div className="min-w-48 flex-1">
          <p className="font-display text-lg font-bold">{v.name}</p>
          <p className="text-sm text-muted">
            {v.enabled ? (v.trainingMode ? "En entrenamiento: propone la respuesta y una persona la envía o la corrige." : v.autoReply ? "Atiende solo y entrega a un asesor cuando hace falta." : "Solo sugiere respuestas al asesor.") : "Apagado en toda la cuenta."}
          </p>
        </div>
        <label className="flex items-center gap-3 text-sm">
          Responde solo <Switch checked={v.autoReply} onCheckedChange={(x) => set("autoReply", x)} disabled={!canEdit} label="Responde solo" />
        </label>
        <label className="flex items-center gap-3 text-sm font-medium">
          Encendido <Switch checked={v.enabled} onCheckedChange={(x) => set("enabled", x)} disabled={!canEdit} label="Agente encendido" />
        </label>
      </Card>

      <Card data-testid="entrenamiento">
        <CardHeader title="Entrenamiento" description="Con el entrenamiento activo la IA no escribe sola: deja su respuesta en el cuadro del chat y una persona la envía, la corrige o la descarta." />
        <div className="space-y-4 p-5">
          <label className="flex items-center justify-between gap-3 text-sm font-medium">
            Modo entrenamiento <Switch checked={v.trainingMode} onCheckedChange={(x) => set("trainingMode", x)} disabled={!canEdit} label="Modo entrenamiento" />
          </label>
          {training && training.resolved > 0 && training.accuracy !== null ? (
            <div className="space-y-2">
              <p className="font-display text-2xl font-bold" data-testid="acierto">
                {Math.round(training.accuracy * 100)} % de acierto
              </p>
              <p className="text-sm text-muted">
                {training.hits} de las últimas {training.resolved} respuestas se enviaron igual o con un cambio pequeño.
              </p>
              <p className="text-sm" data-testid="recomendacion">
                {training.ready
                  ? "Ya acierta lo suficiente: puedes apagar el entrenamiento y encender «Responde solo». Tú decides cuándo."
                  : `Todavía no es momento de dejarla sola: hacen falta al menos 30 respuestas revisadas y 90 % de acierto (van ${training.resolved}).`}
              </p>
            </div>
          ) : (
            <p className="text-sm text-muted" data-testid="sin-datos-entrenamiento">
              Aún no hay respuestas revisadas. Enciende el entrenamiento y la IA irá dejando sus propuestas en los chats nuevos.
            </p>
          )}
        </div>
      </Card>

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

          <Card>
            <CardHeader title="Modelos" description="Siempre dos: principal y de respaldo, idealmente de proveedores distintos. El respaldo entra solo si el principal falla." />
            <div className="grid gap-5 p-5 md:grid-cols-2">
              {(["primary", "fallback"] as const).map((slot) => {
                const provider = slot === "primary" ? v.primaryProvider : v.fallbackProvider;
                const model = slot === "primary" ? v.primaryModel : v.fallbackModel;
                const masked = slot === "primary" ? cfg.primaryApiKey : cfg.fallbackApiKey;
                const suggestions = cfg.providers[provider] ?? [];
                return (
                  <div key={slot} className="space-y-3 rounded-xl border border-border p-4">
                    <div className="flex items-center gap-2">
                      <Bot className="size-4 text-brand" />
                      <p className="font-semibold">{slot === "primary" ? "Principal" : "Respaldo"}</p>
                    </div>
                    <Field label="Proveedor">
                      <Select
                        value={provider}
                        disabled={!canEdit}
                        onChange={(e) => {
                          const p = e.target.value as Provider;
                          const first = cfg.providers[p]?.[0] ?? "";
                          if (slot === "primary") setDraft((d) => ({ ...d, primaryProvider: p, primaryModel: first }));
                          else setDraft((d) => ({ ...d, fallbackProvider: p, fallbackModel: first }));
                        }}
                      >
                        {PROVIDERS.map((p) => (
                          <option key={p.value} value={p.value}>
                            {p.label}
                          </option>
                        ))}
                      </Select>
                    </Field>
                    <Field label="Modelo">
                      <Input list={`models-${slot}`} value={model} onChange={(e) => set(slot === "primary" ? "primaryModel" : "fallbackModel", e.target.value)} disabled={!canEdit} />
                      <datalist id={`models-${slot}`}>
                        {suggestions.map((m) => (
                          <option key={m} value={m} />
                        ))}
                      </datalist>
                    </Field>
                    {provider !== "mock" ? (
                      <Field label="Llave propia (opcional)" hint={masked ? `Guardada y cifrada: ${masked}` : "Sin llave propia: se usa la de la plataforma"}>
                        <div className="relative">
                          <KeyRound className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
                          <Input type="password" value={keys[slot]} onChange={(e) => setKeys((k) => ({ ...k, [slot]: e.target.value }))} placeholder="sk-…" className="pl-9" disabled={!canEdit} />
                        </div>
                      </Field>
                    ) : null}
                  </div>
                );
              })}
              {sameProvider ? <p className="text-[13px] text-warning md:col-span-2">Recomendado: usa un proveedor distinto para el respaldo, así una caída de uno no deja chats sin respuesta.</p> : null}
            </div>
          </Card>
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader title="Probar el agente" description="Sin enviar mensajes reales" />
            <div className="space-y-3 p-5">
              <Textarea value={testMessage} onChange={(e) => setTestMessage(e.target.value)} rows={3} />
              <Button className="w-full" onClick={() => preview.mutate(testMessage)} loading={preview.isPending}>
                <FlaskConical /> Probar
              </Button>
              {preview.data ? (
                <div className="animate-slide-up space-y-3 rounded-xl bg-surface-2 p-3 text-[13px]">
                  <div className="rounded-xl rounded-tr-md bg-bubble-out px-3 py-2">{preview.data.reply || <i className="text-muted">(sin texto)</i>}</div>
                  <div className="flex flex-wrap gap-1.5">
                    {preview.data.tags.map((t) => (
                      <TagChip key={t} name={t} ai color="#e52228" />
                    ))}
                  </div>
                  <p>
                    Puntaje <b>{preview.data.score}</b> · {preview.data.handoff ? <Badge tone="brand">Pasa a asesor: {preview.data.handoffReason}</Badge> : <Badge>Sigue la IA</Badge>}
                  </p>
                  <p className="text-muted">{preview.data.summary}</p>
                  <p className="text-[11px] text-muted">
                    {preview.data.model}
                    {preview.data.isFallback ? " (respaldo)" : ""} · {formatUsd(preview.data.costUsd, 5)}
                  </p>
                </div>
              ) : null}
            </div>
          </Card>

          <Card>
            <CardHeader title="Control de gasto" description="Cada cuenta decide cuánto gastar en IA y cuándo parar" />
            <div className="space-y-4 p-5">
              <div>
                <div className="mb-1.5 flex justify-between text-[13px]">
                  <span className="flex items-center gap-1.5">
                    <Wallet className="size-4 text-muted" /> Este mes
                  </span>
                  <span className="font-semibold tabular">
                    {formatUsd(cfg.monthSpendUsd, 2)} {v.monthlyBudgetUsd ? `de ${formatUsd(v.monthlyBudgetUsd, 0)}` : ""}
                  </span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-surface-2">
                  <div className="h-full rounded-full bg-brand transition-all" style={{ width: `${budgetPct}%` }} />
                </div>
              </div>
              <Field label="Tope mensual (USD)" hint="Al llegar al tope, las conversaciones pasan a un asesor.">
                <Input type="number" min={0} value={v.monthlyBudgetUsd ?? ""} onChange={(e) => set("monthlyBudgetUsd", e.target.value === "" ? null : Number(e.target.value))} disabled={!canEdit} placeholder="Sin tope" />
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
                  <div key={m.model} className="flex justify-between">
                    <span className="font-mono text-[12px]">{m.model}</span>
                    <span className="tabular">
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

          <Card className="flex items-start gap-3 p-4 text-[13px] text-muted">
            <ShieldCheck className="mt-0.5 size-4 shrink-0 text-success" />
            <p>
              Las llaves se guardan cifradas (AES-256-GCM) y nunca se muestran completas. El agente se limita al negocio de la cuenta, como exige la política de Meta.
              <Sparkles className="ml-1 inline size-3.5 text-brand" />
            </p>
          </Card>
        </div>
      </div>
    </PageContainer>
  );
}
