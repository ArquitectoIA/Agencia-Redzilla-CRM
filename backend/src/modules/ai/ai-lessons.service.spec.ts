import { ConflictException, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { TenantContext } from '../../common/context/tenant-context.js';
import { AiBudgetExceededError, AiUnavailableError } from './ai-gateway.service.js';
import { AiLessonsService } from './ai-lessons.service.js';
import { MAX_ACTIVE } from './lessons.js';

type Lesson = { id: string; accountId: string; text: string; textKey: string; status: string; origin: string; sourceSuggestionIds: string[]; createdAt: Date; activatedAt: Date | null; decidedById?: string | null; decidedAt?: Date | null };
type Sug = { lessonReviewedAt?: Date | null; id: string; accountId: string; status: string; similarity: number | null; text: string; finalText: string | null; correction: string | null; createdAt: Date; resolvedAt: Date | null };

const key = (t: string) => t.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
let n = 0;
const lesson = (o: Partial<Lesson> & { text: string }): Lesson => ({ id: `l${++n}`, accountId: 'acc-1', textKey: key(o.text), status: 'PENDING', origin: 'AUTO', sourceSuggestionIds: [], createdAt: new Date(2026, 11, n), activatedAt: null, ...o });
const sug = (o: Partial<Sug> & { id: string }): Sug => ({ accountId: 'acc-1', status: 'EDITED', similarity: 0.4, text: 'Hola', finalText: 'Buenas', correction: null, createdAt: new Date(), resolvedAt: new Date(), ...o });

function setup(f: { lessons?: Lesson[]; suggestions?: Sug[]; ai?: (...a: unknown[]) => Promise<unknown> } = {}) {
  const lessons = f.lessons ?? [];
  const suggestions = (f.suggestions ?? []).map((s) => ({ ...s }));
  const match = (row: Record<string, any>, where: Record<string, any>) => Object.entries(where).every(([k, v]) => (v && typeof v === 'object' && 'in' in v ? v.in.includes(row[k]) : v && typeof v === 'object' && 'not' in v ? row[k] !== v.not : v && typeof v === 'object' && 'gte' in v ? row[k] >= v.gte : v && typeof v === 'object' && 'lt' in v ? row[k] < v.lt : row[k] === v));
  const order = (rows: any[], ob?: Record<string, 'asc' | 'desc'>) => {
    const [k, d] = ob ? Object.entries(ob)[0]! : ['createdAt', 'desc'];
    const t = (r: any) => r[k]?.getTime?.() ?? 0;
    return [...rows].sort((a, b) => (d === 'asc' ? t(a) - t(b) : t(b) - t(a)));
  };
  const prisma: Record<string, any> = {
    aiLesson: {
      findMany: vi.fn(async ({ where, orderBy }: any) => order(lessons.filter((l) => match(l, where)), orderBy)),
      findFirst: vi.fn(async ({ where, orderBy }: any) => order(lessons.filter((l) => match(l, where)), orderBy)[0] ?? null),
      count: vi.fn(async ({ where }: any) => lessons.filter((l) => match(l, where)).length),
      update: vi.fn(async ({ where, data }: any) => Object.assign(lessons.find((l) => l.id === where.id)!, data)),
      createMany: vi.fn(async ({ data }: any) => {
        let count = 0;
        for (const d of data) if (!lessons.some((l) => l.accountId === d.accountId && l.textKey === d.textKey)) (lessons.push(lesson({ ...d })), count++);
        return { count };
      }),
      create: vi.fn(async ({ data }: any) => {
        if (lessons.some((l) => l.accountId === data.accountId && l.textKey === data.textKey)) throw Object.assign(new Error('unique'), { code: 'P2002' });
        const l = lesson({ ...data });
        lessons.push(l);
        return l;
      }),
    },
    aiSuggestion: {
      findMany: vi.fn(async ({ where, orderBy, take }: any) => order(suggestions.filter((s) => match(s, where)), orderBy).slice(0, take ?? 1e9)),
      updateMany: vi.fn(async ({ where, data }: any) => {
        const hit = suggestions.filter((s) => s.accountId === where.accountId && where.id.in.includes(s.id));
        hit.forEach((s) => Object.assign(s, data));
        return { count: hit.length };
      }),
    },
  };
  const gateway = { run: vi.fn(f.ai ?? (async (..._a: unknown[]) => ({ data: { lessons: ['Tutea al cliente', 'No prometas descuentos'] }, model: 'mock-small' }))) };
  const service = new AiLessonsService(prisma as never, gateway as never);
  const as = <T,>(accountId: string, fn: () => Promise<T>) => TenantContext.run({ userId: 'u1', accountId, role: 'OWNER', isPlatformAdmin: false }, fn);
  return { service, prisma, gateway, lessons, suggestions, as };
}

describe('AiLessonsService.propose', () => {
  const corr = [sug({ id: 's1' }), sug({ id: 's2', status: 'UNUSED', similarity: 0.1 }), sug({ id: 's3', status: 'SENT_AS_IS', similarity: 1 }), sug({ id: 's4', status: 'SENT_AS_IS', similarity: 1, correction: 'más corto' })];

  it('crea lecciones por aprobar solo a partir de las correcciones, con sus sugerencias de origen (AC1)', async () => {
    const { service, lessons, gateway, as } = setup({ suggestions: corr });
    const r = await as('acc-1', () => service.propose());
    expect(r).toEqual({ created: 2 });
    expect(lessons.map((l) => [l.status, l.origin, l.accountId])).toEqual([['PENDING', 'AUTO', 'acc-1'], ['PENDING', 'AUTO', 'acc-1']]);
    expect(lessons[0]!.sourceSuggestionIds.sort()).toEqual(['s1', 's2', 's4']); // la s3 se envió igual: no es corrección
    expect(gateway.run.mock.calls[0]![0]).toMatchObject({ accountId: 'acc-1', task: 'LESSONS' });
  });
  it('no repite una lección igual a una que ya existe, aunque esté descartada (AC1)', async () => {
    const { service, lessons, as } = setup({ suggestions: corr, lessons: [lesson({ text: 'tutea al cliente!', status: 'DISCARDED' })] });
    expect(await as('acc-1', () => service.propose())).toEqual({ created: 1 });
    expect(lessons.filter((l) => l.status === 'PENDING')).toHaveLength(1);
  });
  it('no vuelve a usar correcciones que ya dieron lecciones', async () => {
    const { service, gateway, as } = setup({ suggestions: corr, lessons: [lesson({ text: 'otra', sourceSuggestionIds: ['s1', 's2', 's4'] })] });
    expect(await as('acc-1', () => service.propose())).toEqual({ created: 0 });
    expect(gateway.run).not.toHaveBeenCalled();
  });
  it('a la IA solo le llega el texto propuesto, el enviado y la frase de corrección, sin datos de la persona', async () => {
    const { service, gateway, as } = setup({ suggestions: corr });
    await as('acc-1', () => service.propose());
    const pedido = gateway.run.mock.calls[0]![1] as { system: string; messages: { content: string }[] };
    const texto = pedido.system + pedido.messages.map((m) => m.content).join('\n');
    expect(texto).toContain('Buenas');
    expect(texto).toContain('más corto');
    expect(texto).not.toMatch(/conversationId|personId|phone|teléfono: \d/i);
  });
  it('no manda a la IA propuestas pendientes ni ediciones casi iguales, y marca los casos como revisados aunque no den lección', async () => {
    const casos = [sug({ id: 'x1', text: 'EDICION-LEVE', similarity: 0.95 }), sug({ id: 'x2', text: 'PENDIENTE-X', status: 'PENDING', resolvedAt: null, correction: 'algo' }), sug({ id: 'x3', text: 'NO-USADA', status: 'UNUSED', similarity: 0 })];
    const { service, gateway, suggestions, as } = setup({ suggestions: casos, ai: async () => ({ data: { lessons: [] }, model: 'mock-small' }) });
    expect(await as('acc-1', () => service.propose())).toEqual({ created: 0 });
    const contenido = ((gateway.run.mock.calls[0]![1] as { messages: { content: string }[] }).messages[0]!.content);
    expect(contenido).toContain('NO-USADA');
    expect(contenido).not.toContain('EDICION-LEVE');
    expect(contenido).not.toContain('PENDIENTE-X');
    expect(suggestions.find((s) => s.id === 'x3')!.lessonReviewedAt).toBeInstanceOf(Date);
    // solo se marcan los que de verdad se le mostraron a la IA
    expect(suggestions.find((s) => s.id === 'x1')!.lessonReviewedAt).toBeFalsy();
    expect(suggestions.find((s) => s.id === 'x2')!.lessonReviewedAt).toBeFalsy();
    await as('acc-1', () => service.propose());
    expect(gateway.run).toHaveBeenCalledTimes(1); // mañana no se repite el mismo gasto
  });
  it('el trabajo diario recorre las cuentas con casos (también los de «Corregir») y si una falla sigue con las demás', async () => {
    const { service, prisma } = setup();
    prisma.aiSuggestion.findMany = vi.fn(async () => [{ accountId: 'a' }, { accountId: 'b' }]);
    const spy = vi.spyOn(service, 'proposeFor').mockRejectedValueOnce(new Error('boom')).mockResolvedValueOnce({ created: 0 });
    await service.proposeForAll();
    expect(spy).toHaveBeenCalledTimes(2);
    expect(prisma.aiSuggestion.findMany.mock.calls[0]![0]).toEqual({
      where: { lessonReviewedAt: null, OR: [{ status: { in: ['EDITED', 'UNUSED'] } }, { correction: { not: null } }] },
      distinct: ['accountId'],
      select: { accountId: true },
    });
  });
  it('sin servicio o sin presupuesto no se crea nada y se avisa claro (AC10)', async () => {
    for (const err of [new AiUnavailableError(['x']), new AiBudgetExceededError()]) {
      const { service, lessons, suggestions, as } = setup({ suggestions: corr, ai: async () => { throw err; } });
      await expect(as('acc-1', () => service.propose())).rejects.toBeInstanceOf(ServiceUnavailableException);
      expect(lessons).toHaveLength(0);
      // Si la IA no pudo, los casos NO se marcan: mañana se vuelve a intentar.
      expect(suggestions.every((s) => !s.lessonReviewedAt)).toBe(true);
    }
  });
  it('ignora las correcciones de otra cuenta (AC9)', async () => {
    const { service, gateway, as } = setup({ suggestions: [sug({ id: 'x', accountId: 'acc-2' })] });
    expect(await as('acc-1', () => service.propose())).toEqual({ created: 0 });
    expect(gateway.run).not.toHaveBeenCalled();
  });
});

describe('AiLessonsService.decide', () => {
  it('aprobar la activa, guarda quién y cuándo, y permite editar el texto antes (AC5)', async () => {
    const { service, lessons, as } = setup({ lessons: [lesson({ id: 'p1', text: 'tutea' })] });
    const r = await as('acc-1', () => service.decide('p1', 'approve', '  Tutea siempre al cliente '));
    expect(r.status).toBe('ACTIVE');
    expect(lessons[0]!.text).toBe('Tutea siempre al cliente');
    expect(lessons[0]!.decidedById).toBe('u1');
    expect(lessons[0]!.activatedAt).toBeInstanceOf(Date);
  });
  it('descartar y desactivar cambian el estado; transiciones que no tienen sentido dan 409', async () => {
    const { service, lessons, as } = setup({ lessons: [lesson({ id: 'p1', text: 'a' }), lesson({ id: 'a1', text: 'b', status: 'ACTIVE', activatedAt: new Date() })] });
    expect((await as('acc-1', () => service.decide('p1', 'discard'))).status).toBe('DISCARDED');
    expect((await as('acc-1', () => service.decide('a1', 'disable'))).status).toBe('DISABLED');
    for (const l of lessons) {
      expect(l.decidedById).toBe('u1'); // quién y cuándo, también al descartar y desactivar (AC5)
      expect(l.decidedAt).toBeInstanceOf(Date);
    }
    await expect(as('acc-1', () => service.decide('p1', 'disable'))).rejects.toBeInstanceOf(ConflictException);
    await expect(as('acc-1', () => service.decide('p1', 'approve'))).rejects.toBeInstanceOf(ConflictException);
  });
  it('una lección de otra cuenta es un 404 (AC9)', async () => {
    const { service, as } = setup({ lessons: [lesson({ id: 'p1', text: 'a', accountId: 'acc-2' })] });
    await expect(as('acc-1', () => service.decide('p1', 'approve'))).rejects.toBeInstanceOf(NotFoundException);
  });
  it('no deja pasar del tope de lecciones activas (AC4)', async () => {
    const activas = Array.from({ length: MAX_ACTIVE }, (_, i) => lesson({ text: `regla ${i}`, status: 'ACTIVE', activatedAt: new Date() }));
    const { service, as } = setup({ lessons: [...activas, lesson({ id: 'p1', text: 'una más' })] });
    await expect(as('acc-1', () => service.decide('p1', 'approve'))).rejects.toBeInstanceOf(ConflictException);
  });
  it('el tope se cuenta solo con las activas de la propia cuenta (AC9)', async () => {
    const ajenas = Array.from({ length: MAX_ACTIVE }, (_, i) => lesson({ text: `regla ${i}`, accountId: 'acc-2', status: 'ACTIVE', activatedAt: new Date() }));
    const { service, as } = setup({ lessons: [...ajenas, lesson({ id: 'p1', text: 'regla 3' })] });
    // otra cuenta con 20 activas, y hasta con la misma frase, no bloquea a esta
    expect((await as('acc-1', () => service.decide('p1', 'approve'))).status).toBe('ACTIVE');
  });
  it('no deja pasar del tope de caracteres al aprobar (AC4)', async () => {
    const activas = Array.from({ length: 19 }, (_, i) => lesson({ text: `${'a'.repeat(98)}${String(i).padStart(2, '0')}`, status: 'ACTIVE', activatedAt: new Date() }));
    const { service, as } = setup({ lessons: [...activas, lesson({ id: 'p1', text: 'b'.repeat(300) })] });
    await expect(as('acc-1', () => service.decide('p1', 'approve'))).rejects.toBeInstanceOf(ConflictException);
  });
  it('editar el texto a uno que ya existe da 409, y uno vacío o larguísimo se rechaza', async () => {
    const { service, as } = setup({ lessons: [lesson({ id: 'p1', text: 'a' }), lesson({ text: 'ya existe', status: 'ACTIVE', activatedAt: new Date() })] });
    await expect(as('acc-1', () => service.decide('p1', 'approve', 'Ya existe.'))).rejects.toBeInstanceOf(ConflictException);
    await expect(as('acc-1', () => service.decide('p1', 'approve', '   '))).rejects.toThrow();
    await expect(as('acc-1', () => service.decide('p1', 'approve', 'x'.repeat(301)))).rejects.toThrow();
  });
});

describe('AiLessonsService.improvement', () => {
  it('usa la primera activación de ESA cuenta y compara solo sus casos (AC8, AC9)', async () => {
    const hit = (id: string, at: Date) => sug({ id, status: 'SENT_AS_IS', similarity: 1, resolvedAt: at });
    const miss = (id: string, at: Date) => sug({ id, status: 'UNUSED', similarity: 0, resolvedAt: at });
    const antes = (i: number) => new Date(Date.UTC(2026, 10, 20, 0, i));
    const despues = (i: number) => new Date(Date.UTC(2026, 11, 5, 0, i));
    const suggestions = [...Array.from({ length: 20 }, (_, i) => (i < 10 ? hit : miss)(`b${i}`, antes(i))), ...Array.from({ length: 20 }, (_, i) => hit(`a${i}`, despues(i))), sug({ id: 'ajena', accountId: 'acc-2', status: 'UNUSED', similarity: 0, resolvedAt: despues(1) }), sug({ id: 'pend', status: 'PENDING', similarity: null, resolvedAt: null })];
    const { service } = setup({
      suggestions,
      lessons: [
        lesson({ text: 'segunda', status: 'ACTIVE', activatedAt: new Date(Date.UTC(2026, 11, 8)) }),
        lesson({ text: 'primera', status: 'ACTIVE', activatedAt: new Date(Date.UTC(2026, 11, 1)) }),
        lesson({ text: 'de otra cuenta', accountId: 'acc-2', status: 'ACTIVE', activatedAt: new Date(Date.UTC(2026, 10, 1)) }),
      ],
    });
    const r = await service.improvement('acc-1');
    expect(r.activatedAt).toEqual(new Date(Date.UTC(2026, 11, 1)));
    expect(r.before).toEqual({ resolved: 20, hits: 10, accuracy: 0.5 });
    expect(r.after).toEqual({ resolved: 20, hits: 20, accuracy: 1 });
  });
  it('cada lado mide las 50 más recientes, el borde cuenta como «después» y no entra nada de otra cuenta', async () => {
    const at = new Date(Date.UTC(2026, 11, 1));
    const fila = (id: string, ok: boolean, resolvedAt: Date, accountId = 'acc-1') => sug({ id, accountId, status: ok ? 'SENT_AS_IS' : 'UNUSED', similarity: ok ? 1 : 0, resolvedAt });
    const t = (dias: number, i: number) => new Date(at.getTime() + dias * 86_400_000 + i * 60_000);
    // 60 de después: las 10 más nuevas aciertan, el resto falla; 60 de antes igual; una de otra cuenta antes; una justo en el borde (falla)
    const despues = Array.from({ length: 60 }, (_, i) => fila(`d${i}`, i >= 50, t(1, i)));
    const antes = Array.from({ length: 60 }, (_, i) => fila(`a${i}`, i >= 50, t(-10, i)));
    const { service } = setup({ suggestions: [...despues, ...antes, fila('ajena', false, t(-5, 0), 'acc-2'), fila('borde', false, at)], lessons: [lesson({ text: 'primera', status: 'ACTIVE', activatedAt: at })] });
    const r = await service.improvement('acc-1');
    expect(r.after).toEqual({ resolved: 50, hits: 10, accuracy: 0.2 }); // las 50 más nuevas: 10 aciertos; el borde y las viejas quedan fuera
    expect(r.before).toEqual({ resolved: 50, hits: 10, accuracy: 0.2 });
  });
  it('sin lecciones activadas no compara', async () => {
    const { service } = setup();
    expect(await service.improvement('acc-1')).toMatchObject({ before: null, after: null, activatedAt: null });
  });
});

describe('AiLessonsService.activeForPrompt, list y addFromCorrection', () => {
  it('solo las activas de esa cuenta entran al contexto, las más recientes primero (AC2, AC3, AC9)', async () => {
    const { service } = setup({
      lessons: [
        // «nueva» se creó primero pero se activó después: manda la fecha de activación, no la de creación
        lesson({ text: 'activa nueva', status: 'ACTIVE', activatedAt: new Date(2026, 11, 1) }),
        lesson({ text: 'activa vieja', status: 'ACTIVE', activatedAt: new Date(2026, 10, 1) }),
        lesson({ text: 'por aprobar' }),
        lesson({ text: 'apagada', status: 'DISABLED', activatedAt: new Date() }),
        lesson({ text: 'ajena', status: 'ACTIVE', accountId: 'acc-2', activatedAt: new Date() }),
      ],
    });
    expect(await service.activeForPrompt('acc-1')).toEqual(['activa nueva', 'activa vieja']);
  });
  it('list separa por aprobar, activas y apagadas, e informa la capacidad', async () => {
    const { service, as } = setup({ lessons: [lesson({ text: 'p' }), lesson({ text: 'a', status: 'ACTIVE', activatedAt: new Date() }), lesson({ text: 'd', status: 'DISABLED' })] });
    const r = await as('acc-1', () => service.list());
    expect([r.pending.length, r.active.length, r.disabled.length]).toEqual([1, 1, 1]);
    expect(r.capacity).toMatchObject({ used: 1, max: MAX_ACTIVE });
  });
  it('una corrección marcada como lección queda por aprobar y no se duplica (AC7)', async () => {
    const { service, lessons } = setup();
    await service.addFromCorrection('acc-1', 'u1', 'No prometas descuentos', 's9');
    await service.addFromCorrection('acc-1', 'u1', 'no prometas descuentos.', 's10');
    expect(lessons).toHaveLength(1);
    expect(lessons[0]).toMatchObject({ status: 'PENDING', origin: 'CORRECTION', sourceSuggestionIds: ['s9'] });
  });
});
