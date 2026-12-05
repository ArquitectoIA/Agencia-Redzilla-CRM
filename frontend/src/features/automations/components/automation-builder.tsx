"use client";

import "@xyflow/react/dist/style.css";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useMemo, useRef, useState } from "react";
import {
  addEdge,
  Background,
  BackgroundVariant,
  Controls,
  Handle,
  Position,
  ReactFlow,
  ReactFlowProvider,
  useEdgesState,
  useNodesState,
  type Connection,
  type Edge,
  type Node,
  type NodeProps,
} from "@xyflow/react";
import { ArrowLeft, Clock, GitBranch, Play, Trash2, Zap } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge, Card, Field, Input, Select, Switch, Textarea } from "@/components/ui/primitives";
import { useTags } from "@/features/contacts/hooks/use-contacts";
import { usePipelines } from "@/features/pipeline/hooks/use-pipeline";
import { useTemplates } from "@/features/inbox/hooks/use-inbox";
import type { MessageTemplate } from "@/features/inbox/types";
import { fullDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useAutomation, useAutomationMutations } from "../hooks/use-automations";
import { ACTION_LABEL, CONDITION_LABEL, TRIGGER_LABEL, type Automation, type AutomationTrigger, type NodeData, type TriggerType } from "../types";

type FlowNode = Node<NodeData & Record<string, unknown>>;

/** Las que una automatización puede enviar sola: aprobadas, admitidas, con un dato como máximo y sin archivo por elegir. */
function automatable(templates: MessageTemplate[] | undefined) {
  const usable = (templates ?? []).filter((t) => t.status === "APPROVED" && !t.structure.unsupported && !t.structure.needsMedia && t.structure.slots.length <= 1);
  return [...new Map(usable.map((t) => [`${t.name}|${t.language}`, t])).values()];
}

/** La plantilla guardada en el paso no está entre las que se pueden elegir. */
function savedOnly(step: { templateName?: string; templateLanguage?: string }, templates: MessageTemplate[] | undefined) {
  return !!step.templateName && !automatable(templates).some((t) => t.name === step.templateName && t.language === step.templateLanguage);
}

function describe(d: NodeData, trigger: AutomationTrigger): string {
  if (d.kind === "trigger") return TRIGGER_LABEL[trigger.type] + (trigger.keywords?.length ? ` · «${trigger.keywords.join("», «")}»` : trigger.tagName ? ` · ${trigger.tagName}` : trigger.stageName ? ` · ${trigger.stageName}` : "");
  if (d.kind === "condition") return `${CONDITION_LABEL[d.field]}${d.value ? ` «${d.value}»` : ""}`;
  if (d.kind === "wait") return d.minutes >= 60 ? `${Math.round((d.minutes / 60) * 10) / 10} horas` : `${d.minutes} minutos`;
  const extra = d.text ?? d.tagName ?? d.stageName ?? d.templateName ?? d.url ?? "";
  return `${ACTION_LABEL[d.action]}${extra ? `: ${extra}` : ""}`;
}

const STYLE = {
  trigger: { icon: Zap, label: "Disparador", cls: "border-brand bg-brand text-white" },
  condition: { icon: GitBranch, label: "Condición", cls: "border-info/50 bg-surface" },
  wait: { icon: Clock, label: "Espera", cls: "border-warning/50 bg-surface" },
  action: { icon: Play, label: "Acción", cls: "border-border bg-surface" },
};

function FlowCard({ data, selected }: NodeProps<FlowNode>) {
  const s = STYLE[data.kind];
  const Icon = s.icon;
  const trigger = (data as unknown as { __trigger: AutomationTrigger }).__trigger;
  return (
    <div className={cn("w-64 rounded-xl border-2 px-3.5 py-2.5 shadow-card", s.cls, selected && "ring-4 ring-brand/25")}>
      {data.kind !== "trigger" ? <Handle type="target" position={Position.Top} className="!size-2.5 !bg-muted" /> : null}
      <p className={cn("flex items-center gap-1.5 text-[11px] font-bold tracking-wide uppercase", data.kind === "trigger" ? "text-white/80" : "text-muted")}>
        <Icon className="size-3.5" /> {s.label}
      </p>
      <p className="mt-0.5 line-clamp-3 text-[13px] font-medium">{describe(data as NodeData, trigger)}</p>
      {data.kind === "condition" ? (
        <>
          <Handle id="yes" type="source" position={Position.Bottom} style={{ left: "28%" }} className="!size-2.5 !bg-success" />
          <Handle id="no" type="source" position={Position.Bottom} style={{ left: "72%" }} className="!size-2.5 !bg-danger" />
          <div className="mt-1 flex justify-between px-6 text-[10px] font-bold">
            <span className="text-success">SÍ</span>
            <span className="text-danger">NO</span>
          </div>
        </>
      ) : (
        <Handle type="source" position={Position.Bottom} className={cn("!size-2.5", data.kind === "trigger" ? "!bg-white" : "!bg-muted")} />
      )}
    </div>
  );
}

const nodeTypes = { card: FlowCard };

const PALETTE: { label: string; data: NodeData }[] = [
  { label: "Condición", data: { kind: "condition", field: "message_contains", value: "" } },
  { label: "Espera", data: { kind: "wait", minutes: 60 } },
  { label: "Enviar mensaje", data: { kind: "action", action: "send_message", text: "" } },
  { label: "Enviar plantilla", data: { kind: "action", action: "send_template" } },
  { label: "Poner etiqueta", data: { kind: "action", action: "add_tag" } },
  { label: "Mover de etapa", data: { kind: "action", action: "move_stage" } },
  { label: "Asignar por turno", data: { kind: "action", action: "assign_round_robin" } },
  { label: "Pasar a asesor", data: { kind: "action", action: "handoff" } },
  { label: "Nota interna", data: { kind: "action", action: "internal_note", text: "" } },
  { label: "Webhook", data: { kind: "action", action: "webhook", url: "https://" } },
];

function Builder({ id, automation }: { id: string; automation?: Automation }) {
  const router = useRouter();
  const isNew = id === "nueva";
  const { create, update, remove } = useAutomationMutations();
  const { data: tags } = useTags();
  const { data: pipelines } = usePipelines();
  const { data: templates } = useTemplates();
  const [name, setName] = useState(automation?.name ?? "Nueva automatización");
  const [trigger, setTrigger] = useState<AutomationTrigger>(automation?.trigger ?? { type: "MESSAGE_RECEIVED", keywords: [] });
  const [isActive, setIsActive] = useState(automation?.isActive ?? false);
  const [nodes, setNodes, onNodesChange] = useNodesState<FlowNode>(
    automation?.graph.nodes.map((n) => ({ ...n, type: "card", data: n.data as FlowNode["data"] })) ?? [{ id: "t", type: "card", position: { x: 0, y: 0 }, data: { kind: "trigger" } }],
  );
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>(automation?.graph.edges.map((e) => ({ ...e, sourceHandle: e.sourceHandle ?? undefined, animated: true })) ?? []);
  const [selectedId, setSelectedId] = useState<string | null>("t");
  const counter = useRef(nodes.length);

  // Los nodos necesitan el disparador para describirse.
  const viewNodes = useMemo(() => nodes.map((n) => ({ ...n, data: { ...n.data, __trigger: trigger } })), [nodes, trigger]);
  const selected = nodes.find((n) => n.id === selectedId);
  const stageNames = pipelines?.[0]?.stages.filter((s) => s.kind === "OPEN").map((s) => s.name) ?? [];

  const onConnect = useCallback((c: Connection) => setEdges((eds) => addEdge({ ...c, animated: true }, eds)), [setEdges]);

  function addNode(data: NodeData) {
    const last = nodes.reduce((a, b) => (b.position.y > a.position.y ? b : a), nodes[0]);
    counter.current += 1;
    const nid = `n${counter.current}_${nodes.length}`;
    setNodes((ns) => [...ns, { id: nid, type: "card", position: { x: last.position.x, y: last.position.y + 150 }, data: data as FlowNode["data"] }]);
    if (last.data.kind !== "condition") setEdges((es) => [...es, { id: `e${nid}`, source: last.id, target: nid, animated: true }]);
    setSelectedId(nid);
  }

  function patchSelected(patch: Partial<NodeData>) {
    setNodes((ns) => ns.map((n) => (n.id === selectedId ? { ...n, data: { ...n.data, ...patch } as FlowNode["data"] } : n)));
  }

  function save() {
    const payload = {
      name,
      trigger,
      isActive,
      graph: {
        nodes: nodes.map((n) => ({ id: n.id, position: n.position, data: n.data as NodeData })),
        edges: edges.map((e) => ({ id: e.id, source: e.source, target: e.target, sourceHandle: e.sourceHandle ?? null })),
      },
    };
    if (isNew) create.mutate(payload, { onSuccess: (a) => (toast.success("Automatización creada"), router.replace(`/automatizaciones/${a.id}`)) });
    else update.mutate({ id, ...payload }, { onSuccess: () => toast.success("Automatización guardada") });
  }

  return (
    <div className="flex h-full flex-col">
      <header className="flex flex-wrap items-center gap-3 border-b border-border bg-surface px-4 py-3">
        <Link href="/automatizaciones" className="rounded-md p-1.5 text-muted hover:bg-surface-2" aria-label="Volver">
          <ArrowLeft className="size-5" />
        </Link>
        <Input value={name} onChange={(e) => setName(e.target.value)} className="h-9 max-w-md font-semibold" />
        <label className="ml-auto flex items-center gap-2 text-sm">
          {isActive ? <Badge tone="success">Activa</Badge> : <Badge>Apagada</Badge>}
          <Switch checked={isActive} onCheckedChange={setIsActive} label="Activa" />
        </label>
        {!isNew ? (
          <Button variant="ghost" size="icon" onClick={() => remove.mutate(id, { onSuccess: () => router.replace("/automatizaciones") })} aria-label="Eliminar">
            <Trash2 />
          </Button>
        ) : null}
        <Button variant="primary" onClick={save} loading={create.isPending || update.isPending}>
          Guardar
        </Button>
      </header>
      <div className="flex min-h-0 flex-1">
        <aside className="scroll-thin hidden w-52 shrink-0 space-y-1 overflow-y-auto border-r border-border bg-surface p-3 md:block">
          <p className="px-1 pb-1 text-[11px] font-semibold tracking-wide text-muted uppercase">Agregar paso</p>
          {PALETTE.map((p) => (
            <button key={p.label} onClick={() => addNode(p.data)} className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[13px] hover:bg-surface-2">
              {(() => {
                const Icon = STYLE[p.data.kind].icon;
                return <Icon className="size-4 text-muted" />;
              })()}
              {p.label}
            </button>
          ))}
        </aside>
        <div className="min-w-0 flex-1 bg-background">
          <ReactFlow
            nodes={viewNodes}
            edges={edges}
            nodeTypes={nodeTypes}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onConnect={onConnect}
            onNodeClick={(_, n) => setSelectedId(n.id)}
            onPaneClick={() => setSelectedId(null)}
            fitView
            fitViewOptions={{ maxZoom: 1 }}
            proOptions={{ hideAttribution: true }}
          >
            <Background variant={BackgroundVariant.Dots} gap={18} color="var(--border)" />
            <Controls showInteractive={false} />
          </ReactFlow>
        </div>
        <aside className="scroll-thin w-80 shrink-0 space-y-4 overflow-y-auto border-l border-border bg-surface p-4">
          {selected ? (
            <>
              <p className="font-display font-bold">{STYLE[selected.data.kind].label}</p>
              {selected.data.kind === "trigger" ? (
                <div className="space-y-3">
                  <Field label="Cuando…">
                    <Select value={trigger.type} onChange={(e) => setTrigger({ type: e.target.value as TriggerType })}>
                      {Object.entries(TRIGGER_LABEL).map(([k, l]) => (
                        <option key={k} value={k}>
                          {l}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  {trigger.type === "MESSAGE_RECEIVED" ? (
                    <Field label="Palabras clave" hint="Separadas por coma. Vacío = cualquier mensaje.">
                      <Input value={trigger.keywords?.join(", ") ?? ""} onChange={(e) => setTrigger({ ...trigger, keywords: e.target.value.split(",").map((k) => k.trim()).filter(Boolean) })} placeholder="precio, cuánto" />
                    </Field>
                  ) : null}
                  {trigger.type === "TAG_ADDED" ? (
                    <Field label="Etiqueta">
                      <Select value={trigger.tagName ?? ""} onChange={(e) => setTrigger({ ...trigger, tagName: e.target.value || undefined })}>
                        <option value="">Cualquiera</option>
                        {tags?.map((t) => (
                          <option key={t.id}>{t.name}</option>
                        ))}
                      </Select>
                    </Field>
                  ) : null}
                  {trigger.type === "STAGE_CHANGED" ? (
                    <Field label="Etapa">
                      <Select value={trigger.stageName ?? ""} onChange={(e) => setTrigger({ ...trigger, stageName: e.target.value || undefined })}>
                        <option value="">Cualquiera</option>
                        {pipelines?.[0]?.stages.map((s) => (
                          <option key={s.id}>{s.name}</option>
                        ))}
                      </Select>
                    </Field>
                  ) : null}
                </div>
              ) : null}
              {selected.data.kind === "condition" ? (
                <div className="space-y-3">
                  <Field label="Si…">
                    <Select value={selected.data.field} onChange={(e) => patchSelected({ field: e.target.value as never })}>
                      {Object.entries(CONDITION_LABEL).map(([k, l]) => (
                        <option key={k} value={k}>
                          {l}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  {selected.data.field !== "within_business_hours" ? (
                    <Field label="Valor" hint={selected.data.field === "channel_type" ? "whatsapp, webchat, instagram…" : undefined}>
                      <Input value={selected.data.value ?? ""} onChange={(e) => patchSelected({ value: e.target.value })} />
                    </Field>
                  ) : null}
                  <p className="text-[12px] text-muted">Conecta la salida verde (sí) y la roja (no) a los siguientes pasos.</p>
                </div>
              ) : null}
              {selected.data.kind === "wait" ? (
                <Field label="Esperar (minutos)">
                  <Input type="number" min={1} value={selected.data.minutes} onChange={(e) => patchSelected({ minutes: Number(e.target.value) })} />
                </Field>
              ) : null}
              {selected.data.kind === "action" ? (
                <div className="space-y-3">
                  <Field label="Acción">
                    <Select value={selected.data.action} onChange={(e) => patchSelected({ action: e.target.value as never })}>
                      {Object.entries(ACTION_LABEL).map(([k, l]) => (
                        <option key={k} value={k}>
                          {l}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  {["send_message", "internal_note"].includes(selected.data.action) ? (
                    <Field label="Texto">
                      <Textarea value={selected.data.text ?? ""} onChange={(e) => patchSelected({ text: e.target.value })} rows={4} />
                    </Field>
                  ) : null}
                  {selected.data.action === "send_template" ? (
                    <Field label="Plantilla" hint={
                        <>
                          Solo se envía si es de la cuenta de WhatsApp del número y tiene como mucho un dato (se pone el nombre). Si lleva imagen, video o documento, necesita un archivo fijo: se pone en{" "}
                          <Link href="/ajustes?tab=canales" className="font-medium text-brand underline">
                            Ajustes → Canales
                          </Link>
                          .
                        </>
                      }>
                      <Select
                        value={selected.data.templateName ? `${selected.data.templateName}|${selected.data.templateLanguage ?? ""}` : ""}
                        onChange={(e) => {
                          const [templateName, templateLanguage] = e.target.value.split("|");
                          patchSelected({ templateName, templateLanguage: templateLanguage || undefined });
                        }}
                      >
                        <option value="">Elige una plantilla</option>
                        {/* La elegida se sigue viendo aunque ya no se pueda enviar, o se haya guardado sin idioma. */}
                        {savedOnly(selected.data, templates) ? (
                          <option value={`${selected.data.templateName}|${selected.data.templateLanguage ?? ""}`}>
                            {selected.data.templateName}
                            {selected.data.templateLanguage ? ` · ${selected.data.templateLanguage} (ya no disponible)` : ""}
                          </option>
                        ) : null}
                        {automatable(templates).map((t) => (
                          <option key={`${t.name}|${t.language}`} value={`${t.name}|${t.language}`}>
                            {t.name} · {t.language}
                          </option>
                        ))}
                      </Select>
                    </Field>
                  ) : null}
                  {selected.data.action === "add_tag" ? (
                    <Field label="Etiqueta">
                      <Select value={selected.data.tagName ?? ""} onChange={(e) => patchSelected({ tagName: e.target.value })}>
                        <option value="">Elige una etiqueta</option>
                        {tags?.map((t) => (
                          <option key={t.id}>{t.name}</option>
                        ))}
                      </Select>
                    </Field>
                  ) : null}
                  {selected.data.action === "move_stage" ? (
                    <Field label="Etapa">
                      <Select value={selected.data.stageName ?? ""} onChange={(e) => patchSelected({ stageName: e.target.value })}>
                        <option value="">Elige una etapa</option>
                        {stageNames.map((s) => (
                          <option key={s}>{s}</option>
                        ))}
                      </Select>
                    </Field>
                  ) : null}
                  {selected.data.action === "webhook" ? (
                    <Field label="URL" hint="Se envía un POST firmado (x-redzy-signature)">
                      <Input value={selected.data.url ?? ""} onChange={(e) => patchSelected({ url: e.target.value })} />
                    </Field>
                  ) : null}
                </div>
              ) : null}
              {selected.data.kind !== "trigger" ? (
                <Button
                  variant="ghost"
                  size="sm"
                  className="text-danger"
                  onClick={() => {
                    setNodes((ns) => ns.filter((n) => n.id !== selectedId));
                    setEdges((es) => es.filter((e) => e.source !== selectedId && e.target !== selectedId));
                    setSelectedId(null);
                  }}
                >
                  <Trash2 /> Quitar paso
                </Button>
              ) : null}
            </>
          ) : (
            <p className="text-sm text-muted">Selecciona un paso para editarlo, o agrega uno desde la izquierda.</p>
          )}
          {automation?.runs?.length ? (
            <Card className="p-3">
              <p className="mb-2 text-[12px] font-semibold text-muted uppercase">Últimas ejecuciones</p>
              <ul className="space-y-1.5 text-[12px]">
                {automation.runs.slice(0, 6).map((r) => (
                  <li key={r.id} className="flex justify-between gap-2">
                    <span className="text-muted">{fullDate(r.createdAt)}</span>
                    <Badge tone={r.status === "COMPLETED" ? "success" : r.status === "FAILED" ? "danger" : "warning"}>{r.status.toLowerCase()}</Badge>
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}
        </aside>
      </div>
    </div>
  );
}

export function AutomationBuilder({ id }: { id: string }) {
  const { data: automation, isPending } = useAutomation(id);
  if (id !== "nueva" && (isPending || !automation)) {
    return <div className="grid h-full place-items-center text-sm text-muted">Cargando automatización…</div>;
  }
  return (
    <ReactFlowProvider>
      <Builder key={automation?.id ?? "nueva"} id={id} automation={automation} />
    </ReactFlowProvider>
  );
}
