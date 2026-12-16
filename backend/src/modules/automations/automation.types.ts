import { z } from 'zod';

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
const triggerData = z.object({ kind: z.literal('trigger') });

export const nodeSchema = z.object({
  id: z.string(),
  type: z.string().optional(),
  position: z.object({ x: z.number(), y: z.number() }),
  data: z.discriminatedUnion('kind', [triggerData, conditionData, waitData, actionData]),
});
export const edgeSchema = z.object({
  id: z.string(),
  source: z.string(),
  target: z.string(),
  /** En condiciones: «yes» o «no» */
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
