import type { AuditOrigin } from '../audit/audit.service.js';
import { Injectable, Logger } from '@nestjs/common';
import { postJsonSafely } from '../../common/http/safe-post.js';
import { estaBloqueada } from '../tenancy/cuenta-bloqueada.js';
import { OnEvent } from '@nestjs/event-emitter';
import { InjectQueue } from '@nestjs/bullmq';
import type { Queue } from 'bullmq';
import { PrismaService } from '../../infrastructure/prisma/prisma.service.js';
import { CryptoService } from '../../infrastructure/crypto/crypto.service.js';
import { InboxService } from '../inbox/inbox.service.js';
import { TagsService } from '../tags/tags.service.js';
import { PipelineService } from '../pipeline/pipeline.service.js';
import { RoutingService } from '../routing/routing.service.js';
import { SequencesService } from '../sequences/sequences.service.js';
import { IdentityService } from '../identity/identity.service.js';
import { onDomain, type DomainEventEnvelope } from '../events/domain-events.js';
import { Prisma } from '../../generated/prisma/client.js';
import {
  AUTOMATIONS_QUEUE,
  type AutomationContext,
  type AutomationGraph,
  type AutomationNode,
  type AutomationTrigger,
  type PendingQuestion,
  type TriggerType,
  QUESTION_TIMEOUT_HANDLE,
  buttonReplyId,
  parseButtonReplyId,
  questionHandle,
} from './automation.types.js';

const MAX_STEPS = 50;

/** Motor de reglas «cuando pase esto, haz esto», con condiciones, esperas y webhooks. */
@Injectable()
export class AutomationsEngine {
  private readonly logger = new Logger(AutomationsEngine.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
    private readonly inbox: InboxService,
    private readonly tags: TagsService,
    private readonly pipeline: PipelineService,
    private readonly routing: RoutingService,
    @InjectQueue(AUTOMATIONS_QUEUE) private readonly queue: Queue,
    private readonly sequences: SequencesService,
    private readonly identity: IdentityService,
  ) {}

  // ───────────── Disparadores ─────────────

  @OnEvent(onDomain('message.received'))
  async onMessage(e: DomainEventEnvelope<{ conversationId: string; personId: string; body: string | null; messageId?: string; chosenId?: string }>) {
    // A4 · Cuenta sin pagar: los flujos no atienden nada (el mensaje igual queda guardado en la bandeja).
    if (await this.bloqueada(e.accountId)) return;
    // E2: si el flujo esperaba esta respuesta, la atiende la pregunta y no corre ningún otro flujo con ella.
    try {
      const tap = parseButtonReplyId(e.payload.chosenId);
      if (tap) {
        if (await this.resolveQuestion(e.accountId, tap.runId, { expectNode: tap.nodeId, via: 'button', buttonId: tap.buttonId, messageId: e.payload.messageId })) return;
      } else if (await this.answerWithText(e.accountId, e.payload.conversationId, e.payload.messageId)) {
        // Escribió otra cosa en vez de tocar un botón: la pregunta sigue como «no respondió», y el mensaje se atiende como cualquier otro.
      }
    } catch (err) {
      this.logger.error(`No se pudo atender la respuesta de una pregunta: ${(err as Error).message}`);
    }
    return this.fire('MESSAGE_RECEIVED', { accountId: e.accountId, conversationId: e.payload.conversationId, personId: e.payload.personId, messageText: e.payload.body ?? '' });
  }

  @OnEvent(onDomain('conversation.created'))
  onConversation(e: DomainEventEnvelope<{ conversationId: string; personId: string; firstText: string | null }>) {
    return this.fire('CONVERSATION_CREATED', { accountId: e.accountId, conversationId: e.payload.conversationId, personId: e.payload.personId, messageText: e.payload.firstText ?? '' });
  }

  @OnEvent(onDomain('opportunity.stage_changed'))
  onStage(e: DomainEventEnvelope<{ personId?: string; toStageName: string }>) {
    return this.fire('STAGE_CHANGED', { accountId: e.accountId, personId: e.payload.personId, stageName: e.payload.toStageName });
  }

  @OnEvent(onDomain('lead.tagged'))
  onTag(e: DomainEventEnvelope<{ personId: string; tag: string }>) {
    return this.fire('TAG_ADDED', { accountId: e.accountId, personId: e.payload.personId, tagName: e.payload.tag });
  }

  static matchesTrigger(trigger: AutomationTrigger, type: TriggerType, ctx: AutomationContext): boolean {
    if (trigger.type !== type) return false;
    if (type === 'MESSAGE_RECEIVED' && trigger.keywords?.length) {
      const text = (ctx.messageText ?? '').toLowerCase();
      return trigger.keywords.some((k) => text.includes(k.toLowerCase()));
    }
    if (type === 'STAGE_CHANGED' && trigger.stageName) return trigger.stageName === ctx.stageName;
    if (type === 'TAG_ADDED' && trigger.tagName) return trigger.tagName === ctx.tagName;
    return true;
  }

  /** A la cuenta a la que pertenece una ejecución (null si ya no existe). */
  cuentaDelRun(runId: string) {
    return this.prisma.automationRun.findUnique({ where: { id: runId }, select: { accountId: true } });
  }

  /** A4 · ¿La cuenta venció sin pago? Los flujos no arrancan ni siguen. */
  async bloqueada(accountId: string): Promise<boolean> {
    return estaBloqueada(this.prisma, accountId);
  }

  private async fire(type: TriggerType, ctx: AutomationContext) {
    try {
      if (await this.bloqueada(ctx.accountId)) return;
      const automations = await this.prisma.automation.findMany({ where: { accountId: ctx.accountId, isActive: true } });
      for (const automation of automations) {
        if (!AutomationsEngine.matchesTrigger(automation.trigger as AutomationTrigger, type, ctx)) continue;
        if (!ctx.conversationId && ctx.personId) {
          const conv = await this.prisma.conversation.findFirst({
            where: { accountId: ctx.accountId, personId: ctx.personId },
            orderBy: { lastMessageAt: 'desc' },
            select: { id: true },
          });
          ctx = { ...ctx, conversationId: conv?.id };
        }
        const graph = automation.graph as AutomationGraph;
        const start = graph.nodes.find((n) => n.data.kind === 'trigger');
        if (!start) continue;
        const run = await this.prisma.automationRun.create({
          data: { accountId: ctx.accountId, automationId: automation.id, conversationId: ctx.conversationId },
        });
        await this.prisma.automation.update({ where: { id: automation.id }, data: { runCount: { increment: 1 }, lastRunAt: new Date() } });
        await this.continueRun(run.id, this.next(graph, start.id), ctx);
      }
    } catch (err) {
      this.logger.error(`Automatización falló: ${(err as Error).message}`);
    }
  }

  /**
   * Ejecuta un flujo a mano sobre una conversación (recordatorio programado), sin esperar a su disparador. Solo corren
   * los activos. Devuelve si salió bien o por qué no.
   */
  async runManually(accountId: string, automationId: string, conversationId: string): Promise<{ ok: true } | { ok: false; reason: string }> {
    const res = await this.lanzar(accountId, automationId, conversationId);
    return res.ok ? { ok: true } : { ok: false, reason: res.reason };
  }

  /**
   * Como `runManually`, para escribirle primero a quien nunca escribió: lo que manda es si la plantilla salió. Si salió y
   * un paso posterior falló, se devuelve como aviso (repetir el flujo la mandaría dos veces). Si no salió, o el flujo
   * terminó sin enviar ninguna, es un fallo aunque los demás pasos hayan corrido.
   */
  async runFirstContact(accountId: string, automationId: string, conversationId: string): Promise<{ ok: true; aviso?: string } | { ok: false; reason: string }> {
    const res = await this.lanzar(accountId, automationId, conversationId);
    const log = res.log ?? [];
    if (log.some((l) => l.result === 'plantilla enviada')) return res.ok ? { ok: true } : { ok: true, aviso: res.reason };
    if (!res.ok) return { ok: false, reason: res.reason };
    const rechazo = log.find((l) => l.result.startsWith('plantilla no enviada: '));
    return { ok: false, reason: rechazo?.result.replace('plantilla no enviada: ', '') ?? 'El flujo terminó sin enviar ninguna plantilla' };
  }

  private async lanzar(accountId: string, automationId: string, conversationId: string): Promise<{ ok: true; log: { result: string }[] } | { ok: false; reason: string; log?: { result: string }[] }> {
    const automation = await this.prisma.automation.findFirst({ where: { id: automationId, accountId } });
    if (!automation) return { ok: false, reason: 'El flujo ya no existe' };
    if (!automation.isActive) return { ok: false, reason: 'El flujo está desactivado' };
    const conversation = await this.prisma.conversation.findFirst({ where: { id: conversationId, accountId }, select: { personId: true } });
    if (!conversation) return { ok: false, reason: 'La conversación ya no existe' };
    const graph = automation.graph as AutomationGraph;
    const start = graph.nodes.find((n) => n.data.kind === 'trigger');
    if (!start) return { ok: false, reason: 'El flujo no tiene un punto de inicio' };
    const run = await this.prisma.automationRun.create({ data: { accountId, automationId, conversationId } });
    await this.prisma.automation.update({ where: { id: automationId }, data: { runCount: { increment: 1 }, lastRunAt: new Date() } });
    await this.continueRun(run.id, this.next(graph, start.id), { accountId, conversationId, personId: conversation.personId });
    const after = await this.prisma.automationRun.findUniqueOrThrow({ where: { id: run.id } });
    const log = (after.log as { result: string }[] | null) ?? [];
    if (after.status !== 'FAILED') return { ok: true, log };
    const last = log.at(-1)?.result ?? 'falló un paso';
    return { ok: false, reason: `El flujo se detuvo: ${last.replace(/^error: /, '')}`, log };
  }

  // ───────────── Ejecución ─────────────

  private next(graph: AutomationGraph, nodeId: string, handle?: string): string | undefined {
    return graph.edges.find((e) => e.source === nodeId && (handle ? e.sourceHandle === handle : true))?.target;
  }

  async continueRun(runId: string, nodeId: string | undefined, ctx: AutomationContext) {
    const run = await this.prisma.automationRun.findUniqueOrThrow({ where: { id: runId }, include: { automation: true } });
    const graph = run.automation.graph as AutomationGraph;
    const log = (run.log as { node: string; result: string; at: string }[]) ?? [];
    let current = nodeId;
    let steps = 0;
    try {
      while (current && steps++ < MAX_STEPS) {
        const node = graph.nodes.find((n) => n.id === current);
        if (!node) break;
        const data = node.data;
        if (data.kind === 'wait') {
          const next = this.next(graph, node.id);
          log.push({ node: node.id, result: `espera ${data.minutes} min`, at: new Date().toISOString() });
          await this.prisma.automationRun.update({ where: { id: runId }, data: { status: 'WAITING', log: log as Prisma.InputJsonValue } });
          if (next) await this.queue.add('resume', { runId, nodeId: next, ctx }, { delay: data.minutes * 60_000, removeOnComplete: true });
          return;
        }
        if (data.kind === 'question') {
          const outcome = await this.ask(runId, node, ctx, log);
          if (outcome === 'waiting') return;
          current = this.next(graph, node.id, QUESTION_TIMEOUT_HANDLE);
          continue;
        }
        if (data.kind === 'condition') {
          const ok = await this.evaluate(node, ctx);
          log.push({ node: node.id, result: ok ? 'sí' : 'no', at: new Date().toISOString() });
          current = this.next(graph, node.id, ok ? 'yes' : 'no');
          continue;
        }
        if (data.kind === 'action') {
          const result = await this.execute(node, ctx, { kind: 'AUTOMATION', sourceId: run.automationId, sourceName: run.automation.name });
          log.push({ node: node.id, result, at: new Date().toISOString() });
        }
        current = this.next(graph, node.id);
      }
      await this.prisma.automationRun.update({
        where: { id: runId },
        data: { status: 'COMPLETED', finishedAt: new Date(), log: log as Prisma.InputJsonValue },
      });
    } catch (err) {
      log.push({ node: current ?? '?', result: `error: ${(err as Error).message}`, at: new Date().toISOString() });
      await this.prisma.automationRun.update({ where: { id: runId }, data: { status: 'FAILED', finishedAt: new Date(), log: log as Prisma.InputJsonValue } });
    }
  }

  // ───────────── Preguntas con botones (E2) ─────────────

  /**
   * Manda la pregunta y deja la ejecución esperando. Primero se anota la espera y después se envía: así un toque rapidísimo ya
   * encuentra dónde caer. Si no se pudo enviar (otro canal, ventana cerrada, error), no hay nada que esperar: devuelve «sin
   * enviar» y el flujo sigue por «no respondió».
   */
  private async ask(runId: string, node: AutomationNode, ctx: AutomationContext, log: { node: string; result: string; at: string }[]): Promise<'waiting' | 'unsent'> {
    if (node.data.kind !== 'question') return 'unsent';
    const q = node.data;
    const fallo = (motivo: string) => {
      log.push({ node: node.id, result: `pregunta no enviada: ${motivo}`, at: new Date().toISOString() });
      return 'unsent' as const;
    };
    if (!ctx.conversationId || !ctx.personId) return fallo('no hay conversación');
    const pending: PendingQuestion = {
      nodeId: node.id,
      field: q.field,
      options: q.buttons.map((b) => ({ id: b.id, title: b.title })),
      expiresAt: new Date(Date.now() + q.timeoutMinutes * 60_000).toISOString(),
      ctx,
    };
    const waitingLog = [...log, { node: node.id, result: `pregunta: espera ${q.timeoutMinutes} min`, at: new Date().toISOString() }];
    await this.prisma.automationRun.update({
      where: { id: runId },
      data: { status: 'WAITING', awaitingNodeId: node.id, pending: pending as unknown as Prisma.InputJsonValue, log: waitingLog as Prisma.InputJsonValue },
    });
    const sent = await this.inbox
      .sendQuestionForSystem(ctx.accountId, ctx.conversationId, { text: q.text, buttons: q.buttons.map((b) => ({ id: buttonReplyId(runId, node.id, b.id), title: b.title })) })
      .catch((err: Error) => ({ sent: false as const, reason: err.message }));
    if (!sent.sent) {
      // Si el envío falló, la espera se retira (si alguien ya la reclamó, que siga ese camino y no este).
      const { count } = await this.prisma.automationRun.updateMany({ where: { id: runId, awaitingNodeId: node.id }, data: { awaitingNodeId: null, status: 'RUNNING', pending: Prisma.DbNull } });
      if (count !== 1) return 'waiting';
      return fallo(sent.reason);
    }
    await this.queue.add('question-timeout', { runId, nodeId: node.id }, { jobId: this.timeoutJobId(runId, node.id), delay: q.timeoutMinutes * 60_000, removeOnComplete: true });
    return 'waiting';
  }

  private timeoutJobId(runId: string, nodeId: string) {
    return `qt_${runId}_${nodeId}`;
  }

  /** Vence el tiempo límite de una pregunta (lo llama el trabajo programado). */
  async questionTimeout(accountId: string | undefined, runId: string, nodeId: string): Promise<boolean> {
    const run = await this.prisma.automationRun.findUnique({ where: { id: runId }, select: { accountId: true } });
    if (!run || (accountId && run.accountId !== accountId)) return false;
    return this.resolveQuestion(run.accountId, runId, { expectNode: nodeId, via: 'timeout' });
  }

  /** La persona escribió texto libre en una conversación que esperaba una respuesta: esa pregunta sigue como «no respondió». */
  private async answerWithText(accountId: string, conversationId: string, messageId?: string): Promise<boolean> {
    const run = await this.prisma.automationRun.findFirst({ where: { accountId, conversationId, awaitingNodeId: { not: null } }, orderBy: { createdAt: 'desc' }, select: { id: true, awaitingNodeId: true } });
    if (!run?.awaitingNodeId) return false;
    return this.resolveQuestion(accountId, run.id, { expectNode: run.awaitingNodeId, via: 'text', messageId });
  }

  /**
   * Cierra la espera de una pregunta y sigue el flujo por el camino que toca. El cierre es una sola actualización condicionada a
   * que la ejecución siga esperando ese mismo paso: si el toque y el tiempo límite llegan casi a la vez, solo uno la gana y el
   * otro no hace nada. Devuelve si esta llamada fue la que la cerró.
   */
  private async resolveQuestion(accountId: string, runId: string, how: { expectNode: string; via: 'button' | 'text' | 'timeout'; buttonId?: string; messageId?: string }): Promise<boolean> {
    const run = await this.prisma.automationRun.findFirst({ where: { id: runId, accountId }, include: { automation: true } });
    if (!run || run.awaitingNodeId !== how.expectNode || !run.pending) return false;
    const pending = run.pending as unknown as PendingQuestion;
    const option = how.via === 'button' ? pending.options.find((o) => o.id === how.buttonId) : undefined;
    if (how.via === 'button' && !option) return false;
    const handle = option ? questionHandle(option.id) : QUESTION_TIMEOUT_HANDLE;
    const result = option ? `respondió: ${option.title}` : how.via === 'text' ? 'escribió otra cosa: sigue como no respondió' : 'no respondió a tiempo';
    const log = [...((run.log as { node: string; result: string; at: string }[]) ?? []), { node: how.expectNode, result, at: new Date().toISOString() }];
    const done: PendingQuestion = { ...pending, outcome: { via: how.via, buttonId: option?.id, answer: option?.title, messageId: how.messageId } };
    const { count } = await this.prisma.automationRun.updateMany({
      where: { id: runId, accountId, awaitingNodeId: how.expectNode },
      data: { awaitingNodeId: null, status: 'RUNNING', pending: done as unknown as Prisma.InputJsonValue, log: log as Prisma.InputJsonValue },
    });
    if (count !== 1) return false;
    if (how.via !== 'timeout') await this.queue.remove(this.timeoutJobId(runId, how.expectNode)).catch(() => undefined);
    const graph = run.automation.graph as AutomationGraph;
    if (option && pending.ctx.personId) {
      const saved = await this.identity.setCustomField(accountId, pending.ctx.personId, pending.field, option.title).catch(() => false);
      if (!saved) {
        log.push({ node: how.expectNode, result: `no se pudo guardar en «${pending.field}»`, at: new Date().toISOString() });
        await this.prisma.automationRun.update({ where: { id: runId }, data: { log: log as Prisma.InputJsonValue } });
      }
    }
    await this.continueRun(runId, this.next(graph, how.expectNode, handle), pending.ctx);
    return true;
  }

  private async evaluate(node: AutomationNode, ctx: AutomationContext): Promise<boolean> {
    if (node.data.kind !== 'condition') return false;
    const value = (node.data.value ?? '').toLowerCase();
    switch (node.data.field) {
      case 'message_contains':
        return (ctx.messageText ?? '').toLowerCase().includes(value);
      case 'channel_type': {
        if (!ctx.conversationId) return false;
        const c = await this.inbox.findForSystem(ctx.accountId, ctx.conversationId);
        return c?.channel.type.toLowerCase() === value;
      }
      case 'has_tag': {
        if (!ctx.personId) return false;
        const count = await this.prisma.personTag.count({ where: { personId: ctx.personId, tag: { name: { equals: node.data.value, mode: 'insensitive' } } } });
        return count > 0;
      }
      case 'within_business_hours': {
        const hour = Number(new Intl.DateTimeFormat('es-CO', { hour: 'numeric', hour12: false, timeZone: 'America/Bogota' }).format(new Date()));
        const day = new Date().toLocaleDateString('en-US', { weekday: 'short', timeZone: 'America/Bogota' });
        return !['Sat', 'Sun'].includes(day) && hour >= 8 && hour < 18;
      }
    }
  }

  private async execute(node: AutomationNode, ctx: AutomationContext, origin?: AuditOrigin): Promise<string> {
    if (node.data.kind !== 'action') return 'omitido';
    const d = node.data;
    const conv = ctx.conversationId;
    switch (d.action) {
      case 'send_message':
        if (!conv || !d.text) return 'sin conversación o texto';
        await this.inbox.deliver(ctx.accountId, conv, { senderType: 'SYSTEM', type: 'TEXT', body: d.text });
        return 'mensaje enviado';
      case 'send_template':
        if (!conv || !d.templateName) return 'sin conversación o plantilla';
        {
          const result = await this.inbox.sendTemplateForSystem(ctx.accountId, conv, d.templateName, d.templateLanguage);
          return result.sent ? 'plantilla enviada' : `plantilla no enviada: ${result.reason}`;
        }
      case 'internal_note':
        if (!conv || !d.text) return 'sin conversación o texto';
        await this.inbox.addSystemNote(ctx.accountId, conv, `⚙️ ${d.text}`);
        return 'nota creada';
      case 'add_tag':
        if (!ctx.personId || !d.tagName) return 'sin persona o etiqueta';
        await this.tags.tagPersonByNames(ctx.accountId, ctx.personId, [d.tagName], undefined, origin);
        return `etiqueta ${d.tagName}`;
      case 'assign_round_robin':
        if (!conv) return 'sin conversación';
        return (await this.routing.autoAssign(ctx.accountId, conv, 'ROUND_ROBIN')) ? 'asignada' : 'nadie conectado';
      case 'move_stage': {
        if (!ctx.personId || !d.stageName) return 'sin persona o etapa';
        const opp = await this.prisma.opportunity.findFirst({ where: { accountId: ctx.accountId, personId: ctx.personId, closedAt: null }, orderBy: { updatedAt: 'desc' } });
        if (!opp) return 'sin oportunidad abierta';
        await this.pipeline.moveByStageName(ctx.accountId, opp.id, d.stageName, origin);
        return `movida a ${d.stageName}`;
      }
      case 'disable_ai':
        if (!conv) return 'sin conversación';
        await this.inbox.updateForSystem(ctx.accountId, conv, { aiState: 'PAUSED' });
        return 'Redzy en pausa';
      case 'handoff':
        if (!conv) return 'sin conversación';
        await this.routing.handoff(ctx.accountId, conv, { reason: 'Regla de automatización' });
        return 'pasada a asesor';
      case 'start_sequence': {
        if (!ctx.personId || !d.sequenceId) return 'sin persona o secuencia';
        try {
          const r = await this.sequences.enroll(ctx.accountId, d.sequenceId, [ctx.personId], 'FLOW');
          return r.enrolled ? 'inscrito en la secuencia' : 'no inscrito en la secuencia';
        } catch (err) {
          return `no inscrito en la secuencia: ${(err as Error).message}`;
        }
      }
      case 'webhook': {
        if (!d.url) return 'sin URL';
        const body = JSON.stringify({ event: 'automation', ...ctx, at: new Date().toISOString() });
        // No sale a redes internas ni al propio servidor (se revisa al conectar).
        const res = await postJsonSafely(d.url, body, { 'x-redzy-signature': `sha256=${this.crypto.hmacSha256Hex(ctx.accountId, body)}` });
        if (res.blocked) return 'webhook bloqueado: dirección interna o no permitida';
        return res.statusCode ? `webhook ${res.statusCode}` : `webhook sin respuesta: ${res.error}`;
      }
    }
  }
}
