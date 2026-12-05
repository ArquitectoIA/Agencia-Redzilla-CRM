import { BadRequestException, ConflictException, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { TenantContext, type TenantScope } from '../../common/context/tenant-context.js';
import { BroadcastLifecycleService } from './lifecycle.service.js';

/**
 * Ciclo de vida de la difusión (T09: M19–M21, M24, M25, M27; R1, R6, R7, R8, R11) sin base de datos: aquí se fija el
 * orden de las comprobaciones y que nada se escribe cuando se rechaza. La base real está en
 * `test/broadcasts-lifecycle.e2e-spec.ts`.
 */
const owner: TenantScope = { userId: 'u-owner', accountId: 'acc-1', role: 'OWNER', isPlatformAdmin: false };
const advisor: TenantScope = { userId: 'u-adv', accountId: 'acc-1', role: 'ADVISOR', isPlatformAdmin: false };
const inFuture = () => new Date(Date.now() + 3_600_000).toISOString();

function row(over: Record<string, unknown> = {}) {
  return {
    id: 'b1',
    accountId: 'acc-1',
    status: 'DRAFT',
    createdById: 'u-owner',
    variables: { 'body.1': { kind: 'FIELD', field: 'firstName', fallback: 'cliente' } },
    audience: { filters: { tagIds: ['t1'], lastMessage: { before: '2026-01-01T00:00:00.000Z' } } },
    ...over,
  };
}

function setup(opts: { row?: Record<string, unknown>; ready?: { ready: boolean; missing: string[] }; sendable?: string[]; failOnBatch?: number } = {}) {
  const calls: string[] = [];
  const tx = {
    broadcast: { updateMany: vi.fn(async (a: unknown) => (calls.push('tx.broadcast.updateMany'), { count: 1, a })) },
    broadcastRecipient: {
      createMany: vi.fn(async (_a: unknown) => {
        calls.push('tx.recipients.createMany');
        if (opts.failOnBatch && tx.broadcastRecipient.createMany.mock.calls.length === opts.failOnBatch) throw new Error('fallo a mitad');
        return { count: 0 };
      }),
      updateMany: vi.fn(async (_a: unknown) => ({ count: 3 })),
    },
  };
  const prisma = {
    $transaction: vi.fn(async (fn: (t: typeof tx) => Promise<unknown>) => fn(tx)),
    broadcast: { updateMany: vi.fn(async (_a: unknown) => ({ count: 1 })) },
    broadcastRecipient: { createMany: vi.fn(), updateMany: vi.fn() },
  };
  const current = row(opts.row);
  const broadcasts = {
    view: vi.fn((r: unknown) => r),
    findVisible: vi.fn(async () => {
      if (current.createdById !== owner.userId && current.createdById !== advisor.userId) throw new NotFoundException();
      return current;
    }),
  };
  const drafts = { readiness: vi.fn(async () => opts.ready ?? { ready: true, missing: [] }) };
  const sendable = opts.sendable ?? Array.from({ length: 2500 }, (_, i) => `p${i}`);
  const audience = {
    classify: vi.fn(async () => ({ sendable, excluded: { NO_IDENTIFIER: 5, OPTED_OUT: 3, BLOCKED: 2 } })),
    preview: vi.fn(async () => ({ recipients: sendable.length, excluded: { NO_IDENTIFIER: 5, OPTED_OUT: 3, BLOCKED: 2 } })),
  };
  const variables = {
    async *resolveAll(_acc: string, _v: unknown, ids: string[]) {
      yield new Map(ids.map((id) => [id, { 'body.1': `v-${id}` }]));
    },
  };
  const audit = { log: vi.fn(async () => undefined) };
  const engine = { enqueue: vi.fn(async () => undefined) };
  const service = new BroadcastLifecycleService(prisma as never, broadcasts as never, drafts as never, audience as never, variables as never, audit as never, engine as never);
  const as = <T>(scope: TenantScope, fn: () => Promise<T>) => TenantContext.run(scope, fn);
  return { service, prisma, tx, calls, audience, audit, drafts, as, broadcasts, engine };
}

describe('casilla de responsabilidad (R7, M20)', () => {
  it('start sin consent se rechaza y no escribe nada', async () => {
    const { service, prisma, tx, as, audit } = setup();
    for (const input of [{}, { consent: false }]) {
      await expect(as(owner, () => service.start('b1', input))).rejects.toMatchObject({ response: { code: 'CONSENT_REQUIRED' } });
    }
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(tx.broadcast.updateMany).not.toHaveBeenCalled();
    expect(audit.log).not.toHaveBeenCalled();
  });

  it('schedule sin consent se rechaza y no escribe nada', async () => {
    const { service, prisma, as, audit } = setup();
    await expect(as(owner, () => service.schedule('b1', { at: inFuture() }))).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.broadcast.updateMany).not.toHaveBeenCalled();
    expect(audit.log).not.toHaveBeenCalled();
  });

  it('con consent guarda quién y cuándo al empezar', async () => {
    const { service, tx, as } = setup();
    await as(owner, () => service.start('b1', { consent: true }));
    const data = (tx.broadcast.updateMany.mock.calls[0] as unknown as [{ data: { consentById: string; consentAt: Date } }])[0].data;
    expect(data.consentById).toBe('u-owner');
    expect(data.consentAt).toBeInstanceOf(Date);
  });
});

describe('start', () => {
  it('rechaza con `missing` no vacío (R8)', async () => {
    const { service, prisma, as } = setup({ ready: { ready: false, missing: ['VARIABLES', 'AUDIENCE'] } });
    const err = await as(owner, () => service.start('b1', { consent: true })).catch((e) => e);
    expect(err).toBeInstanceOf(UnprocessableEntityException);
    expect(err.response).toMatchObject({ code: 'NOT_READY', missing: ['VARIABLES', 'AUDIENCE'] });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('rechaza una audiencia vacía (M21)', async () => {
    const { service, prisma, as } = setup({ sendable: [] });
    await expect(as(owner, () => service.start('b1', { consent: true }))).rejects.toMatchObject({ response: { code: 'AUDIENCE_EMPTY' } });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('solo arranca desde borrador o programada', async () => {
    for (const status of ['SENDING', 'FINISHED', 'CANCELED']) {
      const { service, as } = setup({ row: { status } });
      await expect(as(owner, () => service.start('b1', { consent: true }))).rejects.toBeInstanceOf(ConflictException);
    }
  });

  it('crea las filas por lotes en una sola transacción, con los valores de cada persona y la cuenta', async () => {
    const { service, tx, prisma, as } = setup();
    const res = await as(owner, () => service.start('b1', { consent: true }));
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(tx.broadcastRecipient.createMany.mock.calls.length).toBe(3);
    const rows = tx.broadcastRecipient.createMany.mock.calls.flatMap((c) => (c as unknown as [{ data: { accountId: string; broadcastId: string; personId: string; values: Record<string, string> }[] }])[0].data);
    expect(rows).toHaveLength(2500);
    expect(rows.every((r) => r.accountId === 'acc-1' && r.broadcastId === 'b1')).toBe(true);
    expect(rows[7]).toMatchObject({ personId: 'p7', values: { 'body.1': 'v-p7' } });
    expect(res).toMatchObject({ recipients: 2500, excluded: { NO_IDENTIFIER: 5, OPTED_OUT: 3, BLOCKED: 2 } });
  });

  it('la transición de estado es condicional al estado esperado y va primero (R10, R11)', async () => {
    const { service, tx, calls, as } = setup();
    await as(owner, () => service.start('b1', { consent: true }));
    expect(calls[0]).toBe('tx.broadcast.updateMany');
    expect(tx.broadcast.updateMany.mock.calls[0][0]).toMatchObject({ where: { id: 'b1', accountId: 'acc-1', status: 'DRAFT' }, data: { status: 'SENDING', recipientsCount: 2500, pendingCount: 2500 } });
  });

  it('si otra acción cambió el estado, no crea filas y responde conflicto', async () => {
    const { service, tx, as } = setup();
    tx.broadcast.updateMany.mockResolvedValueOnce({ count: 0 } as never);
    await expect(as(owner, () => service.start('b1', { consent: true }))).rejects.toBeInstanceOf(ConflictException);
    expect(tx.broadcastRecipient.createMany).not.toHaveBeenCalled();
  });

  it('al empezar pone UN trabajo en la cola del motor, con la cuenta de quien empieza (T10)', async () => {
    const { service, engine, as } = setup();
    await as(owner, () => service.start('b1', { consent: true }));
    expect(engine.enqueue).toHaveBeenCalledTimes(1);
    expect(engine.enqueue).toHaveBeenCalledWith('b1', 'acc-1');
  });

  it('si se rechaza o la transacción falla, no se encola nada', async () => {
    const a = setup({ failOnBatch: 2 });
    await expect(a.as(owner, () => a.service.start('b1', { consent: true }))).rejects.toThrow();
    const b = setup();
    await expect(b.as(owner, () => b.service.start('b1', {}))).rejects.toBeDefined();
    expect(a.engine.enqueue).not.toHaveBeenCalled();
    expect(b.engine.enqueue).not.toHaveBeenCalled();
  });

  it('si la cola no responde, start igual termina bien: las filas ya están y el reloj la retoma (R16)', async () => {
    const { service, engine, as } = setup();
    engine.enqueue.mockRejectedValueOnce(new Error('redis caído'));
    await expect(as(owner, () => service.start('b1', { consent: true }))).resolves.toMatchObject({ status: 'SENDING' });
  });

  it('si un lote falla, el error sale (la transacción deshace todo) y no se audita como empezada (R11)', async () => {
    const { service, audit, as } = setup({ failOnBatch: 2 });
    await expect(as(owner, () => service.start('b1', { consent: true }))).rejects.toThrow('fallo a mitad');
    expect(audit.log).not.toHaveBeenCalled();
  });

  it('audita con identificadores y cantidades, sin nombre ni teléfonos (R6)', async () => {
    const { service, audit, as } = setup();
    await as(owner, () => service.start('b1', { consent: true }));
    const [action, entity, id, diff] = audit.log.mock.calls[0] as unknown as [string, string, string, Record<string, unknown>];
    expect([action, entity, id]).toEqual(['broadcast.started', 'Broadcast', 'b1']);
    expect(diff).toMatchObject({ recipients: 2500, excluded: { NO_IDENTIFIER: 5, OPTED_OUT: 3, BLOCKED: 2 } });
    expect(JSON.stringify(diff)).not.toMatch(/v-p|name|phone/i);
  });

  it('la audiencia guardada se convierte a fechas antes de resolverla', async () => {
    const { service, audience, as } = setup();
    await as(owner, () => service.start('b1', { consent: true }));
    const spec = (audience.classify.mock.calls[0] as unknown as [{ filters: { lastMessage: { before: Date } } }])[0];
    expect(spec.filters.lastMessage.before).toBeInstanceOf(Date);
  });
});

describe('schedule', () => {
  it('rechaza un instante pasado o ahora mismo (M24)', async () => {
    const { service, prisma, as } = setup();
    for (const at of [new Date(Date.now() - 60_000).toISOString(), new Date().toISOString()]) {
      await expect(as(owner, () => service.schedule('b1', { at, consent: true }))).rejects.toMatchObject({ response: { code: 'SCHEDULE_IN_PAST' } });
    }
    expect(prisma.broadcast.updateMany).not.toHaveBeenCalled();
  });

  it('rechaza con `missing` no vacío y con audiencia vacía', async () => {
    const a = setup({ ready: { ready: false, missing: ['MEDIA'] } });
    await expect(a.as(owner, () => a.service.schedule('b1', { at: inFuture(), consent: true }))).rejects.toMatchObject({ response: { code: 'NOT_READY', missing: ['MEDIA'] } });
    const b = setup({ sendable: [] });
    await expect(b.as(owner, () => b.service.schedule('b1', { at: inFuture(), consent: true }))).rejects.toMatchObject({ response: { code: 'AUDIENCE_EMPTY' } });
    expect(a.prisma.broadcast.updateMany).not.toHaveBeenCalled();
    expect(b.prisma.broadcast.updateMany).not.toHaveBeenCalled();
  });

  it('programa con la casilla y el estado esperado, sin crear filas todavía', async () => {
    const { service, prisma, audit, as } = setup();
    const at = inFuture();
    await as(owner, () => service.schedule('b1', { at, consent: true }));
    expect(prisma.broadcast.updateMany.mock.calls[0][0]).toMatchObject({
      where: { id: 'b1', accountId: 'acc-1', status: 'DRAFT' },
      data: { status: 'SCHEDULED', scheduledAt: new Date(at), consentById: 'u-owner' },
    });
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect((audit.log.mock.calls[0] as unknown as string[])[0]).toBe('broadcast.scheduled');
  });
});

describe('cancel', () => {
  it('deja CANCELED la difusión y los pendientes, en una transacción, y baja `pending` en lo cancelado', async () => {
    const { service, tx, as, audit } = setup({ row: { status: 'SENDING' } });
    await as(owner, () => service.cancel('b1'));
    expect(tx.broadcast.updateMany.mock.calls[0][0]).toMatchObject({ where: { id: 'b1', accountId: 'acc-1', status: 'SENDING' }, data: { status: 'CANCELED', cancelReason: 'MANUAL' } });
    expect(tx.broadcastRecipient.updateMany.mock.calls[0][0]).toMatchObject({ where: { broadcastId: 'b1', accountId: 'acc-1', status: 'PENDING' }, data: { status: 'CANCELED' } });
    expect(tx.broadcast.updateMany.mock.calls[1][0]).toMatchObject({ data: { pendingCount: { decrement: 3 } } });
    expect((audit.log.mock.calls[0] as unknown as [string, string, string, Record<string, unknown>]).slice(0, 1)).toEqual(['broadcast.canceled']);
  });

  it('no cancela una terminada ni una ya cancelada', async () => {
    for (const status of ['FINISHED', 'CANCELED']) {
      const { service, tx, as } = setup({ row: { status } });
      await expect(as(owner, () => service.cancel('b1'))).rejects.toBeInstanceOf(ConflictException);
      expect(tx.broadcast.updateMany).not.toHaveBeenCalled();
    }
  });

  it('un asesor no cancela la difusión de otro (responde «no existe»)', async () => {
    const { service, tx, as } = setup({ row: { createdById: 'u-otro' } });
    await expect(as(advisor, () => service.cancel('b1'))).rejects.toBeInstanceOf(NotFoundException);
    expect(tx.broadcast.updateMany).not.toHaveBeenCalled();
  });
});

describe('summary', () => {
  it('da destinatarios y excluidos con el alcance de quien pregunta', async () => {
    const { service, audience, as } = setup();
    expect(await as(advisor, () => service.summary('b1'))).toEqual({ recipients: 2500, excluded: { NO_IDENTIFIER: 5, OPTED_OUT: 3, BLOCKED: 2 } });
    expect((audience.preview.mock.calls[0] as unknown as [unknown, TenantScope])[1]).toMatchObject({ userId: 'u-adv', role: 'ADVISOR' });
  });

  it('una difusión que ya empezó no tiene resumen de audiencia', async () => {
    const { service, as } = setup({ row: { status: 'SENDING' } });
    await expect(as(owner, () => service.summary('b1'))).rejects.toBeInstanceOf(ConflictException);
  });
});
