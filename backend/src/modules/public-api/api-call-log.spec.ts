import { ApiCallLogService, buildCallEntry, CALL_LOG_RETENTION_DAYS } from './api-call-log.service.js';

const req = (over: Record<string, unknown> = {}) => ({
  method: 'GET',
  originalUrl: '/api/v1/people/cmx123?search=ana&token=secreto',
  route: { path: '/api/v1/people/:id' },
  headers: { authorization: 'Bearer rzk_12345678_' + 'a'.repeat(43), 'x-forwarded-for': '1.2.3.4' },
  ip: '1.2.3.4',
  body: { dato: 'privado' },
  ...over,
});

describe('buildCallEntry (C8, C9)', () => {
  const ids = { accountId: 'acc-1', apiKeyId: 'key-1' };

  it('C8: guarda cuenta, llave, método, ruta como patrón, estado y duración', () => {
    const entry = buildCallEntry(req() as never, 404, 12.7, ids);
    expect(entry).toEqual({ accountId: 'acc-1', apiKeyId: 'key-1', method: 'GET', route: '/v1/people/:id', status: 404, durationMs: 13 });
  });

  it('la ruta es el patrón: el id real y la consulta no se guardan', () => {
    const json = JSON.stringify(buildCallEntry(req() as never, 200, 1, ids));
    expect(json).not.toContain('cmx123');
    expect(json).not.toContain('search');
    expect(json).not.toContain('secreto');
  });

  it('C9: no guarda la llave, cabeceras, cuerpo ni IP', () => {
    const json = JSON.stringify(buildCallEntry(req() as never, 200, 1, ids));
    for (const sensitive of ['rzk_', 'authorization', 'Bearer', '1.2.3.4', 'privado', 'headers', 'body', 'ip']) {
      expect(json).not.toContain(sensitive);
    }
  });

  it('sin ruta resuelta guarda un marcador fijo y nunca la dirección cruda', () => {
    const entry = buildCallEntry(req({ route: undefined }) as never, 404, 1, ids);
    expect(entry.route).toBe('(sin ruta)');
  });

  it('la duración es un entero no negativo', () => {
    expect(buildCallEntry(req() as never, 200, -3, ids).durationMs).toBe(0);
    expect(buildCallEntry(req() as never, 200, 0.4, ids).durationMs).toBe(0);
    expect(Number.isInteger(buildCallEntry(req() as never, 200, 7.5, ids).durationMs)).toBe(true);
  });
});

describe('ApiCallLogService', () => {
  function setup() {
    const rows: Record<string, unknown>[] = [];
    const prisma = {
      apiCallLog: {
        create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
          rows.push(data);
          return data;
        }),
        deleteMany: vi.fn(async () => ({ count: 3 })),
      },
    };
    return { prisma, rows, service: new ApiCallLogService(prisma as never) };
  }
  const makeRes = () => {
    const listeners: Record<string, () => void> = {};
    return { statusCode: 200, once: (event: string, fn: () => void) => void (listeners[event] = fn), emit: (event: string) => listeners[event]?.() };
  };

  it('C8/C10: registra al terminar la respuesta, no antes', async () => {
    const { service, prisma, rows } = setup();
    const res = makeRes();
    service.track(req() as never, res as never, { accountId: 'acc-1', apiKeyId: 'key-1' });
    expect(prisma.apiCallLog.create).not.toHaveBeenCalled();
    res.statusCode = 429;
    res.emit('finish');
    await vi.waitFor(() => expect(rows).toHaveLength(1));
    expect(rows[0]).toMatchObject({ accountId: 'acc-1', apiKeyId: 'key-1', status: 429, route: '/v1/people/:id' });
  });

  it('C10: un fallo al escribir no lanza ni se propaga', async () => {
    const { service, prisma } = setup();
    prisma.apiCallLog.create.mockRejectedValueOnce(new Error('base caída'));
    const res = makeRes();
    service.track(req() as never, res as never, { accountId: 'acc-1', apiKeyId: 'key-1' });
    expect(() => res.emit('finish')).not.toThrow();
    await vi.waitFor(() => expect(prisma.apiCallLog.create).toHaveBeenCalled());
  });

  it('C13: la limpieza borra lo anterior a la retención', async () => {
    const { service, prisma } = setup();
    const before = Date.now();
    await service.prune();
    const [{ where }] = prisma.apiCallLog.deleteMany.mock.calls[0] as unknown as [{ where: { createdAt: { lt: Date } } }];
    const cutoff = where.createdAt.lt.getTime();
    const expected = before - CALL_LOG_RETENTION_DAYS * 86_400_000;
    expect(Math.abs(cutoff - expected)).toBeLessThan(5_000);
    expect(CALL_LOG_RETENTION_DAYS).toBe(30);
  });
});
