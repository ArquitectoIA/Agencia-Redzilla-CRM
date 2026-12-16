export type TriggerType = "MESSAGE_RECEIVED" | "CONVERSATION_CREATED" | "STAGE_CHANGED" | "TAG_ADDED";

export interface AutomationTrigger {
  type: TriggerType;
  keywords?: string[];
  stageName?: string;
  tagName?: string;
}

/** Límites de los botones de respuesta de WhatsApp (los mismos del servidor). */
export const PREGUNTA = { maxBotones: 3, maxTitulo: 20, maxTexto: 1024, maxCampo: 40, maxMinutos: 60 * 24 } as const;

export interface QuestionButton {
  id: string;
  title: string;
}

/** Salidas de un paso «Preguntar»: una por botón y una para quien no responde a tiempo. */
export const salidaDeBoton = (buttonId: string) => `btn:${buttonId}`;
export const SALIDA_SIN_RESPUESTA = "timeout";

export type NodeData =
  | { kind: "trigger" }
  | { kind: "condition"; field: "message_contains" | "channel_type" | "has_tag" | "within_business_hours"; value?: string }
  | { kind: "wait"; minutes: number }
  | { kind: "question"; text: string; buttons: QuestionButton[]; field: string; timeoutMinutes: number }
  | {
      kind: "action";
      action: "send_message" | "send_template" | "add_tag" | "assign_round_robin" | "move_stage" | "webhook" | "disable_ai" | "handoff" | "internal_note" | "start_sequence";
      text?: string;
      templateName?: string;
      templateLanguage?: string;
      tagName?: string;
      stageName?: string;
      url?: string;
      sequenceId?: string;
    };

export interface GraphNode {
  id: string;
  type?: string;
  position: { x: number; y: number };
  data: NodeData;
}

export interface GraphEdge {
  id: string;
  source: string;
  target: string;
  sourceHandle?: string | null;
}

export interface Automation {
  id: string;
  name: string;
  isActive: boolean;
  trigger: AutomationTrigger;
  graph: { nodes: GraphNode[]; edges: GraphEdge[] };
  runCount: number;
  lastRunAt: string | null;
  createdAt: string;
  runs?: { id: string; status: string; createdAt: string; log: { node: string; result: string; at: string }[] }[];
}

export const TRIGGER_LABEL: Record<TriggerType, string> = {
  MESSAGE_RECEIVED: "Llega un mensaje",
  CONVERSATION_CREATED: "Empieza una conversación",
  STAGE_CHANGED: "Cambia de etapa",
  TAG_ADDED: "Se pone una etiqueta",
};

export const ACTION_LABEL: Record<Extract<NodeData, { kind: "action" }>["action"], string> = {
  send_message: "Enviar mensaje",
  send_template: "Enviar plantilla",
  add_tag: "Poner etiqueta",
  assign_round_robin: "Asignar por turno",
  move_stage: "Mover de etapa",
  webhook: "Llamar webhook",
  disable_ai: "Pausar a Redzy",
  handoff: "Pasar a asesor",
  internal_note: "Nota interna",
  start_sequence: "Iniciar secuencia",
};

export const CONDITION_LABEL: Record<Extract<NodeData, { kind: "condition" }>["field"], string> = {
  message_contains: "El mensaje contiene",
  channel_type: "El canal es",
  has_tag: "Tiene la etiqueta",
  within_business_hours: "Está en horario de atención",
};
