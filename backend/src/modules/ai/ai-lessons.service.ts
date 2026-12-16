import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { z } from 'zod';
import { PrismaService } from '../../infrastructure/prisma/prisma.service.js';
import { TenantContext } from '../../common/context/tenant-context.js';
import { AiBudgetExceededError, AiGatewayService, AiUnavailableError } from './ai-gateway.service.js';
import { MAX_ACTIVE, MAX_CHARS, MAX_LESSON_LENGTH, capLessons, improvement, lessonKey } from './lessons.js';
import { SIMILARITY_HIT_MIN, normalize } from './suggestion-metrics.js';

/** Correcciones que se leen cada vez que se proponen lecciones. */
const MAX_CASES = 30;
/** Lecciones que la IA puede proponer de una vez. */
const MAX_PROPOSED = 5;

const proposedSchema = z.object({
  lessons: z.array(z.string().max(MAX_LESSON_LENGTH)).max(MAX_PROPOSED).describe('Reglas cortas y generales, una por elemento'),
});

const SYSTEM = [
  'Eres quien revisa el trabajo del asistente de ventas por chat de un negocio.',
  'Recibes casos en los que una persona del equipo corrigió lo que el asistente propuso.',
  `Resume lo que se repite en pocas lecciones (como máximo ${MAX_PROPOSED}): reglas cortas, generales y claras sobre cómo debe responder el asistente.`,
  'Cada lección va en una sola frase, sin nombres de personas, teléfonos ni datos de clientes, y sin repetir ejemplos textuales.',
  'Si los casos no muestran un patrón útil, devuelve una lista vacía. No inventes reglas.',
].join('\n');

type LessonAction = 'approve' | 'discard' | 'disable';

/**
 * Lecciones de la cuenta (plan ia-aprende-de-verdad): la IA de trabajo interno las propone a partir de las correcciones,
 * una persona las aprueba y solo entonces la IA de atención las usa. Todo filtra por cuenta.
 */
@Injectable()
export class AiLessonsService {
  private readonly log = new Logger(AiLessonsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly gateway: AiGatewayService,
  ) {}

  /** Por aprobar, activas y apagadas de la cuenta, con cuánto del tope se usa. */
  async list() {
    const { accountId } = TenantContext.current();
    const rows = await this.prisma.aiLesson.findMany({ where: { accountId, status: { in: ['PENDING', 'ACTIVE', 'DISABLED'] } }, orderBy: { createdAt: 'desc' } });
    const active = rows.filter((l) => l.status === 'ACTIVE');
    return {
      pending: rows.filter((l) => l.status === 'PENDING'),
      active,
      disabled: rows.filter((l) => l.status === 'DISABLED'),
      capacity: { used: active.length, max: MAX_ACTIVE, chars: active.reduce((s, l) => s + l.text.length, 0), maxChars: MAX_CHARS },
    };
  }

  /** Propone lecciones a partir de las correcciones de la cuenta que aún no dieron ninguna. */
  async propose() {
    return this.proposeFor(TenantContext.current().accountId);
  }

  async proposeFor(accountId: string): Promise<{ created: number }> {
    const used = new Set((await this.prisma.aiLesson.findMany({ where: { accountId } })).flatMap((l) => l.sourceSuggestionIds));
    const recent = await this.prisma.aiSuggestion.findMany({
      where: { accountId, status: { not: 'PENDING' } },
      orderBy: { resolvedAt: 'desc' },
      take: MAX_CASES * 3,
      select: { id: true, status: true, similarity: true, text: true, finalText: true, correction: true, lessonReviewedAt: true },
    });
    const cases = recent
      .filter((s) => !used.has(s.id) && !s.lessonReviewedAt)
      .filter((s) => s.correction || s.status === 'UNUSED' || (s.status === 'EDITED' && (s.similarity ?? 0) < SIMILARITY_HIT_MIN))
      .slice(0, MAX_CASES);
    if (!cases.length) return { created: 0 };

    const content = cases
      .map((c, i) => [`Caso ${i + 1}`, `Propuesta de la IA: ${normalize(c.text)}`, c.finalText ? `Lo que se envió: ${normalize(c.finalText)}` : 'No se usó la propuesta.', c.correction ? `Lo que dijo el equipo: ${normalize(c.correction)}` : ''].filter(Boolean).join('\n'))
      .join('\n\n');
    let proposed: string[];
    try {
      const result = await this.gateway.run({ accountId, task: 'LESSONS' }, { system: SYSTEM, messages: [{ role: 'user', content }], schema: proposedSchema, maxTokens: 800 });
      proposed = result.data?.lessons ?? [];
    } catch (err) {
      if (err instanceof AiUnavailableError || err instanceof AiBudgetExceededError) {
        throw new ServiceUnavailableException('La IA no está disponible o se alcanzó el tope de gasto: no se propusieron lecciones.');
      }
      throw err;
    }
    // Ya se le mostraron a la IA: no se repiten mañana aunque no hayan dado una lección nueva.
    await this.prisma.aiSuggestion.updateMany({ where: { accountId, id: { in: cases.map((c) => c.id) } }, data: { lessonReviewedAt: new Date() } });
    const seen = new Set<string>();
    const data = proposed
      .map((t) => normalize(t))
      .filter((t) => t && t.length <= MAX_LESSON_LENGTH)
      .filter((t) => !seen.has(lessonKey(t)) && !!seen.add(lessonKey(t)))
      .map((text) => ({ accountId, text, textKey: lessonKey(text), origin: 'AUTO' as const, sourceSuggestionIds: cases.map((c) => c.id) }));
    if (!data.length) return { created: 0 };
    const { count } = await this.prisma.aiLesson.createMany({ data, skipDuplicates: true });
    return { created: count };
  }

  /** Una corrección de «Corregir» marcada para convertirse en lección: queda por aprobar. */
  async addFromCorrection(accountId: string, userId: string, text: string, suggestionId: string) {
    const clean = normalize(text);
    if (!clean || clean.length > MAX_LESSON_LENGTH) throw new BadRequestException(`La lección debe tener entre 1 y ${MAX_LESSON_LENGTH} caracteres`);
    try {
      return await this.prisma.aiLesson.create({ data: { accountId, text: clean, textKey: lessonKey(clean), origin: 'CORRECTION', sourceSuggestionIds: [suggestionId], createdById: userId } });
    } catch (err) {
      if ((err as { code?: string }).code === 'P2002') return null; // ya existía una igual
      throw err;
    }
  }

  /** La respuesta a una pregunta sin respuesta: queda por aprobar. Si ya existía una igual, no se repite. */
  async addFromQuestion(accountId: string, userId: string, text: string) {
    const clean = normalize(text);
    if (!clean || clean.length > MAX_LESSON_LENGTH) throw new BadRequestException(`La lección debe tener entre 1 y ${MAX_LESSON_LENGTH} caracteres`);
    try {
      return await this.prisma.aiLesson.create({ data: { accountId, text: clean, textKey: lessonKey(clean), origin: 'QUESTION', createdById: userId } });
    } catch (err) {
      if ((err as { code?: string }).code === 'P2002') return null;
      throw err;
    }
  }

  async decide(id: string, action: LessonAction, text?: string) {
    const { accountId, userId } = TenantContext.current();
    const lesson = await this.prisma.aiLesson.findFirst({ where: { id, accountId } });
    if (!lesson) throw new NotFoundException('Lección no encontrada');
    const now = new Date();

    if (action === 'discard') {
      if (lesson.status !== 'PENDING') throw new ConflictException('Solo se descartan las lecciones por aprobar');
      return this.prisma.aiLesson.update({ where: { id }, data: { status: 'DISCARDED', decidedById: userId, decidedAt: now } });
    }
    if (action === 'disable') {
      if (lesson.status !== 'ACTIVE') throw new ConflictException('Solo se desactivan las lecciones activas');
      return this.prisma.aiLesson.update({ where: { id }, data: { status: 'DISABLED', decidedById: userId, decidedAt: now } });
    }

    if (lesson.status !== 'PENDING' && lesson.status !== 'DISABLED') throw new ConflictException('Esta lección no se puede aprobar');
    const finalText = text === undefined ? lesson.text : normalize(text);
    if (!finalText || finalText.length > MAX_LESSON_LENGTH) throw new BadRequestException(`La lección debe tener entre 1 y ${MAX_LESSON_LENGTH} caracteres`);
    const active = await this.prisma.aiLesson.findMany({ where: { accountId, status: 'ACTIVE' } });
    if (active.length >= MAX_ACTIVE) throw new ConflictException(`Ya hay ${MAX_ACTIVE} lecciones activas: desactiva alguna antes de aprobar otra`);
    if (active.reduce((s, l) => s + l.text.length, 0) + finalText.length > MAX_CHARS) throw new ConflictException('Las lecciones activas ya ocupan todo el espacio permitido: desactiva alguna antes de aprobar otra');
    const key = lessonKey(finalText);
    if (key !== lesson.textKey) {
      const other = await this.prisma.aiLesson.findFirst({ where: { accountId, textKey: key } });
      if (other) throw new ConflictException('Ya existe una lección igual');
    }
    return this.prisma.aiLesson.update({ where: { id }, data: { status: 'ACTIVE', text: finalText, textKey: key, decidedById: userId, decidedAt: now, activatedAt: now } });
  }

  /** Lo que recibe la IA de atención: solo las activas de esa cuenta, las más recientes primero y dentro del tope. */
  async activeForPrompt(accountId: string): Promise<string[]> {
    const rows = await this.prisma.aiLesson.findMany({ where: { accountId, status: 'ACTIVE' }, orderBy: { activatedAt: 'desc' }, take: MAX_ACTIVE });
    return capLessons(rows);
  }

  /** Acierto antes y después de la primera lección activa de la cuenta. */
  async improvement(accountId: string) {
    const first = await this.prisma.aiLesson.findFirst({ where: { accountId, activatedAt: { not: null } }, orderBy: { activatedAt: 'asc' } });
    const at = first?.activatedAt ?? null;
    if (!at) return improvement([], null);
    const select = { status: true, similarity: true, resolvedAt: true };
    // Cada lado se pide por separado: así uno no se queda sin filas por culpa del otro.
    const [after, before] = await Promise.all([
      this.prisma.aiSuggestion.findMany({ where: { accountId, status: { not: 'PENDING' }, resolvedAt: { gte: at } }, orderBy: { resolvedAt: 'desc' }, take: 100, select }),
      this.prisma.aiSuggestion.findMany({ where: { accountId, status: { not: 'PENDING' }, resolvedAt: { lt: at } }, orderBy: { resolvedAt: 'desc' }, take: 100, select }),
    ]);
    return improvement([...after, ...before] as never, at);
  }

  /** Una vez al día, de madrugada. */
  @Cron('30 6 * * *')
  async proposeDaily() {
    await this.proposeForAll();
  }

  /** Trabajo diario: cada cuenta con correcciones nuevas propone lecciones; si una falla, las demás siguen. */
  async proposeForAll() {
    const accounts = await this.prisma.aiSuggestion.findMany({ where: { lessonReviewedAt: null, OR: [{ status: { in: ['EDITED', 'UNUSED'] } }, { correction: { not: null } }] }, distinct: ['accountId'], select: { accountId: true } });
    for (const { accountId } of accounts) {
      try {
        await this.proposeFor(accountId);
      } catch (err) {
        this.log.warn(`No se pudieron proponer lecciones para la cuenta ${accountId}: ${(err as Error).message}`);
      }
    }
  }
}
