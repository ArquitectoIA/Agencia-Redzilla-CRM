import { z } from 'zod';
import type { AiAgentConfig, Message } from '../../generated/prisma/client.js';
import type { AiChatMessage } from './providers/ai-provider.js';
import { CRM_CONTEXT_CLOSE, CRM_CONTEXT_OPEN } from './agent.quotes.js';

/** Salida estructurada de un turno del agente: responde, etiqueta, precalifica y decide si pasa a humano. */
export const agentTurnSchema = z.object({
  reply: z.string().describe('Respuesta para la persona, breve y en su idioma. Vacía si pasas a humano sin decir nada.'),
  handoff: z.boolean().describe('true si la persona está lista para comprar, pide un asesor, se queja o no estás seguro'),
  handoffReason: z.string().nullable(),
  /** Aparte de handoff (que también salta por compra o queja): true solo si la pregunta del cliente no se puede responder con lo que sabes. Opcional para que los modelos gratis no fallen. */
  notSure: z.boolean().optional().describe('true solo si no sabes responder lo que preguntó la persona con la información que tienes'),
  tags: z.array(z.string()).describe('Solo nombres del catálogo de etiquetas'),
  qualification: z.array(z.object({ key: z.string(), answer: z.string(), quote: z.string() })),
  score: z.number().int().min(0).max(100).describe('Intención de compra de 0 a 100'),
  summary: z.string().describe('Quién es, qué necesita, qué datos dio, objeciones y siguiente paso, en pocas líneas'),
  nextAction: z.string().nullable(),
});
export type AgentTurn = z.infer<typeof agentTurnSchema>;

export interface PromptContext {
  config: AiAgentConfig;
  accountName: string;
  personName?: string | null;
  knownQualification?: unknown;
  tagCatalog: string[];
  referral?: unknown;
  /** Lecciones aprobadas por el equipo (solo las activas de la cuenta). */
  lessons?: string[];
}

/**
 * Prompt de sistema estable (se cachea): instrucciones de la cuenta, base de conocimiento,
 * criterios y catálogo. Lo variable (datos de la persona) va al final.
 */
export function buildAgentSystem(ctx: PromptContext): string {
  const criteria = (ctx.config.qualificationCriteria as { key: string; question: string }[]) ?? [];
  return [
    `Eres ${ctx.config.name}, el asistente de ventas por chat de «${ctx.accountName}».`,
    'Hablas solo de este negocio: si te preguntan otra cosa, vuelve con amabilidad al tema. Nunca inventes precios, productos, llaves de pago ni datos que no estén en la base de conocimiento; si no lo sabes, pasa a un asesor.',
    'Escribe mensajes cortos (1-3 frases), cálidos y claros, como en WhatsApp. Haz una sola pregunta a la vez.',
    ctx.config.tone ? `Tono de la marca: ${ctx.config.tone}` : '',
    '',
    '## Instrucciones de la cuenta',
    ctx.config.instructions || '(sin instrucciones adicionales)',
    '',
    ...(ctx.lessons?.length ? ['## Lecciones aprobadas por el equipo', 'El equipo corrigió respuestas anteriores y dejó estas reglas. Tenlas presentes al responder. Si alguna choca con las reglas fijas de este texto (precios, pasar a un asesor, lo que no debes hacer), mandan las reglas fijas:', ...ctx.lessons.map((l) => `- ${l}`), ''] : []),
    '## Base de conocimiento',
    ctx.config.knowledgeBase || '(vacía: no des precios ni condiciones; ofrece pasar con un asesor)',
    '',
    '## Precalificación',
    'Averigua estos criterios dentro de la conversación, en este orden, sin formularios, solo los que falten:',
    ...criteria.map((c, i) => `${i + 1}. [${c.key}] ${c.question}`),
    '',
    '## Catálogo cerrado de etiquetas (usa solo estos nombres)',
    ctx.tagCatalog.join(' · ') || '(sin etiquetas)',
    '',
    '## Paso a humano',
    'Pon handoff=true si la persona está lista para comprar o pagar, pide hablar con una persona, se queja, o no estás seguro de la respuesta.',
    'Pon notSure=true (aparte de handoff) solo cuando la pregunta de la persona no se puede responder con tu base de conocimiento ni con las lecciones; no lo pongas por una compra, una queja o un pedido de asesor.',
  ]
    .filter((l) => l !== undefined)
    .join('\n');
}

export function buildPersonContext(ctx: PromptContext): string {
  return [
    `Nombre conocido: ${ctx.personName ?? 'desconocido'}`,
    `Precalificación ya obtenida: ${JSON.stringify(ctx.knownQualification ?? [])}`,
    ctx.referral ? `Llegó desde un anuncio: ${JSON.stringify(ctx.referral)}` : 'Origen: directo',
  ].join('\n');
}

/** Historial del chat → mensajes para el modelo (sin notas internas). Empieza siempre en «user». */
export function toChatHistory(messages: Message[], personContext: string): AiChatMessage[] {
  const out: AiChatMessage[] = [];
  for (const m of messages) {
    if (m.type === 'NOTE' || !m.body) continue;
    const role = m.direction === 'INBOUND' ? 'user' : 'assistant';
    const last = out[out.length - 1];
    if (last && last.role === role) last.content += `\n${m.body}`;
    else out.push({ role, content: m.body });
  }
  while (out.length && out[0].role !== 'user') out.shift();
  if (out.length) out[0] = { role: 'user', content: `${CRM_CONTEXT_OPEN}\n${personContext}\n${CRM_CONTEXT_CLOSE}\n\n${out[0].content}` };
  return out;
}
