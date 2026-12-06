import { BadRequestException, ConflictException, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { TenantContext, type TenantScope } from '../../common/context/tenant-context.js';
import { Prisma } from '../../generated/prisma/client.js';
import { BroadcastLifecycleService } from './lifecycle.service.js';

/**
 * Crear, vista previa, cancelar y arrancar una programada (T09b: R37–R42, R6, R7, R11, R39) sin base de datos: aquí se
 * fija el orden de las comprobaciones y que nada se escribe cuando se rechaza. La base real está en
 * `test/broadcasts-lifecycle.e2e-spec.ts` y `test/broadcasts-create.e2e-spec.ts`.
 */
const owner: TenantScope = { userId: 'u-owner', accountId: 'acc-1', role: 'OWNER', isPlatformAdmin: false };
const advisor: TenantScope = { userId: 'u-adv', accountId: 'acc-1', role: 'ADVISOR', isPlatformAdmin: false };
const inFuture = () => new Date(Date.now() + 3_600_000).toISOString();
const EXCLUDED = { NO_IDENTIFIER: 5, OPTED_OUT: 3, BLOCKED: 2 };

const definition = {
  name: 'Promo Secreta Ana',
  channelId: 'c1',
  template: { name: 'saludo', language: 'es' },
  variables: { 'body.1': { kind: 'FIELD' as const, field: 'firstName' as const, fallback: 'cliente' } },
  audience: { filters: { tagIds: ['t1'], lastMessage: { before: '2026-01-01T00:00:00.000Z' } } },
};
const input = (over: Record<string, unknown> = {}) => ({ ...definition, requestKey: 'k-1', consent: true, ...over }) as never;

function stored(over: Record<string, unknown> = {}) {
  return { id: 'b1', accountId: 'acc-1', status: 'SCHEDULED', createdById: 'u-owner', name: 'Promo Secreta Ana', channelId: 'c1', templateName: 'saludo', templateLanguage: 'es', media: null, variables: definition.variables, audience: definition.audience, ...over };
}

/** La difusión que dejó guardada una llamada con `definition` (y `at`, si lo hubo): lo que el reuso de llave compara. */
function savedFrom(over: Record<string, unknown> = {}) {
  return {
    id: 'b9', createdById: 'u-owner', status: 'SENDING', name: definition.name, channelId: definition.channelId, templateName: definition.template.name, templateLanguage: definition.template.language,
    variables: definition.variables, audience: definition.audience, media: null, scheduledAt: null, ...over,
  };
}

function setup(opts: { sendable?: string[]; missing?: string[]; failOnBatch?: number; existing?: Record<string, unknown> | null; member?: { role: string; canSendBroadcasts: boolean } | null; row?: Record<string, unknown>; notReady?: Record<string, unknown>; cap?: number } = {}) {
  const calls: string[] = [];
  const tx = {
    broadcast: {
      create: vi.fn(async (a: { data: Record<string, unknown> }) => (calls.push('tx.create'), { id: 'b1', ...a.data })),
      updateMany: vi.fn(async (_a: unknown) => (calls.push('tx.updateMany'), { count: 1 })),
    },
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
    broadcast: {
      create: vi.fn(async (a: { data: Record<string, unknown> }) => ({ id: 'b1', ...a.data })),
      updateMany: vi.fn(async (_a: unknown) => ({ count: 1 })),
      findFirst: vi.fn(async (_a: unknown) => (opts.row ? stored(opts.row) : (opts.existing ?? null))),
    },
  };
  const current = stored(opts.row);
  const broadcasts = {
    view: vi.fn((r: unknown) => r),
    findVisible: vi.fn(async () => {
      if (current.createdById !== owner.userId && current.createdById !== advisor.userId) throw new NotFoundException();
      return current;
    }),
  };
  const definitions = {
    revalidate: vi.fn(async () => (opts.notReady ?? { ok: true }) as unknown),
    inspect: vi.fn(async () => ({ missing: opts.missing ?? [] })),
    preview: vi.fn(async () => ({ missing: opts.missing ?? [], recipients: 2500, excluded: EXCLUDED })),
  };
  const sendable = opts.sendable ?? Array.from({ length: 2500 }, (_, i) => `p${i}`);
  const audience = { classify: vi.fn(async (_s: unknown, _v: TenantScope) => ({ sendable, excluded: EXCLUDED })) };
  const variables = {
    async *resolveAll(_acc: string, _v: unknown, ids: string[]) {
      yield new Map(ids.map((id) => [id, { 'body.1': `v-${id}` }]));
    },
  };
  const audit = { log: vi.fn(async () => undefined) };
  const engine = { enqueue: vi.fn(async () => undefined) };
  const notice = { notify: vi.fn() };
  const limits = { recipientCap: vi.fn(async (_accountId: string, _channelId: string) => opts.cap ?? 10_000) };
  const users = { memberOf: vi.fn(async () => (opts.member === undefined ? { role: 'ADVISOR', canSendBroadcasts: true } : opts.member)) };
  const service = new BroadcastLifecycleService(prisma as never, broadcasts as never, definitions as never, audience as never, variables as never, audit as never, engine as never, users as never, limits as never, notice as never);
  const as = <T>(scope: TenantScope, fn: () => Promise<T>) => TenantContext.run(scope, fn);
  return { service, prisma, tx, calls, audience, audit, definitions, as, broadcasts, engine, users, notice, limits };
}

describe('create: casilla de responsabilidad (R7, M20)', () => {
  it('sin casilla se rechaza y no escribe, ni audita, ni encola', async () => {
    const { service, prisma, tx, as, audit, engine, definitions } = setup();
    for (const consent of [undefined, false]) {
      await expect(as(owner, () => service.create(input({ consent })))).rejects.toMatchObject({ response: { code: 'CONSENT_REQUIRED' } });
      await expect(as(owner, () => service.create(input({ consent, at: inFuture() })))).rejects.toBeInstanceOf(BadRequestException);
    }
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(prisma.broadcast.create).not.toHaveBeenCalled();
    expect(tx.broadcast.create).not.toHaveBeenCalled();
    expect(audit.log).not.toHaveBeenCalled();
    expect(engine.enqueue).not.toHaveBeenCalled();
    expect(definitions.inspect).not.toHaveBeenCalled();
  });

  it('con casilla guarda quién y cuándo', async () => {
    const { service, tx, as } = setup();
    await as(owner, () => service.create(input()));
    const data = tx.broadcast.create.mock.calls[0][0].data;
    expect(data.consentById).toBe('u-owner');
    expect(data.consentAt).toBeInstanceOf(Date);
  });
});

describe('create sin `at`: nace SENDING con sus filas', () => {
  it('rechaza con `missing` no vacío (R8) sin escribir nada', async () => {
    const { service, prisma, as } = setup({ missing: ['VARIABLES', 'AUDIENCE'] });
    const err = await as(owner, () => service.create(input())).catch((e) => e);
    expect(err).toBeInstanceOf(UnprocessableEntityException);
    expect(err.response).toMatchObject({ code: 'NOT_READY', missing: ['VARIABLES', 'AUDIENCE'] });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('rechaza una audiencia vacía (M21) sin escribir nada', async () => {
    const { service, prisma, as } = setup({ sendable: [] });
    await expect(as(owner, () => service.create(input()))).rejects.toMatchObject({ response: { code: 'AUDIENCE_EMPTY' } });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('crea la difusión y las filas por lotes en UNA transacción, con los valores y la cuenta', async () => {
    const { service, tx, prisma, as, calls } = setup();
    const res = await as(owner, () => service.create(input()));
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(calls[0]).toBe('tx.create');
    expect(tx.broadcastRecipient.createMany.mock.calls.length).toBe(3);
    const rows = tx.broadcastRecipient.createMany.mock.calls.flatMap((c) => (c as unknown as [{ data: { accountId: string; broadcastId: string; personId: string; values: Record<string, string> }[] }])[0].data);
    expect(rows).toHaveLength(2500);
    expect(rows.every((r) => r.accountId === 'acc-1' && r.broadcastId === 'b1')).toBe(true);
    expect(rows[7]).toMatchObject({ personId: 'p7', values: { 'body.1': 'v-p7' } });
    expect(res).toMatchObject({ status: 'SENDING', recipientsCount: 2500 });
  });

  it('nace con estado, llave, quién la creó, contadores y excluidos por motivo (R42)', async () => {
    const { service, tx, as } = setup();
    await as(owner, () => service.create(input()));
    expect(tx.broadcast.create.mock.calls[0][0].data).toMatchObject({
      accountId: 'acc-1',
      createdById: 'u-owner',
      status: 'SENDING',
      requestKey: 'k-1',
      recipientsCount: 2500,
      pendingCount: 2500,
      excluded: EXCLUDED,
      channelId: 'c1',
      templateName: 'saludo',
      templateLanguage: 'es',
    });
    expect(tx.broadcast.create.mock.calls[0][0].data.startedAt).toBeInstanceOf(Date);
  });

  it('la audiencia se resuelve con el alcance de quien crea (R39) y las fechas guardadas pasan a Date', async () => {
    const { service, audience, as } = setup();
    await as(advisor, () => service.create(input()));
    const [spec, viewer] = audience.classify.mock.calls[0] as unknown as [{ filters: { lastMessage: { before: Date } } }, TenantScope];
    expect(spec.filters.lastMessage.before).toBeInstanceOf(Date);
    expect(viewer).toMatchObject({ userId: 'u-adv', role: 'ADVISOR', accountId: 'acc-1' });
  });

  it('pone UN trabajo en la cola, con la cuenta, solo tras confirmar la transacción', async () => {
    const { service, engine, as } = setup();
    await as(owner, () => service.create(input()));
    expect(engine.enqueue).toHaveBeenCalledTimes(1);
    expect(engine.enqueue).toHaveBeenCalledWith('b1', 'acc-1');
  });

  it('si la transacción falla a mitad: error, sin auditoría y sin cola (R11)', async () => {
    const { service, audit, engine, as } = setup({ failOnBatch: 2 });
    await expect(as(owner, () => service.create(input()))).rejects.toThrow('fallo a mitad');
    expect(audit.log).not.toHaveBeenCalled();
    expect(engine.enqueue).not.toHaveBeenCalled();
  });

  it('si la cola no responde, igual termina bien: las filas ya están y el reloj la retoma (R16)', async () => {
    const { service, engine, as } = setup();
    engine.enqueue.mockRejectedValueOnce(new Error('redis caído'));
    await expect(as(owner, () => service.create(input()))).resolves.toMatchObject({ status: 'SENDING' });
  });

  it('audita con identificadores y cantidades, sin nombre ni valores (R6)', async () => {
    const { service, audit, as } = setup();
    await as(owner, () => service.create(input()));
    const [action, entity, id, diff] = audit.log.mock.calls[0] as unknown as [string, string, string, Record<string, unknown>];
    expect([action, entity, id]).toEqual(['broadcast.created', 'Broadcast', 'b1']);
    expect(diff).toMatchObject({ recipients: 2500, excluded: EXCLUDED, channelId: 'c1', templateName: 'saludo' });
    expect(JSON.stringify(diff)).not.toMatch(/v-p|Promo|Secreta|Ana|phone/);
  });
});

describe('create: encola antes de auditar y una auditoría caída no deshace lo confirmado', () => {
  it('encola ANTES de auditar', async () => {
    const { service, audit, engine, as } = setup();
    const order: string[] = [];
    engine.enqueue.mockImplementation(async () => { order.push('enqueue'); });
    audit.log.mockImplementation(async () => { order.push('audit'); });
    await as(owner, () => service.create(input()));
    expect(order).toEqual(['enqueue', 'audit']);
  });

  it('si la auditoría falla, la difusión ya creada se encola igual, la respuesta es la difusión y el registro lleva solo el tipo del error', async () => {
    const { service, audit, engine, as } = setup();
    audit.log.mockRejectedValueOnce(new TypeError('texto con +573001112233') as never);
    const log = vi.spyOn((service as unknown as { logger: { error: (m: string) => void } }).logger, 'error').mockImplementation(() => undefined);
    const res = await as(owner, () => service.create(input()));
    expect(res).toMatchObject({ id: 'b1', status: 'SENDING' });
    expect(engine.enqueue).toHaveBeenCalledWith('b1', 'acc-1');
    const texto = log.mock.calls.map((c) => String(c[0])).join('\n');
    expect(texto).toContain('TypeError');
    expect(texto).not.toContain('573001112233');
  });

  it('lo mismo al programar: la auditoría caída no tumba la creación', async () => {
    const { service, audit, as } = setup();
    audit.log.mockRejectedValueOnce(new Error('x') as never);
    vi.spyOn((service as unknown as { logger: { error: (m: string) => void } }).logger, 'error').mockImplementation(() => undefined);
    expect(await as(owner, () => service.create(input({ at: AT })))).toMatchObject({ status: 'SCHEDULED' });
  });
});

describe('create con `at`: nace SCHEDULED sin filas (M24)', () => {
  it('rechaza una hora a más de un año desde ahora (422 SCHEDULE_TOO_FAR) sin escribir; un año menos un rato sí', async () => {
    const { service, prisma, as } = setup();
    const year = new Date();
    year.setFullYear(year.getFullYear() + 1);
    const far = new Date(year.getTime() + 3_600_000).toISOString();
    await expect(as(owner, () => service.create(input({ at: far })))).rejects.toMatchObject({ response: { code: 'SCHEDULE_TOO_FAR' } });
    await expect(as(owner, () => service.create(input({ at: '2099-01-01T00:00:00Z' })))).rejects.toBeInstanceOf(UnprocessableEntityException);
    expect(prisma.broadcast.create).not.toHaveBeenCalled();
    const ok = new Date(year.getTime() - 3_600_000).toISOString();
    await as(owner, () => service.create(input({ at: ok })));
    expect(prisma.broadcast.create).toHaveBeenCalledTimes(1);
  });

  it('rechaza un instante pasado o ahora mismo sin escribir', async () => {
    const { service, prisma, as } = setup();
    for (const at of [new Date(Date.now() - 60_000).toISOString(), new Date().toISOString()]) {
      await expect(as(owner, () => service.create(input({ at })))).rejects.toMatchObject({ response: { code: 'SCHEDULE_IN_PAST' } });
    }
    expect(prisma.broadcast.create).not.toHaveBeenCalled();
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('rechaza con `missing` no vacío y con audiencia vacía', async () => {
    const a = setup({ missing: ['MEDIA'] });
    await expect(a.as(owner, () => a.service.create(input({ at: inFuture() })))).rejects.toMatchObject({ response: { code: 'NOT_READY', missing: ['MEDIA'] } });
    const b = setup({ sendable: [] });
    await expect(b.as(owner, () => b.service.create(input({ at: inFuture() })))).rejects.toMatchObject({ response: { code: 'AUDIENCE_EMPTY' } });
    expect(a.prisma.broadcast.create).not.toHaveBeenCalled();
    expect(b.prisma.broadcast.create).not.toHaveBeenCalled();
  });

  it('guarda estado, hora, casilla, llave y excluidos; no crea filas ni encola', async () => {
    const { service, prisma, tx, audit, engine, as } = setup();
    const at = inFuture();
    await as(owner, () => service.create(input({ at })));
    expect(prisma.broadcast.create.mock.calls[0][0].data).toMatchObject({ status: 'SCHEDULED', scheduledAt: new Date(at), consentById: 'u-owner', requestKey: 'k-1', excluded: EXCLUDED, createdById: 'u-owner' });
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(tx.broadcastRecipient.createMany).not.toHaveBeenCalled();
    expect(engine.enqueue).not.toHaveBeenCalled();
    expect((audit.log.mock.calls[0] as unknown as string[])[0]).toBe('broadcast.created');
  });
});

const AT = inFuture();

describe('requestKey (R40)', () => {
  const p2002 = () => new Prisma.PrismaClientKnownRequestError('Unique constraint', { code: 'P2002', clientVersion: 'x' });

  it('si la llave ya existe en la cuenta devuelve esa difusión y no crea, audita ni encola nada', async () => {
    const existing = savedFrom({ status: 'FINISHED' });
    const { service, prisma, audit, engine, as, audience } = setup({ existing });
    const res = await as(owner, () => service.create(input()));
    expect(res).toBe(existing);
    expect(prisma.broadcast.findFirst.mock.calls[0][0]).toMatchObject({ where: { accountId: 'acc-1', requestKey: 'k-1' } });
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(prisma.broadcast.create).not.toHaveBeenCalled();
    expect(audit.log).not.toHaveBeenCalled();
    expect(engine.enqueue).not.toHaveBeenCalled();
    expect(audience.classify).not.toHaveBeenCalled();
  });

  it('una llave que usó otra persona de la cuenta responde conflicto y no entrega esa difusión', async () => {
    const { service, as } = setup({ existing: savedFrom() });
    await expect(as(advisor, () => service.create(input()))).rejects.toBeInstanceOf(ConflictException);
  });

  it('si dos llegan a la vez y la base rechaza la segunda por la llave, devuelve la ganadora sin crear ni auditar nada (solo vuelve a encolar la suya, que es seguro)', async () => {
    const winner = savedFrom();
    const { service, prisma, tx, audit, engine, as } = setup();
    prisma.broadcast.findFirst.mockResolvedValueOnce(null).mockResolvedValueOnce(winner as never);
    tx.broadcast.create.mockRejectedValueOnce(p2002());
    expect(await as(owner, () => service.create(input()))).toBe(winner);
    expect(audit.log).not.toHaveBeenCalled();
    expect(engine.enqueue.mock.calls).toEqual([['b9', 'acc-1']]);
  });

  it('lo mismo al programar', async () => {
    const winner = savedFrom({ status: 'SCHEDULED', scheduledAt: new Date(AT) });
    const { service, prisma, audit, as } = setup();
    prisma.broadcast.findFirst.mockResolvedValueOnce(null).mockResolvedValueOnce(winner as never);
    prisma.broadcast.create.mockRejectedValueOnce(p2002());
    expect(await as(owner, () => service.create(input({ at: AT })))).toBe(winner);
    expect(audit.log).not.toHaveBeenCalled();
  });

  it('R40: la misma llave con un cuerpo distinto (definición, canal, nombre, plantilla, archivo, audiencia o `at`) responde 409 REQUEST_KEY_REUSED, no la primera en silencio', async () => {
    const changed: [string, Record<string, unknown>][] = [
      ['canal', { channelId: 'otro-canal' }],
      ['nombre', { name: 'Otro nombre' }],
      ['plantilla', { template: { name: 'otra', language: 'es' } }],
      ['idioma', { template: { name: 'saludo', language: 'en' } }],
      ['variables', { variables: { 'body.1': { kind: 'TEXT' as const, text: 'distinto' } } }],
      ['audiencia', { audience: { all: true as const } }],
      ['archivo', { mediaFileId: 'f1' }],
      ['hora', { at: AT }],
    ];
    for (const [what, over] of changed) {
      const { service, prisma, audit, engine, as } = setup({ existing: savedFrom() });
      await expect(as(owner, () => service.create(input(over)))).rejects.toMatchObject({ response: { code: 'REQUEST_KEY_REUSED' } });
      expect(prisma.broadcast.create, what).not.toHaveBeenCalled();
      expect(audit.log, what).not.toHaveBeenCalled();
      expect(engine.enqueue, what).not.toHaveBeenCalled();
    }
  });

  it('R40: lo mismo con otra hora cuando la guardada era programada, y se quita la hora cuando la guardada la tenía', async () => {
    const programada = savedFrom({ status: 'SCHEDULED', scheduledAt: new Date(AT) });
    const a = setup({ existing: programada });
    await expect(a.as(owner, () => a.service.create(input({ at: new Date(Date.now() + 2 * 3_600_000).toISOString() })))).rejects.toMatchObject({ response: { code: 'REQUEST_KEY_REUSED' } });
    const b = setup({ existing: programada });
    await expect(b.as(owner, () => b.service.create(input()))).rejects.toMatchObject({ response: { code: 'REQUEST_KEY_REUSED' } });
  });

  it('R40: el mismo cuerpo con las llaves en otro orden y con el archivo guardado ya subido sigue siendo la misma llamada', async () => {
    const existing = savedFrom({ audience: { filters: { lastMessage: { before: '2026-01-01T00:00:00.000Z' }, tagIds: ['t1'] } }, media: { fileId: 'f1', handle: 'H', kind: 'IMAGE' } });
    const { service, as } = setup({ existing });
    expect(await as(owner, () => service.create(input({ mediaFileId: 'f1' })))).toBe(existing);
  });

  it('R40: si dos llegan a la vez con la misma llave y cuerpo distinto, la que pierde la carrera también recibe 409', async () => {
    const { service, prisma, tx, as } = setup();
    prisma.broadcast.findFirst.mockResolvedValueOnce(null).mockResolvedValueOnce(savedFrom({ name: 'La de la otra' }) as never);
    tx.broadcast.create.mockRejectedValueOnce(p2002());
    await expect(as(owner, () => service.create(input()))).rejects.toMatchObject({ response: { code: 'REQUEST_KEY_REUSED' } });
  });

  it('en la repetición de una difusión que sigue SENDING vuelve a encolar (el trabajo tiene llave fija, es seguro); en otro estado no', async () => {
    const a = setup({ existing: savedFrom({ status: 'SENDING' }) });
    await a.as(owner, () => a.service.create(input()));
    expect(a.engine.enqueue).toHaveBeenCalledWith('b9', 'acc-1');
    for (const status of ['SCHEDULED', 'FINISHED', 'CANCELED']) {
      const b = setup({ existing: savedFrom({ status, ...(status === 'SCHEDULED' ? { scheduledAt: new Date(AT) } : {}) }) });
      await b.as(owner, () => b.service.create(input(status === 'SCHEDULED' ? { at: AT } : {})));
      expect(b.engine.enqueue, status).not.toHaveBeenCalled();
    }
  });

  it('el reintento tras perder la carrera (la ganadora SENDING) también encola', async () => {
    const { service, prisma, tx, engine, as } = setup();
    prisma.broadcast.findFirst.mockResolvedValueOnce(null).mockResolvedValueOnce(savedFrom() as never);
    tx.broadcast.create.mockRejectedValueOnce(p2002());
    await as(owner, () => service.create(input()));
    expect(engine.enqueue).toHaveBeenCalledWith('b9', 'acc-1');
  });

  it('un error de la base que no es de la llave sale tal cual', async () => {
    const { service, tx, as } = setup();
    tx.broadcast.create.mockRejectedValueOnce(new Error('otra cosa'));
    await expect(as(owner, () => service.create(input()))).rejects.toThrow('otra cosa');
  });
});

describe('preview (R37)', () => {
  it('delega en la definición y no escribe nada', async () => {
    const { service, prisma, tx, audit, as } = setup({ missing: ['AUDIENCE'] });
    expect(await as(advisor, () => service.preview(definition as never))).toEqual({ missing: ['AUDIENCE'], recipients: 2500, excluded: EXCLUDED });
    expect(prisma.broadcast.create).not.toHaveBeenCalled();
    expect(prisma.broadcast.updateMany).not.toHaveBeenCalled();
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(tx.broadcast.create).not.toHaveBeenCalled();
    expect(audit.log).not.toHaveBeenCalled();
  });
});

describe('cancel: solo SCHEDULED y SENDING', () => {
  it('deja CANCELED la difusión y los pendientes, en una transacción, y baja `pending` en lo cancelado', async () => {
    const { service, tx, as, audit } = setup({ row: { status: 'SENDING' } });
    await as(owner, () => service.cancel('b1'));
    expect(tx.broadcast.updateMany.mock.calls[0][0]).toMatchObject({ where: { id: 'b1', accountId: 'acc-1', status: 'SENDING' }, data: { status: 'CANCELED', cancelReason: 'MANUAL' } });
    expect(tx.broadcastRecipient.updateMany.mock.calls[0][0]).toMatchObject({ where: { broadcastId: 'b1', accountId: 'acc-1', status: 'PENDING' }, data: { status: 'CANCELED' } });
    expect(tx.broadcast.updateMany.mock.calls[1][0]).toMatchObject({ data: { pendingCount: { decrement: 3 } } });
    expect((audit.log.mock.calls[0] as unknown as string[])[0]).toBe('broadcast.canceled');
  });

  it('cancela una programada con el estado esperado en el `where`', async () => {
    const { service, tx, as } = setup({ row: { status: 'SCHEDULED' } });
    await as(owner, () => service.cancel('b1'));
    expect(tx.broadcast.updateMany.mock.calls[0][0]).toMatchObject({ where: { id: 'b1', accountId: 'acc-1', status: 'SCHEDULED' } });
  });

  it('no cancela una terminada, una cancelada ni un borrador heredado', async () => {
    for (const status of ['FINISHED', 'CANCELED', 'DRAFT']) {
      const { service, tx, as } = setup({ row: { status } });
      await expect(as(owner, () => service.cancel('b1'))).rejects.toBeInstanceOf(ConflictException);
      expect(tx.broadcast.updateMany).not.toHaveBeenCalled();
    }
  });

  it('si el estado sigue cambiando (dos intentos seguidos sin ganar): 409', async () => {
    const { service, tx, as } = setup({ row: { status: 'SENDING' } });
    tx.broadcast.updateMany.mockResolvedValue({ count: 0 } as never);
    await expect(as(owner, () => service.cancel('b1'))).rejects.toBeInstanceOf(ConflictException);
    expect(tx.broadcast.updateMany).toHaveBeenCalledTimes(2); // un intento y UN reintento, no más
    expect(tx.broadcastRecipient.updateMany).not.toHaveBeenCalled();
  });

  it('si el reloj la pasó de SCHEDULED a SENDING entre la lectura y la escritura, relee, reintenta con el estado nuevo y cancela (no 409)', async () => {
    const { service, tx, broadcasts, as, audit } = setup({ row: { status: 'SCHEDULED' } });
    broadcasts.findVisible.mockResolvedValueOnce(stored({ status: 'SCHEDULED' }) as never).mockResolvedValueOnce(stored({ status: 'SENDING' }) as never).mockResolvedValue(stored({ status: 'CANCELED' }) as never);
    tx.broadcast.updateMany.mockResolvedValueOnce({ count: 0 } as never); // el reloj ya la había pasado a SENDING
    await as(owner, () => service.cancel('b1'));
    expect(tx.broadcast.updateMany.mock.calls[0][0]).toMatchObject({ where: { status: 'SCHEDULED' } });
    expect(tx.broadcast.updateMany.mock.calls[1][0]).toMatchObject({ where: { id: 'b1', accountId: 'acc-1', status: 'SENDING' }, data: { status: 'CANCELED', cancelReason: 'MANUAL' } });
    expect(tx.broadcastRecipient.updateMany.mock.calls[0][0]).toMatchObject({ where: { status: 'PENDING' }, data: { status: 'CANCELED' } });
    expect(audit.log.mock.calls[0]).toMatchObject(['broadcast.canceled', 'Broadcast', 'b1', { previousStatus: 'SENDING' }]);
  });

  it('si al releer ya terminó o ya estaba cancelada: 409, sin segundo intento', async () => {
    for (const status of ['FINISHED', 'CANCELED']) {
      const { service, tx, broadcasts, as } = setup({ row: { status: 'SCHEDULED' } });
      broadcasts.findVisible.mockResolvedValueOnce(stored({ status: 'SCHEDULED' }) as never).mockResolvedValueOnce(stored({ status }) as never);
      tx.broadcast.updateMany.mockResolvedValue({ count: 0 } as never);
      await expect(as(owner, () => service.cancel('b1')), status).rejects.toBeInstanceOf(ConflictException);
      expect(tx.broadcast.updateMany).toHaveBeenCalledTimes(1);
    }
  });

  it('un asesor no cancela la difusión de otro (responde «no existe»)', async () => {
    const { service, tx, as } = setup({ row: { createdById: 'u-otro' } });
    await expect(as(advisor, () => service.cancel('b1'))).rejects.toBeInstanceOf(NotFoundException);
    expect(tx.broadcast.updateMany).not.toHaveBeenCalled();
  });
});

describe('launchScheduled: lo que usará el reloj (R39)', () => {
  const launch = (o: Parameters<typeof setup>[0] = {}) => setup({ row: {}, ...o });
  it('crea las filas y pasa a SENDING en una transacción, con la transición condicionada a SCHEDULED y primero', async () => {
    const { service, tx, calls, prisma, engine } = launch();
    const res = await service.launchScheduled('b1', 'acc-1');
    expect(res).toEqual({ state: 'started', recipients: 2500, excluded: EXCLUDED });
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(calls[0]).toBe('tx.updateMany');
    expect(tx.broadcast.updateMany.mock.calls[0][0]).toMatchObject({ where: { id: 'b1', accountId: 'acc-1', status: 'SCHEDULED' }, data: { status: 'SENDING', recipientsCount: 2500, pendingCount: 2500, excluded: EXCLUDED } });
    expect(tx.broadcastRecipient.createMany).toHaveBeenCalledTimes(3);
    expect(engine.enqueue).toHaveBeenCalledWith('b1', 'acc-1');
  });

  it('resuelve la audiencia con el alcance de quien la creó, no con el de quien llama', async () => {
    const { service, audience, users } = launch({ member: { role: 'ADVISOR', canSendBroadcasts: true } });
    await service.launchScheduled('b1', 'acc-1');
    expect(users.memberOf).toHaveBeenCalledWith('acc-1', 'u-owner');
    expect(audience.classify.mock.calls[0][1]).toMatchObject({ accountId: 'acc-1', userId: 'u-owner', role: 'ADVISOR' });
  });

  it('si ya no es SCHEDULED (cancelada, ya arrancada) no hace nada', async () => {
    for (const status of ['CANCELED', 'SENDING', 'FINISHED']) {
      const { service, prisma, audience, engine } = launch({ row: { status } });
      expect(await service.launchScheduled('b1', 'acc-1')).toEqual({ state: 'lost' });
      expect(prisma.$transaction).not.toHaveBeenCalled();
      expect(audience.classify).not.toHaveBeenCalled();
      expect(engine.enqueue).not.toHaveBeenCalled();
    }
  });

  it('si la cancelan mientras se resuelve la audiencia, la transición condicionada pierde y no crea filas ni encola', async () => {
    const { service, tx, engine } = launch();
    tx.broadcast.updateMany.mockResolvedValueOnce({ count: 0 } as never);
    expect(await service.launchScheduled('b1', 'acc-1')).toEqual({ state: 'lost' });
    expect(tx.broadcastRecipient.createMany).not.toHaveBeenCalled();
    expect(engine.enqueue).not.toHaveBeenCalled();
  });

  it('si quien la creó ya no es miembro o perdió el permiso, no arranca y lo dice', async () => {
    for (const member of [null, { role: 'ADVISOR', canSendBroadcasts: false }]) {
      const { service, prisma, audience } = launch({ member });
      expect(await service.launchScheduled('b1', 'acc-1')).toEqual({ state: 'no_permission' });
      expect(prisma.$transaction).not.toHaveBeenCalled();
      expect(audience.classify).not.toHaveBeenCalled();
    }
  });

  it('propietario y administrador arrancan sin la marca; el observador nunca, aunque la tenga', async () => {
    for (const role of ['OWNER', 'ADMIN']) {
      const { service } = launch({ member: { role, canSendBroadcasts: false } });
      expect(await service.launchScheduled('b1', 'acc-1')).toMatchObject({ state: 'started' });
    }
    const { service } = launch({ member: { role: 'VIEWER', canSendBroadcasts: true } });
    expect(await service.launchScheduled('b1', 'acc-1')).toEqual({ state: 'no_permission' });
  });

  it('si ya no queda a quién enviar no escribe nada y lo dice', async () => {
    const { service, prisma } = launch({ sendable: [] });
    expect(await service.launchScheduled('b1', 'acc-1')).toEqual({ state: 'empty', excluded: EXCLUDED });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('al llegar la hora vuelve a validar la definición con el alcance rehecho del creador; si ya no sirve no arranca y dice por qué', async () => {
    const ok = launch();
    await ok.service.launchScheduled('b1', 'acc-1');
    expect(ok.definitions.revalidate.mock.calls[0][0]).toMatchObject({ accountId: 'acc-1', userId: 'u-owner' });
    expect(ok.definitions.revalidate.mock.calls[0][1]).toMatchObject({ channelId: 'c1', template: { name: 'saludo', language: 'es' } });
    for (const cause of ['TEMPLATE', 'CHANNEL', 'OTHER']) {
      const { service, prisma, audience, engine } = launch({ notReady: { ok: false, cause, missing: [] } });
      expect(await service.launchScheduled('b1', 'acc-1')).toEqual({ state: 'not_ready', cause, missing: [] });
      expect(prisma.$transaction).not.toHaveBeenCalled();
      expect(audience.classify).not.toHaveBeenCalled();
      expect(engine.enqueue).not.toHaveBeenCalled();
    }
  });

  it('el archivo de la cabecera guardado en la difusión viaja en la definición que se revalida', async () => {
    const { service, definitions } = launch({ row: { media: { fileId: 'f9' } } });
    await service.launchScheduled('b1', 'acc-1');
    expect(definitions.revalidate.mock.calls[0][1]).toMatchObject({ mediaFileId: 'f9' });
  });

  it('la búsqueda de la difusión lleva la cuenta', async () => {
    const { service, prisma } = launch();
    await service.launchScheduled('b1', 'acc-1');
    expect(prisma.broadcast.findFirst.mock.calls[0][0]).toMatchObject({ where: { id: 'b1', accountId: 'acc-1' } });
  });
});

describe('aviso en vivo (A2): crear, cancelar y arrancar una programada avisan a quien la ve', () => {
  it('crear y enviar ahora avisa una vez; programar también; una creación rechazada no avisa', async () => {
    const ahora = setup();
    await ahora.as(owner, () => ahora.service.create(input()));
    expect(ahora.notice.notify).toHaveBeenCalledTimes(1);
    expect(ahora.notice.notify).toHaveBeenCalledWith('acc-1', 'b1');
    const programada = setup();
    await programada.as(owner, () => programada.service.create(input({ at: inFuture() })));
    expect(programada.notice.notify).toHaveBeenCalledWith('acc-1', 'b1');
    const rechazada = setup({ sendable: [] });
    await rechazada.as(owner, () => rechazada.service.create(input())).catch(() => undefined);
    expect(rechazada.notice.notify).not.toHaveBeenCalled();
  });

  it('cancelar avisa tras confirmar; un 409 no avisa', async () => {
    const ok = setup({ row: { status: 'SENDING' } });
    await ok.as(owner, () => ok.service.cancel('b1'));
    expect(ok.notice.notify).toHaveBeenCalledWith('acc-1', 'b1');
    const yaTerminada = setup({ row: { status: 'FINISHED' } });
    await yaTerminada.as(owner, () => yaTerminada.service.cancel('b1')).catch(() => undefined);
    expect(yaTerminada.notice.notify).not.toHaveBeenCalled();
  });

  it('arrancar una programada avisa; si ya no era SCHEDULED no avisa', async () => {
    const ok = setup({ row: {} });
    await ok.service.launchScheduled('b1', 'acc-1');
    expect(ok.notice.notify).toHaveBeenCalledWith('acc-1', 'b1');
    const perdida = setup({ row: { status: 'CANCELED' } });
    await perdida.service.launchScheduled('b1', 'acc-1');
    expect(perdida.notice.notify).not.toHaveBeenCalled();
  });

  it('un aviso que falla nunca tumba la creación', async () => {
    const t = setup();
    t.notice.notify.mockImplementation(() => { throw new Error('boom'); });
    await expect(t.as(owner, () => t.service.create(input()))).resolves.toMatchObject({ status: 'SENDING' });
  });
});

describe('tope de destinatarios (R45)', () => {
  it('create: tope + 1 responde 422 AUDIENCE_TOO_LARGE con el tope y cuántos sobran, y no escribe, ni encola, ni audita, ni avisa', async () => {
    const { service, prisma, tx, as, engine, audit, notice, limits } = setup({ sendable: Array.from({ length: 251 }, (_, i) => `p${i}`), cap: 250 });
    const err = await as(owner, () => service.create(input())).catch((e) => e);
    expect(err).toBeInstanceOf(UnprocessableEntityException);
    expect(err.response).toMatchObject({ code: 'AUDIENCE_TOO_LARGE', cap: 250, recipients: 251, over: 1 });
    expect(limits.recipientCap).toHaveBeenCalledWith('acc-1', 'c1');
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(prisma.broadcast.create).not.toHaveBeenCalled();
    expect(tx.broadcast.create).not.toHaveBeenCalled();
    expect(engine.enqueue).not.toHaveBeenCalled();
    expect(audit.log).not.toHaveBeenCalled();
    expect(notice.notify).not.toHaveBeenCalled();
  });

  it('create: justo en el tope pasa (también programada, que se mira otra vez al arrancar)', async () => {
    const sendable = Array.from({ length: 250 }, (_, i) => `p${i}`);
    const ahora = setup({ sendable, cap: 250 });
    expect(await ahora.as(owner, () => ahora.service.create(input()))).toMatchObject({ status: 'SENDING', recipientsCount: 250 });
    const programada = setup({ sendable, cap: 250 });
    expect(await programada.as(owner, () => programada.service.create(input({ at: inFuture() })))).toMatchObject({ status: 'SCHEDULED' });
  });

  it('create: programar con una audiencia que ya pasa el tope también se rechaza (no se deja programada una que no podrá salir)', async () => {
    const { service, prisma, as } = setup({ sendable: Array.from({ length: 11 }, (_, i) => `p${i}`), cap: 10 });
    await expect(as(owner, () => service.create(input({ at: inFuture() })))).rejects.toMatchObject({ response: { code: 'AUDIENCE_TOO_LARGE' } });
    expect(prisma.broadcast.create).not.toHaveBeenCalled();
  });

  it('launchScheduled: al llegar la hora con tope + 1 no arranca, no crea filas ni encola y lo dice como not_ready con AUDIENCE_TOO_LARGE', async () => {
    const { service, prisma, engine, notice } = setup({ row: {}, sendable: Array.from({ length: 251 }, (_, i) => `p${i}`), cap: 250 });
    expect(await service.launchScheduled('b1', 'acc-1')).toEqual({ state: 'not_ready', cause: 'OTHER', missing: ['AUDIENCE_TOO_LARGE'] });
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(engine.enqueue).not.toHaveBeenCalled();
    expect(notice.notify).not.toHaveBeenCalled();
  });

  it('launchScheduled: justo en el tope arranca', async () => {
    const { service } = setup({ row: {}, sendable: Array.from({ length: 250 }, (_, i) => `p${i}`), cap: 250 });
    expect(await service.launchScheduled('b1', 'acc-1')).toMatchObject({ state: 'started', recipients: 250 });
  });
});
