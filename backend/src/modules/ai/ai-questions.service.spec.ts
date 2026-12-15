import { ConflictException, NotFoundException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { TenantContext } from '../../common/context/tenant-context.js';
import { AiQuestionsService } from './ai-questions.service.js';

type Q = { id: string; accountId: string; conversationId: string; question: string; status: string; answer: string | null; lessonId: string | null; createdAt: Date; resolvedAt: Date | null; answeredById?: string | null };
let n = 0;
const q = (o: Partial<Q> = {}): Q => ({ id: `q${++n}`, accountId: 'acc-1', conversationId: `c${n}`, question: `¿Pregunta ${n}?`, status: 'PENDING', answer: null, lessonId: null, createdAt: new Date(2026, 11, 1, 0, n), resolvedAt: null, ...o });

function setup(rows: Q[] = [], lessonResult: unknown = { id: 'l1' }) {
  const match = (r: Record<string, any>, w: Record<string, any>) => Object.entries(w).every(([k, v]) => (v && typeof v === 'object' && 'in' in v ? v.in.includes(r[k]) : r[k] === v));
  const prisma = {
    aiUnansweredQuestion: {
      findMany: vi.fn(async ({ where, take }: any) => rows.filter((r) => match(r, where)).sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()).slice(0, take ?? 1e9)),
      findFirst: vi.fn(async ({ where }: any) => rows.find((r) => match(r, where)) ?? null),
      count: vi.fn(async ({ where }: any) => rows.filter((r) => match(r, where)).length),
      create: vi.fn(async ({ data }: any) => rows.push(q(data))),
      updateMany: vi.fn(async ({ where, data }: any) => {
        const hit = rows.filter((r) => match(r, where));
        hit.forEach((r) => Object.assign(r, data));
        return { count: hit.length };
      }),
    },
  };
  const lessons = { addFromQuestion: vi.fn(async (..._a: unknown[]) => lessonResult) };
  const service = new AiQuestionsService(prisma as never, lessons as never);
  const as = <T,>(accountId: string, fn: () => Promise<T>) => TenantContext.run({ userId: 'u1', accountId, role: 'OWNER', isPlatformAdmin: false }, fn);
  return { service, prisma, lessons, rows, as };
}

describe('AiQuestionsService.record', () => {
  it('guarda la pregunta de la cuenta, limpia espacios y la corta a 500', async () => {
    const { service, rows } = setup();
    expect(await service.record('acc-1', 'c1', `  ¿Hacen   envíos?\n${'x'.repeat(600)}`)).toBe(true);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.accountId).toBe('acc-1');
    expect(rows[0]!.question.length).toBe(500);
    expect(rows[0]!.question.startsWith('¿Hacen envíos? x')).toBe(true);
  });
  it('no repite: una sola pendiente por chat y la misma pregunta no se guarda dos veces', async () => {
    const { service, rows } = setup([q({ conversationId: 'c1', question: '¿Hacen envíos?' })]);
    expect(await service.record('acc-1', 'c1', 'otra cosa')).toBe(false);
    expect(await service.record('acc-1', 'c9', '¿HACEN ENVÍOS?')).toBe(false);
    expect(rows).toHaveLength(1);
  });
  it('lo pendiente de otra cuenta no bloquea guardar la pregunta de esta', async () => {
    const { service, rows } = setup([q({ accountId: 'acc-2', conversationId: 'c1', question: '¿Hacen envíos?' })]);
    expect(await service.record('acc-1', 'c1', '¿Hacen envíos?')).toBe(true);
    expect(rows).toHaveLength(2);
  });
  it('un texto vacío no guarda nada', async () => {
    const { service, rows } = setup();
    expect(await service.record('acc-1', 'c1', '   ')).toBe(false);
    expect(rows).toHaveLength(0);
  });
});

describe('AiQuestionsService.list / answer / discard', () => {
  it('lista solo las de la cuenta que pregunta', async () => {
    const { service, as } = setup([q({ question: 'mía' }), q({ accountId: 'acc-2', question: 'ajena' })]);
    const r = await as('acc-1', () => service.list());
    expect(r.pending.map((x) => x.question)).toEqual(['mía']);
    expect(await as('acc-1', () => service.pendingCount())).toBe(1);
  });

  it('al responder crea la lección por aprobar (con la pregunta y la respuesta) y deja la pregunta resuelta', async () => {
    const { service, lessons, rows, as } = setup([q({ id: 'qa', question: '¿Hay garantía?' })]);
    const r = await as('acc-1', () => service.answer('qa', '  Sí,   12 meses. '));
    expect(r).toEqual({ id: 'qa', lessonCreated: true, lessonId: 'l1' });
    expect(lessons.addFromQuestion).toHaveBeenCalledWith('acc-1', 'u1', 'Si preguntan «¿Hay garantía?»: Sí, 12 meses.');
    expect(rows[0]).toMatchObject({ status: 'ANSWERED', answer: 'Sí, 12 meses.', lessonId: 'l1', answeredById: 'u1' });
  });

  it('otra cuenta no puede responder ni descartar la pregunta: «no encontrada» y no se crea nada', async () => {
    const { service, lessons, rows, as } = setup([q({ id: 'qa', accountId: 'acc-1' })]);
    await expect(as('acc-2', () => service.answer('qa', 'hola'))).rejects.toBeInstanceOf(NotFoundException);
    await expect(as('acc-2', () => service.discard('qa'))).rejects.toBeInstanceOf(NotFoundException);
    expect(lessons.addFromQuestion).not.toHaveBeenCalled();
    expect(rows[0]!.status).toBe('PENDING');
  });

  it('una pregunta ya resuelta no se responde otra vez', async () => {
    const { service, lessons, as } = setup([q({ id: 'qa', status: 'ANSWERED' })]);
    await expect(as('acc-1', () => service.answer('qa', 'hola'))).rejects.toBeInstanceOf(ConflictException);
    expect(lessons.addFromQuestion).not.toHaveBeenCalled();
  });

  it('si la lección ya existía igual, la pregunta igual queda respondida y lo dice', async () => {
    const { service, as } = setup([q({ id: 'qa' })], null);
    expect(await as('acc-1', () => service.answer('qa', 'Sí'))).toEqual({ id: 'qa', lessonCreated: false, lessonId: null });
  });

  it('descartar la saca de la lista sin crear lección', async () => {
    const { service, lessons, rows, as } = setup([q({ id: 'qa' })]);
    await as('acc-1', () => service.discard('qa'));
    expect(rows[0]!.status).toBe('DISCARDED');
    expect(lessons.addFromQuestion).not.toHaveBeenCalled();
    await expect(as('acc-1', () => service.discard('qa'))).rejects.toBeInstanceOf(ConflictException);
  });
});
