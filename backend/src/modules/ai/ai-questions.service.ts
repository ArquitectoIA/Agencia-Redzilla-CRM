import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../infrastructure/prisma/prisma.service.js';
import { TenantContext } from '../../common/context/tenant-context.js';
import { AiLessonsService } from './ai-lessons.service.js';
import { MAX_ANSWER_LENGTH, MAX_QUESTION_LENGTH, lessonFromAnswer } from './questions.js';

/** Preguntas pendientes que se guardan por cuenta como máximo: así la lista no crece sin fin. */
const MAX_PENDING = 200;
/** Ya respondidas o descartadas que se siguen mostrando. */
const RECENT_RESOLVED = 20;

/**
 * Preguntas sin respuesta (D4): lo que la IA dijo que no sabía contestar. Una persona escribe la respuesta
 * y esa respuesta queda como lección por aprobar. Todo filtra por cuenta.
 */
@Injectable()
export class AiQuestionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly lessons: AiLessonsService,
  ) {}

  /** La IA no supo responder: guarda lo que preguntó el cliente. Una sola pendiente por conversación y sin repetir la misma pregunta. */
  async record(accountId: string, conversationId: string, question: string): Promise<boolean> {
    const clean = question.replace(/\s+/g, ' ').trim().slice(0, MAX_QUESTION_LENGTH);
    if (!clean) return false;
    const pendientes = await this.prisma.aiUnansweredQuestion.findMany({ where: { accountId, status: 'PENDING' }, select: { conversationId: true, question: true } });
    if (pendientes.length >= MAX_PENDING) return false;
    if (pendientes.some((p) => p.conversationId === conversationId || p.question.toLowerCase() === clean.toLowerCase())) return false;
    await this.prisma.aiUnansweredQuestion.create({ data: { accountId, conversationId, question: clean } });
    return true;
  }

  /** Las pendientes (la más reciente primero) y las últimas que ya se resolvieron. */
  async list() {
    const { accountId } = TenantContext.current();
    const [pending, resolved] = await Promise.all([
      this.prisma.aiUnansweredQuestion.findMany({ where: { accountId, status: 'PENDING' }, orderBy: { createdAt: 'desc' }, take: MAX_PENDING }),
      this.prisma.aiUnansweredQuestion.findMany({ where: { accountId, status: { in: ['ANSWERED', 'DISCARDED'] } }, orderBy: { resolvedAt: 'desc' }, take: RECENT_RESOLVED }),
    ]);
    return { pending, resolved, maxAnswer: MAX_ANSWER_LENGTH };
  }

  /** Cuántas hay por responder (para el aviso de la pestaña). */
  async pendingCount() {
    const { accountId } = TenantContext.current();
    return this.prisma.aiUnansweredQuestion.count({ where: { accountId, status: 'PENDING' } });
  }

  /** Escribe la respuesta: la pregunta queda resuelta y se crea una lección por aprobar. */
  async answer(id: string, answerText: string) {
    const { accountId, userId } = TenantContext.current();
    const q = await this.prisma.aiUnansweredQuestion.findFirst({ where: { id, accountId } });
    if (!q) throw new NotFoundException('Pregunta no encontrada');
    if (q.status !== 'PENDING') throw new ConflictException('Esta pregunta ya se resolvió');
    const answer = answerText.replace(/\s+/g, ' ').trim();
    const lesson = await this.lessons.addFromQuestion(accountId, userId, lessonFromAnswer(q.question, answer));
    // Solo una persona a la vez gana: si otra ya la resolvió, esta no pisa su respuesta.
    const done = await this.prisma.aiUnansweredQuestion.updateMany({
      where: { id, accountId, status: 'PENDING' },
      data: { status: 'ANSWERED', answer, lessonId: lesson?.id ?? null, answeredById: userId, resolvedAt: new Date() },
    });
    if (!done.count) throw new ConflictException('Esta pregunta ya se resolvió');
    return { id, lessonCreated: !!lesson, lessonId: lesson?.id ?? null };
  }

  /** La pregunta no hace falta (spam, tema que no se atiende): sale de la lista sin crear lección. */
  async discard(id: string) {
    const { accountId, userId } = TenantContext.current();
    const done = await this.prisma.aiUnansweredQuestion.updateMany({ where: { id, accountId, status: 'PENDING' }, data: { status: 'DISCARDED', answeredById: userId, resolvedAt: new Date() } });
    if (!done.count) {
      const exists = await this.prisma.aiUnansweredQuestion.findFirst({ where: { id, accountId }, select: { id: true } });
      if (!exists) throw new NotFoundException('Pregunta no encontrada');
      throw new ConflictException('Esta pregunta ya se resolvió');
    }
    return { id };
  }
}
