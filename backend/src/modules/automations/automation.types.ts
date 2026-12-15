import { z } from 'zod';
import { FLOW_BUTTON_PREFIX } from '../inbox/inbox.types.js';

export const AUTOMATIONS_QUEUE = 'automations';

export const triggerTypes = ['MESSAGE_RECEIVED', 'CONVERSATION_CREATED', 'STAGE_CHANGED', 'TAG_ADDED'] as const;
export type TriggerType = (typeof triggerTypes)[number];

export const triggerSchema = z.object({
  type: z.enum(triggerTypes),
  /** MESSAGE_RECEIVED: palabras clave (cualquiera); STAGE_CHANGED: etapa; TAG_ADDED: etiqueta */
  keywords: z.array(z.string().min(1)).optional(),
  stageName: z.string().optional(),
  tagName: z.string().optional(),
});

const conditionData = z.object({
  kind: z.literal('condition'),
  field: z.enum(['message_contains', 'channel_type', 'has_tag', 'within_business_hours']),
  value: z.string().optional(),
});
const waitData = z.object({ kind: z.literal('wait'), minutes: z.coerce.number().int().min(1).max(60 * 24 * 30) });
const actionData = z.object({
  kind: z.literal('action'),
  action: z.enum(['send_message', 'send_template', 'add_tag', 'assign_round_robin', 'move_stage', 'webhook', 'disable_ai', 'handoff', 'internal_note', 'start_sequence']),
  sequenceId: z.string().optional(),
  text: z.string().optional(),
  templateName: z.string().optional(),
  templateLanguage: z.string().optional(),
  tagName: z.string().optional(),
  stageName: z.string().optional(),
  url: z.string().url().optional(),
});
/**
 * E2 · «Preguntar»: manda un texto con 1 a 3 botones y espera la respuesta. Límites de WhatsApp (botones de respuesta): 3 botones,
 * título de hasta 20 caracteres y distinto en cada uno, id de hasta 256 y texto de hasta 1024. Salidas: una por botón («btn:<id>») y «timeout».
 */
export const QUESTION_MAX_BUTTONS = 3;
export const QUESTION_TITLE_MAX = 20;
export const QUESTION_TEXT_MAX = 1024;
/** La ventana de 24 h limita cuánto se puede esperar: pasado ese día los botones ya no sirven. */
export const QUESTION_TIMEOUT_MAX_MINUTES = 60 * 24;
export const questionHandle = (buttonId: string) => `btn:${buttonId}`;
export const QUESTION_TIMEOUT_HANDLE = 'timeout';
const questionData = z.object({
  kind: z.literal('question'),
  text: z.string().trim().min(1).max(QUESTION_TEXT_MAX),
  buttons: z
    .array(z.object({ id: z.string().regex(/^[a-z0-9_-]{1,30}$/), title: z.string().trim().min(1).max(QUESTION_TITLE_MAX) }))
    .min(1)
    .max(QUESTION_MAX_BUTTONS)
    .refine((b) => new Set(b.map((x) => x.id)).size === b.length, 'Los botones no pueden repetir su id')
    .refine((b) => new Set(b.map((x) => x.title.toLowerCase())).size === b.length, 'Cada botón debe decir algo distinto'),
  /** Nombre del dato del contacto donde se guarda lo que contestó (un campo de «Datos adicionales»). */
  field: z.string().trim().min(1).max(40),
  timeoutMinutes: z.coerce.number().int().min(1).max(QUESTION_TIMEOUT_MAX_MINUTES),
});
const triggerData = z.object({ kind: z.literal('trigger') });

export const nodeSchema = z.object({
  id: z.string(),
  type: z.string().optional(),
  position: z.object({ x: z.number(), y: z.number() }),
  data: z.discriminatedUnion('kind', [triggerData, conditionData, waitData, actionData, questionData]),
});
export const edgeSchema = z.object({
  id: z.string(),
  source: z.string(),
  target: z.string(),
  /** En condiciones: «yes» o «no»; en «Preguntar»: «btn:<id del botón>» o «timeout» */
  sourceHandle: z.string().nullable().optional(),
});
export const graphSchema = z.object({ nodes: z.array(nodeSchema).max(60), edges: z.array(edgeSchema).max(120) });

export type AutomationGraph = z.infer<typeof graphSchema>;
export type AutomationNode = z.infer<typeof nodeSchema>;
export type AutomationTrigger = z.infer<typeof triggerSchema>;

export interface AutomationContext {
  accountId: string;
  conversationId?: string;
  personId?: string;
  messageText?: string;
  channelType?: string;
  tagName?: string;
  stageName?: string;
}

/** Lo que queda anotado en la ejecución mientras espera la respuesta (columna `pending`). */
export interface PendingQuestion {
  nodeId: string;
  field: string;
  options: { id: string; title: string }[];
  expiresAt: string;
  /** Datos para seguir el flujo tal como iba. */
  ctx: AutomationContext;
  /** Se completa al reclamarla: cómo terminó. */
  outcome?: { via: 'button' | 'text' | 'timeout'; buttonId?: string; answer?: string; messageId?: string };
}

/** Id con el que sale cada botón: dice a qué ejecución y pregunta contesta (`rz:q:<ejecución>:<paso>:<botón>`). */
export const buttonReplyId = (runId: string, nodeId: string, buttonId: string) => `rz:q:${runId}:${nodeId}:${buttonId}`;
export const BUTTON_REPLY_PREFIX = FLOW_BUTTON_PREFIX;
export function parseButtonReplyId(id: string | undefined): { runId: string; nodeId: string; buttonId: string } | null {
  if (!id?.startsWith(BUTTON_REPLY_PREFIX)) return null;
  const rest = id.slice(BUTTON_REPLY_PREFIX.length);
  const first = rest.indexOf(':');
  const last = rest.lastIndexOf(':');
  if (first < 1 || last <= first) return null;
  return { runId: rest.slice(0, first), nodeId: rest.slice(first + 1, last), buttonId: rest.slice(last + 1) };
}
