import { ForbiddenException, Injectable, Logger, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { FLOW_BUTTON_PREFIX } from '../inbox/inbox.types.js';
import { OnEvent } from '@nestjs/event-emitter';
import { InjectQueue } from '@nestjs/bullmq';
import type { Queue } from 'bullmq';
import { PrismaService } from '../../infrastructure/prisma/prisma.service.js';
import { CryptoService } from '../../infrastructure/crypto/crypto.service.js';
import { InboxService } from '../inbox/inbox.service.js';
import { IdentityService } from '../identity/identity.service.js';
import { TagsService } from '../tags/tags.service.js';
import { PipelineService } from '../pipeline/pipeline.service.js';
import { RoutingService } from '../routing/routing.service.js';
import { EventsService } from '../events/events.service.js';
import { TenantContext } from '../../common/context/tenant-context.js';
import { onDomain, type DomainEventEnvelope } from '../events/domain-events.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { AiBudgetExceededError, AiDailyCapExceededError, AiGatewayService, AiUnavailableError } from './ai-gateway.service.js';
import { agentTurnSchema, buildAgentSystem, buildPersonContext, toChatHistory, type AgentTurn } from './agent.prompts.js';
import { SUGGESTED_MODELS } from './providers/ai-provider.js';
import { AiSuggestionsService } from './ai-suggestions.service.js';
import { AiLessonsService } from './ai-lessons.service.js';
import { AiQuestionsService } from './ai-questions.service.js';
import { clientTurns, mergeQualification, withoutCrmContext, type QualificationEntry } from './agent.quotes.js';

export const AI_QUEUE = 'ai-agent';
const QUALIFIED_SCORE = 60;

export interface UpdateAgentConfigInput {
  enabled?: boolean;
  autoReply?: boolean;
  /** La IA no responde sola: propone la respuesta y una persona la envía o la corrige. */
  trainingMode?: boolean;
  name?: string;
  instructions?: string;
  tone?: string | null;
  knowledgeBase?: string;
  qualificationCriteria?: { key: string; question: string }[];
  replyDelaySeconds?: number;
  monthlyBudgetUsd?: number | null;
}

/** Agente de IA por cuenta: responde, etiqueta, precalifica, califica y pasa a un asesor. */
@Injectable()
export class AgentService {
  private readonly logger = new Logger(AgentService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
    private readonly gateway: AiGatewayService,
    private readonly inbox: InboxService,
    private readonly identity: IdentityService,
    private readonly tags: TagsService,
    private readonly pipeline: PipelineService,
    private readonly routing: RoutingService,
    private readonly events: EventsService,
    @InjectQueue(AI_QUEUE) private readonly queue: Queue,
    private readonly suggestions: AiSuggestionsService,
    private readonly lessons: AiLessonsService,
    private readonly questions: AiQuestionsService,
  ) {}

  // ───────────── Disparadores ─────────────

  /** Cada mensaje entrante: si la IA atiende, agenda una respuesta (agrupa mensajes seguidos). */
  @OnEvent(onDomain('message.received'))
  async onMessage(e: DomainEventEnvelope<{ conversationId: string; humanHandling: boolean; chosenId?: string }>) {
    // El toque de un botón de una pregunta de un flujo lo atiende ese flujo (E2): la IA no contesta encima.
    if (e.payload.chosenId?.startsWith(FLOW_BUTTON_PREFIX)) return;
    if (await this.gateway.bloqueada(e.accountId)) return; // A4 · cuenta sin pagar: la IA no responde ni analiza
    const cfg = await this.gateway.config(e.accountId);
    if (!cfg.enabled) return;
    const conversation = await this.inbox.findForSystem(e.accountId, e.payload.conversationId);
    if (!conversation) return;
    const botTurn = conversation.status === 'BOT' && conversation.aiEnabled && conversation.aiState === 'ATTENDING';
    // En entrenamiento la IA también «responde», pero solo para proponer la respuesta (no se envía).
    const kind = botTurn && (cfg.autoReply || cfg.trainingMode) ? 'reply' : 'analyze';
    // En conversaciones humanas solo se actualizan resumen y etiquetas (con más espera, para agrupar).
    const delay = kind === 'reply' ? cfg.replyDelaySeconds * 1000 : 20_000;
    await this.debounce(kind, e.accountId, e.payload.conversationId, delay);
  }

  private async debounce(kind: 'reply' | 'analyze', accountId: string, conversationId: string, delay: number) {
    const jobId = `${kind}_${conversationId}`;
    const existing = await this.queue.getJob(jobId);
    if (existing && (await existing.isDelayed())) await existing.remove();
    else if (existing && (await existing.isActive())) return;
    else if (existing) await existing.remove().catch(() => undefined);
    await this.queue.add(kind, { accountId, conversationId }, { jobId, delay, removeOnComplete: true, removeOnFail: 200 });
  }

  // ───────────── Turno del agente ─────────────

  async runTurn(accountId: string, conversationId: string, mode: 'reply' | 'analyze') {
    if (await this.gateway.bloqueada(accountId)) return; // A4 · un turno agendado antes del vencimiento tampoco corre
    const conversation = await this.inbox.findForSystem(accountId, conversationId);
    if (!conversation) return;
    if (mode === 'reply' && (conversation.status !== 'BOT' || !conversation.aiEnabled || conversation.aiState !== 'ATTENDING')) return;

    const history = await this.inbox.recentMessages(accountId, conversationId, 30);
    const last = history.filter((m) => m.type !== 'NOTE').at(-1);
    if (!last || last.direction !== 'INBOUND') return; // nada nuevo que responder

    const [cfg, account, catalog, lessons] = await Promise.all([
      this.gateway.config(accountId),
      this.prisma.account.findUniqueOrThrow({ where: { id: accountId }, select: { name: true } }),
      this.tags.catalog(accountId),
      this.lessons.activeForPrompt(accountId),
    ]);
    const promptCtx = {
      lessons,
      config: cfg,
      accountName: account.name,
      personName: conversation.person.name,
      knownQualification: conversation.person.qualification,
      tagCatalog: catalog.map((t) => t.name),
      referral: conversation.referral,
    };

    let turn: AgentTurn;
    let model: string;
    try {
      const result = await this.gateway.run(
        { accountId, conversationId, task: mode === 'reply' ? 'REPLY' : 'TAG', humanAttended: atendidoPorPersona(conversation) },
        {
          system: buildAgentSystem(promptCtx),
          messages: toChatHistory(history, buildPersonContext(promptCtx)),
          schema: agentTurnSchema,
          maxTokens: 2000,
        },
      );
      const data = result.data!;
      turn = {
        ...data,
        reply: withoutCrmContext(data.reply),
        summary: withoutCrmContext(data.summary),
        handoffReason: withoutCrmContext(data.handoffReason ?? '') || null,
      };
      model = result.model;
    } catch (err) {
      if (mode === 'reply' && (err instanceof AiUnavailableError || err instanceof AiBudgetExceededError)) {
        // Cero conversaciones sin respuesta: si la IA no puede, pasa a un humano.
        await this.routing.handoff(accountId, conversationId, {
          reason:
            err instanceof AiDailyCapExceededError
              ? 'La IA de arranque agotó su tope de hoy'
              : err instanceof AiBudgetExceededError
                ? 'Tope de gasto de IA alcanzado'
                : 'La IA no está disponible',
        });
        return;
      }
      // El análisis en segundo plano sin IA no es un fallo del trabajo: no hay nada que analizar y nadie espera respuesta.
      if (err instanceof AiUnavailableError || err instanceof AiBudgetExceededError) {
        this.logger.debug(`Análisis omitido en la cuenta ${accountId}: la IA no está disponible`);
        return;
      }
      throw err;
    }

    await this.applyInsights(accountId, conversation.personId, conversationId, turn, clientTurns(history));

    if (mode === 'reply') {
      // La IA tardó en pensar: si mientras tanto una persona tomó el chat o respondió, lo que iba a decir se descarta.
      const ahora = await this.inbox.findForSystem(accountId, conversationId);
      if (!ahora || ahora.status !== 'BOT' || !ahora.aiEnabled || ahora.aiState !== 'ATTENDING') return;
      if (turn.reply.trim()) {
        // Modo entrenamiento: nada llega al cliente hasta que una persona envíe la propuesta (o la corrija).
        if (cfg.trainingMode) await this.suggestions.create(accountId, conversationId, { text: turn.reply.trim(), model, source: 'TRAINING' });
        else await this.inbox.sendAsAi(accountId, conversationId, turn.reply.trim(), model);
      }
      // Solo en respuestas al cliente (aquí): en «analyze» atiende una persona y no hay nada que enseñarle a la IA.
      if (turn.notSure) {
        const asked = clientTurns(history).at(-1);
        if (asked) await this.questions.record(accountId, conversationId, withoutCrmContext(asked)).catch((err) => this.logger.warn(`No se pudo guardar la pregunta sin respuesta: ${(err as Error).message}`));
      }
      if (turn.handoff) {
        await this.routing.handoff(accountId, conversationId, {
          reason: turn.handoffReason ?? 'Listo para atención personalizada',
          summary: turn.summary,
        });
      }
    }
  }

  /** Lo que la IA necesita para escribirle al asesor: el contexto de la cuenta (con sus lecciones) y el chat. Quien pide debe poder ver el chat. */
  private async chatForAdvisor(accountId: string, conversationId: string) {
    // Un asesor solo ve lo suyo: esto también escribe una propuesta, así que se comprueba antes de leer nada.
    await this.inbox.get(conversationId);
    const conversation = await this.inbox.findForSystem(accountId, conversationId);
    if (!conversation) throw new NotFoundException('Conversación no encontrada');
    const history = await this.inbox.recentMessages(accountId, conversationId, 30);
    const [cfg, account, catalog, lessons] = await Promise.all([
      this.gateway.config(accountId),
      this.prisma.account.findUniqueOrThrow({ where: { id: accountId }, select: { name: true } }),
      this.tags.catalog(accountId),
      this.lessons.activeForPrompt(accountId),
    ]);
    const ctx = { config: cfg, accountName: account.name, personName: conversation.person.name, knownQualification: conversation.person.qualification, tagCatalog: catalog.map((t) => t.name), lessons };
    return { ctx, messages: toChatHistory(history, buildPersonContext(ctx)) };
  }

  /** «Corregir»: la persona dice qué estuvo mal y la IA rehace la propuesta pendiente. No se envía nada al cliente. */
  async correct(conversationId: string, feedback: string, asLesson: boolean) {
    const { accountId, userId } = TenantContext.current();
    const { ctx, messages } = await this.chatForAdvisor(accountId, conversationId);
    const pending = await this.suggestions.pending(accountId, conversationId);
    if (!pending) throw new NotFoundException('No hay una propuesta para corregir');
    const nota = `Tu propuesta anterior fue: «${pending.text}».\nEl asesor la corrige así: «${feedback}».\nEscribe SOLO el nuevo mensaje corregido.`;
    // Muchos proveedores no aceptan dos turnos seguidos del mismo rol: si el último ya es del cliente, se une a él.
    const last = messages[messages.length - 1];
    if (last?.role === 'user') last.content = `${last.content}\n\n${nota}`;
    else messages.push({ role: 'user', content: nota });
    let result;
    try {
      result = await this.gateway.run(
        { accountId, conversationId, task: 'SUGGEST' },
        { system: `${buildAgentSystem(ctx)}\n\nEstás ayudando a un asesor humano: escribe SOLO el texto del próximo mensaje que él enviaría.`, messages, maxTokens: 800 },
      );
    } catch (err) {
      if (err instanceof AiUnavailableError || err instanceof AiBudgetExceededError) {
        throw new ServiceUnavailableException('La IA no está disponible o se alcanzó el tope de gasto: no se pudo corregir la propuesta.');
      }
      throw err;
    }
    const text = withoutCrmContext(result.text);
    if (!text.trim()) throw new ServiceUnavailableException('La IA no devolvió una propuesta nueva; vuelve a intentarlo.');
    // La corrección queda en la propuesta que estaba mal (la que se reemplaza), no en la nueva: ahí está el error del que se aprende.
    await this.prisma.aiSuggestion.update({ where: { id: pending.id }, data: { correction: feedback } });
    const saved = await this.suggestions.create(accountId, conversationId, { text, model: result.model, source: pending.source, createdById: userId });
    const lesson = asLesson ? await this.lessons.addFromCorrection(accountId, userId, feedback, pending.id) : null;
    return { id: saved.id, text, model: result.model, isFallback: result.isFallback, lessonCreated: !!lesson };
  }

  /** Resumen, etiquetas (solo del catálogo), precalificación y puntaje en la ficha. */
  private async applyInsights(accountId: string, personId: string, conversationId: string, turn: AgentTurn, said: string[]) {
    const person = await this.identity.findById(accountId, personId);
    const previous = (person && Array.isArray(person.qualification) ? person.qualification : []) as unknown as QualificationEntry[];
    const merged = mergeQualification(previous, turn.qualification, said);
    await this.identity.updateFromAi(personId, { summary: turn.summary, score: turn.score, qualification: merged });
    await this.inbox.updateForSystem(accountId, conversationId, { summary: turn.summary });
    await this.tags.tagPersonByNames(accountId, personId, turn.tags, 0.8);

    const cfg = await this.gateway.config(accountId);
    const criteria = (cfg.qualificationCriteria as { key: string }[]) ?? [];
    const allAnswered = criteria.length > 0 && criteria.every((c) => merged.some((m) => m.key === c.key));
    if (turn.score >= QUALIFIED_SCORE && (allAnswered || turn.handoff)) {
      await this.pipeline.moveToQualified(accountId, personId, turn.score);
    }
    await this.events.publish(accountId, 'lead.scored', { personId, score: turn.score });
  }

  // ───────────── Acciones a pedido del asesor ─────────────

  /** Una acción a pedido de la persona: si no hay IA, se le dice con claridad qué pasó y qué hacer, no un error genérico. */
  private async conMensajeClaro<T>(accion: string, llamar: () => Promise<T>): Promise<T> {
    try {
      return await llamar();
    } catch (err) {
      if (err instanceof AiDailyCapExceededError) {
        throw new ServiceUnavailableException(`No se pudo ${accion}: tu cuenta agotó la IA de arranque de hoy. Conecta tu propia IA o vuelve mañana.`);
      }
      if (err instanceof AiBudgetExceededError) {
        throw new ServiceUnavailableException(`No se pudo ${accion}: se alcanzó el tope mensual de gasto en IA.`);
      }
      if (err instanceof AiUnavailableError) {
        throw new ServiceUnavailableException(`No se pudo ${accion}: esta cuenta no tiene IA disponible. Conecta tu propia IA en Agente IA → Proveedores.`);
      }
      throw err;
    }
  }

  /** Sugerencia de respuesta para el asesor (no se envía sola). */
  async suggest(conversationId: string) {
    const { accountId, userId } = TenantContext.current();
    const { ctx, messages } = await this.chatForAdvisor(accountId, conversationId);
    if (!messages.length) return { text: '', model: null };
    if (messages.at(-1)?.role === 'assistant') messages.push({ role: 'user', content: '(La persona aún no responde. Sugiere un mensaje de seguimiento.)' });
    const result = await this.conMensajeClaro('sugerir una respuesta', () =>
      this.gateway.run(
        { accountId, conversationId, task: 'SUGGEST' },
        {
          system: `${buildAgentSystem(ctx)}\n\nEstás ayudando a un asesor humano: escribe SOLO el texto del próximo mensaje que él enviaría.`,
          messages,
          maxTokens: 800,
        },
      ),
    );
    // Se guarda para medir qué hizo la persona con ella; sin texto no hay nada que medir.
    const text = withoutCrmContext(result.text);
    const saved = text.trim() ? await this.suggestions.create(accountId, conversationId, { text, model: result.model, source: 'BUTTON', createdById: userId }) : null;
    return { id: saved?.id ?? null, text, model: result.model, isFallback: result.isFallback };
  }

  async summarize(conversationId: string) {
    const { accountId } = TenantContext.current();
    const conversation = await this.inbox.findForSystem(accountId, conversationId);
    if (!conversation) throw new NotFoundException('Conversación no encontrada');
    const history = await this.inbox.recentMessages(accountId, conversationId, 60);
    const transcript = history
      .filter((m) => m.body)
      .map((m) => `${m.type === 'NOTE' ? 'NOTA' : m.direction === 'INBOUND' ? 'Cliente' : m.senderType === 'AI' ? 'Agente IA' : 'Asesor'}: ${m.body}`)
      .join('\n');
    const result = await this.conMensajeClaro('resumir la conversación', () =>
      this.gateway.run(
        { accountId, conversationId, task: 'SUMMARIZE', humanAttended: atendidoPorPersona(conversation) },
        {
          system: 'Resume conversaciones de venta para un asesor. En 3-5 líneas: quién es, qué necesita, qué datos dio, objeciones y siguiente paso sugerido.',
          messages: [{ role: 'user', content: transcript || '(sin mensajes)' }],
          maxTokens: 600,
        },
      ),
    );
    await this.inbox.updateForSystem(accountId, conversationId, { summary: result.text });
    return { summary: result.text, model: result.model };
  }

  // ───────────── Configuración ─────────────

  async getConfig() {
    const { accountId } = TenantContext.current();
    const cfg = await this.gateway.config(accountId);
    const spend = await this.gateway.monthSpendUsd(accountId);
    // Las columnas viejas de principal/respaldo (y sus llaves cifradas) ya no se usan: no salen en la configuración.
    const { primaryApiKey, fallbackApiKey, primaryProvider, primaryModel, fallbackProvider, fallbackModel, ...visible } = cfg;
    void [primaryApiKey, fallbackApiKey, primaryProvider, primaryModel, fallbackProvider, fallbackModel];
    return {
      ...visible,
      monthlyBudgetUsd: cfg.monthlyBudgetUsd === null ? null : Number(cfg.monthlyBudgetUsd),
      monthSpendUsd: spend,
      providers: SUGGESTED_MODELS,
    };
  }

  /** Lo que la pantalla necesita para mostrar el consumo en porcentaje del plan (solo de la cuenta activa). */
  dailyUse() {
    return this.gateway.dailyUse(TenantContext.current().accountId);
  }

  async updateConfig(input: UpdateAgentConfigInput) {
    const { accountId } = TenantContext.current();
    const data: Prisma.AiAgentConfigUpdateInput = {
      ...input,
      qualificationCriteria: input.qualificationCriteria as Prisma.InputJsonValue | undefined,
    };
    await this.prisma.aiAgentConfig.upsert({ where: { accountId }, create: { accountId }, update: {} });
    await this.prisma.aiAgentConfig.update({ where: { accountId }, data });
    return this.getConfig();
  }

  /**
   * Interruptor del entrenamiento, abierto a los cargos que atienden mientras se definen los roles. Solo toca estos campos
   * (nunca llaves ni instrucciones, que siguen reservadas a dueño y administrador), con dos límites:
   * - Encender: lo puede hacer cualquiera; solo dueño y administrador, además, encienden el agente (que otro cargo no
   *   reactive uno que el dueño apagó a propósito: gasta IA y manda los chats al proveedor).
   * - Apagar: si con eso la IA pasaría a responder sola a los clientes (agente y «Responde solo» encendidos), solo dueño
   *   o administrador; un asesor no decide eso.
   */
  async setTrainingMode(enabled: boolean) {
    const { accountId, role } = TenantContext.current();
    const decideElDueno = role === 'OWNER' || role === 'ADMIN';
    await this.prisma.aiAgentConfig.upsert({ where: { accountId }, create: { accountId }, update: {} });
    if (!enabled && !decideElDueno) {
      const actual = await this.gateway.config(accountId);
      if (actual.trainingMode && actual.enabled && actual.autoReply) {
        throw new ForbiddenException('Apagar el entrenamiento haría que la IA responda sola a los clientes. Eso solo lo puede decidir un dueño o administrador.');
      }
    }
    await this.prisma.aiAgentConfig.update({ where: { accountId }, data: enabled ? (decideElDueno ? { trainingMode: true, enabled: true } : { trainingMode: true }) : { trainingMode: false } });
    return this.trainingState();
  }

  /** Tres sí/no: lo único de la configuración que ven todos los cargos (nada de llaves ni instrucciones). */
  async trainingState() {
    const { accountId } = TenantContext.current();
    const cfg = await this.gateway.config(accountId);
    return { trainingMode: !!cfg.trainingMode, enabled: !!cfg.enabled, autoReply: !!cfg.autoReply };
  }

  /** Prueba rápida del agente (sin enviar mensajes reales). */
  async preview(message: string) {
    const { accountId } = TenantContext.current();
    const [cfg, account, catalog, lessons] = await Promise.all([
      this.gateway.config(accountId),
      this.prisma.account.findUniqueOrThrow({ where: { id: accountId }, select: { name: true } }),
      this.tags.catalog(accountId),
      this.lessons.activeForPrompt(accountId),
    ]);
    const ctx = { config: cfg, accountName: account.name, tagCatalog: catalog.map((t) => t.name), lessons };
    const result = await this.conMensajeClaro('probar el agente', () =>
      this.gateway.run(
        { accountId, task: 'LAB' },
        { system: buildAgentSystem(ctx), messages: [{ role: 'user', content: message }], schema: agentTurnSchema, maxTokens: 2000 },
      ),
    );
    return { ...result.data, model: result.model, isFallback: result.isFallback, costUsd: result.costUsd };
  }
}

/** La IA no atiende este chat: lo lleva una persona (o la IA está en pausa o ya lo entregó). */
function atendidoPorPersona(c: { status: string; aiEnabled: boolean; aiState: string }) {
  return c.status !== 'BOT' || !c.aiEnabled || c.aiState !== 'ATTENDING';
}
