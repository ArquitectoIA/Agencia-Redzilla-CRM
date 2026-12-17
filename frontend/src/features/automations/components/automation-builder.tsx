"use client";

import "@xyflow/react/dist/style.css";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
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
import { ArrowLeft, Clock, CornerDownRight, GitBranch, MessageSquareMore, Play, Plus, Trash2, Zap } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { HojaInferior } from "@/components/ui/hoja-inferior";
import { Badge, Card, Field, Input, Select, Switch, Textarea } from "@/components/ui/primitives";
import { plantillaYaNoDisponible, plantillasAutomaticas } from "../lib/plantillas-automaticas";
import { useSequences } from "@/features/sequences/hooks/use-sequences";
import { useTags } from "@/features/contacts/hooks/use-contacts";
import { usePipelines } from "@/features/pipeline/hooks/use-pipeline";
import { useTemplates } from "@/features/inbox/hooks/use-inbox";
import { fullDate } from "@/lib/format";
import { ANCHO, useMediaQuery } from "@/lib/use-media";
import { cn } from "@/lib/utils";
import { useAutomation, useAutomationMutations } from "../hooks/use-automations";
import { PreguntaEditor } from "./pregunta-editor";
import { armarLista, claveDeHueco, huecoDeClave, huecoPorDefecto, huecosPosibles, posicionNueva, primeraSalidaDe, quitarPaso, salidasDe, unirNuevo, type Fila, type Hueco } from "../lib/lista-de-pasos";
import { ACTION_LABEL, CONDITION_LABEL, SALIDA_SIN_RESPUESTA, TRIGGER_LABEL, salidaDeBoton, type Automation, type AutomationTrigger, type NodeData, type TriggerType } from "../types";

type FlowNode = Node<NodeData & Record<string, unknown>>;
const automatable = plantillasAutomaticas;
const savedOnly = plantillaYaNoDisponible;


function describe(d: NodeData, trigger: AutomationTrigger): string {
  if (d.kind === "trigger") return TRIGGER_LABEL[trigger.type] + (trigger.keywords?.length ? ` · «${trigger.keywords.join("», «")}»` : trigger.tagName ? ` · ${trigger.tagName}` : trigger.stageName ? ` · ${trigger.stageName}` : "");
  if (d.kind === "condition") return `${CONDITION_LABEL[d.field]}${d.value ? ` «${d.value}»` : ""}`;
  if (d.kind === "question") return `«${d.text || "Escribe la pregunta"}» · ${d.buttons.map((b) => b.title || "…").join(" / ")}`;
  if (d.kind === "wait") return d.minutes >= 60 ? `${Math.round((d.minutes / 60) * 10) / 10} horas` : `${d.minutes} minutos`;
  const extra = d.text ?? d.tagName ?? d.stageName ?? d.templateName ?? d.url ?? "";
  return `${ACTION_LABEL[d.action]}${extra ? `: ${extra}` : ""}`;
}

/** Nombre y color de un camino que sale de un paso, para la lista y el lienzo. */
function ramaInfo(salida: string, data: NodeData | undefined): { texto: string; cls: string } {
  if (salida === "yes") return { texto: "SÍ", cls: "text-success" };
  if (salida === "no") return { texto: "NO", cls: "text-danger" };
  if (salida === SALIDA_SIN_RESPUESTA) return { texto: "NO RESPONDIÓ", cls: "text-foreground" };
  const boton = data?.kind === "question" ? data.buttons.find((b) => salidaDeBoton(b.id) === salida) : undefined;
  return { texto: boton?.title ? `BOTÓN «${boton.title}»` : "BOTÓN", cls: "text-brand" };
}

const STYLE = {
  trigger: { icon: Zap, label: "Disparador", cls: "border-brand bg-brand text-white" },
  condition: { icon: GitBranch, label: "Condición", cls: "border-info/50 bg-surface" },
  wait: { icon: Clock, label: "Espera", cls: "border-warning/50 bg-surface" },
  question: { icon: MessageSquareMore, label: "Preguntar", cls: "border-brand/50 bg-surface" },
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
      ) : data.kind === "question" ? (
        <>
          {(salidasDe(data) ?? []).map((salida, i, todas) => (
            <Handle key={salida} id={salida} type="source" position={Position.Bottom} style={{ left: `${((i + 0.5) / todas.length) * 100}%` }} className={cn("!size-2.5", salida === SALIDA_SIN_RESPUESTA ? "!bg-muted" : "!bg-brand")} />
          ))}
          <div className="mt-1 flex text-[10px] font-bold">
            {(salidasDe(data) ?? []).map((salida) => (
              <span key={salida} className={cn("min-w-0 flex-1 truncate text-center", ramaInfo(salida, data as NodeData).cls)}>
                {salida === SALIDA_SIN_RESPUESTA ? "SIN RESP." : (data as Extract<NodeData, { kind: "question" }>).buttons.find((b) => salidaDeBoton(b.id) === salida)?.title || "…"}
              </span>
            ))}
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
  { label: "Preguntar con botones", data: { kind: "question", text: "", buttons: [{ id: "b1", title: "Sí" }, { id: "b2", title: "No" }], field: "respuesta", timeoutMinutes: 60 } },
  { label: "Enviar mensaje", data: { kind: "action", action: "send_message", text: "" } },
  { label: "Enviar plantilla", data: { kind: "action", action: "send_template" } },
  { label: "Poner etiqueta", data: { kind: "action", action: "add_tag" } },
  { label: "Mover de etapa", data: { kind: "action", action: "move_stage" } },
  { label: "Asignar por turno", data: { kind: "action", action: "assign_round_robin" } },
  { label: "Pasar a asesor", data: { kind: "action", action: "handoff" } },
  { label: "Nota interna", data: { kind: "action", action: "internal_note", text: "" } },
  { label: "Iniciar secuencia", data: { kind: "action", action: "start_sequence" } },
  { label: "Webhook", data: { kind: "action", action: "webhook", url: "https://" } },
];

function Builder({ id, automation }: { id: string; automation?: Automation }) {
  const router = useRouter();
  const isNew = id === "nueva";
  const { create, update, remove } = useAutomationMutations();
  const { data: tags } = useTags();
  const { data: pipelines } = usePipelines();
  const { data: templates } = useTemplates();
  const { data: sequences } = useSequences();
  // Redzy abre el constructor con el nombre ya puesto (D1).
  const enlace = useSearchParams();
  const [name, setName] = useState(automation?.name ?? (isNew ? enlace.get("nombre")?.slice(0, 80) : null) ?? "Nueva automatización");
  const [trigger, setTrigger] = useState<AutomationTrigger>(automation?.trigger ?? { type: "MESSAGE_RECEIVED", keywords: [] });
  const [isActive, setIsActive] = useState(automation?.isActive ?? false);
  const [nodes, setNodes, onNodesChange] = useNodesState<FlowNode>(
    automation?.graph.nodes.map((n) => ({ ...n, type: "card", data: n.data as FlowNode["data"] })) ?? [{ id: "t", type: "card", position: { x: 0, y: 0 }, data: { kind: "trigger" } }],
  );
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>(automation?.graph.edges.map((e) => ({ ...e, sourceHandle: e.sourceHandle ?? undefined, animated: true })) ?? []);
  const [selectedId, setSelectedId] = useState<string | null>("t");
  const counter = useRef(nodes.length);
  const escritorio = useMediaQuery(ANCHO.escritorio);
  // Solo celular: la hoja que edita un paso y la que elige qué paso agregar y dónde (null = cerrada).
  const [editando, setEditando] = useState(false);
  const [agregandoEn, setAgregandoEn] = useState<Hueco | null>(null);
  const lista = useMemo(() => armarLista(nodes, edges), [nodes, edges]);
  const huecos = useMemo(() => huecosPosibles(nodes, lista.filas), [nodes, lista.filas]);

  // Los nodos necesitan el disparador para describirse.
  const viewNodes = useMemo(() => nodes.map((n) => ({ ...n, data: { ...n.data, __trigger: trigger } })), [nodes, trigger]);
  const selected = nodes.find((n) => n.id === selectedId);
  const stageNames = pipelines?.[0]?.stages.filter((s) => s.kind === "OPEN").map((s) => s.name) ?? [];

  const onConnect = useCallback((c: Connection) => setEdges((eds) => addEdge({ ...c, animated: true }, eds)), [setEdges]);

  /** Agrega un paso en un hueco (por defecto, al final del camino principal) y lo deja elegido para editarlo. */
  function addNode(data: NodeData, hueco = huecoPorDefecto(huecos, edges)) {
    counter.current += 1;
    const nid = `n${counter.current}_${nodes.length}`;
    const destino = hueco ?? { desde: "t", salida: null };
    setNodes((ns) => [...ns, { id: nid, type: "card", position: posicionNueva(ns, destino), data: data as FlowNode["data"] }]);
    setEdges((es) => unirNuevo(es, destino, nid, primeraSalidaDe(data)));
    setSelectedId(nid);
    return nid;
  }

  /** Quita un paso y vuelve a unir el anterior con el siguiente, para que el flujo no quede cortado. */
  function quitar(id: string) {
    const r = quitarPaso(nodes, edges, id);
    setNodes(r.nodes as FlowNode[]);
    setEdges(r.edges);
    setSelectedId(null);
    setEditando(false);
    if (r.dejoSueltos) toast.info("Los pasos de sus caminos quedaron sin unir. Mira «Sin unir» abajo en la lista.");
  }

  function patchSelected(patch: Partial<NodeData>) {
    setNodes((ns) => ns.map((n) => (n.id === selectedId ? { ...n, data: { ...n.data, ...patch } as FlowNode["data"] } : n)));
  }

  /** Quita un botón de la pregunta elegida y los caminos que salían de él (ya no hay botón al que atarlos). */
  function quitarBoton(botonId: string) {
    const paso = selectedId;
    if (!paso) return;
    setNodes((ns) => ns.map((n) => (n.id === paso && n.data.kind === "question" ? { ...n, data: { ...n.data, buttons: n.data.buttons.filter((b) => b.id !== botonId) } as FlowNode["data"] } : n)));
    setEdges((es) => es.filter((e) => !(e.source === paso && e.sourceHandle === salidaDeBoton(botonId))));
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
  const panel = (
    <>
          {selected ? (
            <>
              <p className="font-display font-bold max-md:hidden">{STYLE[selected.data.kind].label}</p>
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
              {selected.data.kind === "question" ? <PreguntaEditor data={selected.data as Extract<NodeData, { kind: "question" }>} onChange={(patch) => patchSelected(patch)} onQuitarBoton={quitarBoton} /> : null}
              {selected.data.kind === "wait" ? (
                <Field label="Esperar (minutos)">
                  <Input type="number" inputMode="numeric" min={1} value={selected.data.minutes} onChange={(e) => patchSelected({ minutes: Number(e.target.value) })} />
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
                  {selected.data.action === "start_sequence" ? (
                    <Field label="Secuencia" hint="El contacto entra a esta secuencia (si está encendida y no pidió dejar de recibir mensajes).">
                      <Select value={selected.data.sequenceId ?? ""} onChange={(e) => patchSelected({ sequenceId: e.target.value })}>
                        <option value="">Elige una secuencia</option>
                        {sequences?.map((q) => (
                          <option key={q.id} value={q.id}>
                            {q.name}
                            {q.isActive ? "" : " (apagada)"}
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
                      <Input type="url" inputMode="url" value={selected.data.url ?? ""} onChange={(e) => patchSelected({ url: e.target.value })} />
                    </Field>
                  ) : null}
                </div>
              ) : null}
              {selected.data.kind !== "trigger" ? (
                <Button
                  variant="ghost"
                  size="sm"
                  className="text-danger max-md:h-11"
                  onClick={() => quitar(selected.id)}
                >
                  <Trash2 /> Quitar paso
                </Button>
              ) : null}
            </>
          ) : (
            <p className="text-sm text-muted">Selecciona un paso para editarlo, o agrega uno desde la izquierda.</p>
          )}
    </>
  );
  const ejecuciones = (
    <>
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
    </>
  );

  const pasoDe = (id: string) => nodes.find((n) => n.id === id);
  const abrirPaso = (id: string) => {
    setSelectedId(id);
    setEditando(true);
  };

  function filaDeLista(f: Fila, i: number) {
    const sangria = { marginLeft: `${Math.min(f.nivel, 4) * 14}px` };
    if (f.tipo === "hueco") {
      return (
        <li key={`h${i}`} style={sangria}>
          {f.hueco.salida ? <p className={cn("mb-1 text-[11px] font-bold", ramaInfo(f.hueco.salida, pasoDe(f.hueco.desde)?.data as NodeData | undefined).cls)}>{ramaInfo(f.hueco.salida, pasoDe(f.hueco.desde)?.data as NodeData | undefined).texto}</p> : null}
          <button type="button" onClick={() => setAgregandoEn(f.hueco)} className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border-2 border-dashed border-border px-3 py-2 text-[13px] font-medium text-muted">
            <Plus className="size-4" /> Agregar un paso en este camino
          </button>
        </li>
      );
    }
    const n = pasoDe(f.id);
    if (!n) return null;
    const info = f.rama ? ramaInfo(f.rama, (f.padre ? pasoDe(f.padre)?.data : undefined) as NodeData | undefined) : null;
    const rama = info ? <p className={cn("mb-1 text-[11px] font-bold", info.cls)}>{info.texto}</p> : null;
    if (f.tipo === "repite") {
      return (
        <li key={`r${i}`} style={sangria}>
          {rama}
          <p className="flex items-start gap-2 px-1 text-[13px] text-muted">
            <CornerDownRight className="mt-0.5 size-4 shrink-0" /> Sigue en el paso «{describe(n.data as NodeData, trigger)}», que ya está en la lista.
          </p>
        </li>
      );
    }
    const st = STYLE[n.data.kind];
    const Icono = st.icon;
    return (
      <li key={f.id} style={sangria}>
        {rama}
        <button
          type="button"
          onClick={() => abrirPaso(f.id)}
          className={cn("flex min-h-14 w-full items-start gap-3 rounded-xl border-2 px-3.5 py-3 text-left shadow-card", st.cls, selectedId === f.id && editando && "ring-4 ring-brand/25")}
        >
          <Icono className="mt-0.5 size-4 shrink-0" />
          <span className="min-w-0 flex-1">
            <span className={cn("block text-[11px] font-bold tracking-wide uppercase", n.data.kind === "trigger" ? "text-white/80" : "text-muted")}>{st.label}</span>
            <span className="mt-0.5 block text-[14px] font-medium break-words">{describe(n.data as NodeData, trigger)}</span>
          </span>
        </button>
      </li>
    );
  }

  const nombreDeHueco = (h: Hueco) => {
    const n = pasoDe(h.desde);
    if (!n) return "";
    const texto = describe(n.data as NodeData, trigger);
    if (!h.salida) return `Después de «${texto}»`;
    const info = ramaInfo(h.salida, n.data as NodeData);
    return h.salida === "yes" || h.salida === "no" ? `Camino ${info.texto} de «${texto}»` : `Camino ${info.texto.toLowerCase()} de «${texto}»`;
  };
  const huecoElegido = agregandoEn ?? huecoPorDefecto(huecos, edges);
  const guardando = create.isPending || update.isPending;

  return (
    <div className="flex h-full flex-col">
      <header className="flex flex-wrap items-center gap-3 border-b border-border bg-surface px-4 py-3">
        <Link href="/automatizaciones" className="rounded-md p-1.5 text-muted hover:bg-surface-2 max-md:grid max-md:size-11 max-md:place-items-center" aria-label="Volver">
          <ArrowLeft className="size-5" />
        </Link>
        <Input value={name} onChange={(e) => setName(e.target.value)} className="h-9 max-w-md font-semibold max-md:h-11 max-md:min-w-0 max-md:flex-1 max-md:text-base" />
        <label className="ml-auto flex items-center gap-2 text-sm max-md:min-h-11">
          {isActive ? <Badge tone="success">Activa</Badge> : <Badge>Apagada</Badge>}
          <Switch checked={isActive} onCheckedChange={setIsActive} label="Activa" />
        </label>
        {!isNew ? (
          <Button variant="ghost" size="icon" className="max-md:size-11" onClick={() => remove.mutate(id, { onSuccess: () => router.replace("/automatizaciones") })} aria-label="Eliminar">
            <Trash2 />
          </Button>
        ) : null}
        <Button variant="primary" onClick={save} loading={guardando} className="max-md:h-11">
          Guardar
        </Button>
      </header>
      {escritorio ? (
        <div className="flex min-h-0 flex-1">
          <aside className="scroll-thin w-52 shrink-0 space-y-1 overflow-y-auto border-r border-border bg-surface p-3">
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
            {panel}
            {ejecuciones}
          </aside>
        </div>
      ) : (
        <>
          <div className="scroll-thin min-h-0 flex-1 space-y-4 overflow-y-auto bg-background p-4">
            <p className="rounded-xl bg-surface-2 px-3.5 py-2.5 text-[13px] text-foreground">
              Toca un paso para editarlo. Aquí puedes agregar y quitar pasos; para mover pasos de lugar o unir caminos a mano, abre este flujo en un computador.
            </p>
            <ol className="space-y-3" aria-label="Pasos del flujo">
              {lista.filas.map(filaDeLista)}
            </ol>
            {lista.sueltas.length ? (
              <section className="space-y-3">
                <h2 className="font-display text-sm font-bold">Sin unir</h2>
                <p className="text-[13px] text-muted">Estos pasos no están unidos al disparador, así que el flujo no los ejecuta. Edítalos o quítalos aquí; para unirlos, usa un computador.</p>
                <ol className="space-y-3" aria-label="Pasos sin unir">
                  {lista.sueltas.map(filaDeLista)}
                </ol>
              </section>
            ) : null}
            <Button variant="secondary" size="lg" className="w-full" onClick={() => setAgregandoEn(huecoPorDefecto(huecos, edges) ?? { desde: "t", salida: null })}>
              <Plus /> Agregar paso
            </Button>
            {ejecuciones}
          </div>
          <HojaInferior
            open={editando && !!selected}
            onOpenChange={setEditando}
            title={selected ? STYLE[selected.data.kind].label : "Paso"}
            footer={
              <Button variant="primary" size="lg" className="w-full" onClick={() => setEditando(false)}>
                Listo
              </Button>
            }
          >
            <div className="space-y-4 max-md:[&_input]:h-11 max-md:[&_input]:text-base max-md:[&_select]:h-11 max-md:[&_select]:text-base max-md:[&_textarea]:text-base">{panel}</div>
          </HojaInferior>
          <HojaInferior open={!!agregandoEn} onOpenChange={(v) => !v && setAgregandoEn(null)} title="Agregar paso">
            <div className="space-y-4">
              <Field label="¿Dónde va?">
                <Select className="max-md:h-11 max-md:text-base" value={huecoElegido ? claveDeHueco(huecoElegido) : ""} onChange={(e) => setAgregandoEn(huecoDeClave(e.target.value))}>
                  {huecos.map((h) => (
                    <option key={claveDeHueco(h)} value={claveDeHueco(h)}>
                      {nombreDeHueco(h)}
                    </option>
                  ))}
                </Select>
              </Field>
              <div className="grid grid-cols-2 gap-2">
                {PALETTE.map((p) => {
                  const Icon = STYLE[p.data.kind].icon;
                  return (
                    <button
                      key={p.label}
                      type="button"
                      onClick={() => {
                        addNode(p.data, huecoElegido);
                        setAgregandoEn(null);
                        setEditando(true);
                      }}
                      className="flex min-h-11 items-center gap-2 rounded-lg border border-border bg-surface px-3 py-2 text-left text-[13px] font-medium"
                    >
                      <Icon className="size-4 shrink-0 text-muted" />
                      {p.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </HojaInferior>
        </>
      )}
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
