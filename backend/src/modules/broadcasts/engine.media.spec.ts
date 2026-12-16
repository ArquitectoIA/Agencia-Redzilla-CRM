import { NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { MetaApiError } from '../channels/adapters/whatsapp-template-api.js';
import { BroadcastEngineService, isDefinitiveUploadFailure } from './engine.service.js';

/** Cómo falla la subida del archivo de la cabecera (R34): definitivo → la difusión termina; pasajero → la cola reintenta. */
describe('isDefinitiveUploadFailure', () => {
  it('es definitivo: archivo ausente (NotFound), no válido (Unprocessable), ENOENT y solo estos rechazos de Meta: 400, 404, 413 y 415', () => {
    expect(isDefinitiveUploadFailure(new NotFoundException('x'))).toBe(true);
    expect(isDefinitiveUploadFailure(new UnprocessableEntityException('x'))).toBe(true);
    expect(isDefinitiveUploadFailure(Object.assign(new Error('x'), { code: 'ENOENT' }))).toBe(true);
    for (const status of [400, 404, 413, 415]) expect(isDefinitiveUploadFailure(new MetaApiError('x', status)), String(status)).toBe(true);
  });

  it('es pasajero: red (sin respuesta), 401 y 403 (token o permiso del momento), 5xx, 429, 408 y cualquier error desconocido', () => {
    expect(isDefinitiveUploadFailure(new MetaApiError('Meta no respondió'))).toBe(false);
    for (const status of [401, 403, 408, 422, 429, 500, 502, 503, 504]) expect(isDefinitiveUploadFailure(new MetaApiError('x', status)), String(status)).toBe(false);
    expect(isDefinitiveUploadFailure(new Error('ECONNRESET'))).toBe(false);
    expect(isDefinitiveUploadFailure(Object.assign(new Error('x'), { code: 'EACCES' }))).toBe(false);
    expect(isDefinitiveUploadFailure('texto')).toBe(false);
    expect(isDefinitiveUploadFailure(undefined)).toBe(false);
  });
});

const OPTIONS = { claimSize: 5, sendConcurrency: 2, sendsPerSecond: 1000 };

function build(over: { upload?: () => Promise<unknown> } = {}) {
  const calls: string[] = [];
  const tx = {
    broadcast: { updateMany: vi.fn(async () => { calls.push('broadcast'); return { count: 1 }; }) },
    broadcastRecipient: { updateMany: vi.fn(async () => { calls.push('rows'); return { count: 3 }; }) },
  };
  const prisma = {
    account: { findUnique: vi.fn(async () => ({ planVenceEl: null })) },
    broadcast: {
      findFirst: vi.fn(async () => ({ id: 'b1', name: 'n', channelId: 'c1', templateName: 't', templateLanguage: 'es', status: 'SENDING', media: { fileId: 'f1' } })),
      count: vi.fn(async () => 0),
    },
    broadcastRecipient: { count: vi.fn(async () => 0) },
    $executeRaw: vi.fn(async () => 1),
    $queryRaw: vi.fn(async () => []),
    $transaction: vi.fn(async (fn: (t: typeof tx) => unknown) => fn(tx)),
  };
  const inbox = { uploadBroadcastMedia: vi.fn(over.upload ?? (async () => { throw new NotFoundException('x'); })) };
  const sender = { send: vi.fn(async () => 'SENT') };
  const engine = new BroadcastEngineService(prisma as never, inbox as never, sender as never, {} as never, OPTIONS);
  return { engine, prisma, tx, calls, inbox, sender };
}

describe('mediaFor vía run: fallo de la subida', () => {
  it('definitivo (4xx de Meta): las filas pendientes quedan FAILED y la difusión se cierra, sin lanzar', async () => {
    const { engine, calls } = build({ upload: async () => { throw new MetaApiError('rechazado', 400); } });
    await expect(engine.run('b1', 'a1')).resolves.toMatchObject({ state: 'drained' });
    expect(calls).toContain('rows');
  });

  it('pasajero (5xx, 429 o red): se relanza para que la cola reintente y no se marca nada', async () => {
    for (const e of [new MetaApiError('x', 503), new MetaApiError('x', 429), new MetaApiError('Meta no respondió')]) {
      const { engine, calls } = build({ upload: async () => { throw e; } });
      await expect(engine.run('b1', 'a1')).rejects.toBe(e);
      expect(calls).toHaveLength(0);
    }
  });
});

describe('failPending: mismo orden de bloqueo que cancelar', () => {
  it('bloquea primero la difusión (Broadcast) y después las filas', async () => {
    const { engine, calls } = build();
    await engine.run('b1', 'a1');
    expect(calls.slice(0, 2)).toEqual(['broadcast', 'rows']);
  });

  it('si la difusión ya no está SENDING no toca las filas', async () => {
    const { engine, tx, calls } = build();
    tx.broadcast.updateMany.mockImplementationOnce(async () => { calls.push('broadcast'); return { count: 0 }; });
    await engine.run('b1', 'a1');
    expect(calls).toEqual(['broadcast']);
  });
});

describe('apagado del servidor', () => {
  it('con el servidor parando, ninguna fila reclamada espera su turno de ritmo ni se envía: el sender las devuelve', async () => {
    const { engine, prisma, sender } = build({ upload: async () => ({ handle: 'h', kind: 'IMAGE', mimeType: 'image/png', fileName: 'a.png' }) });
    const pacerWait = vi.fn(async () => undefined);
    (engine as unknown as { pacer: { wait: typeof pacerWait } }).pacer = { wait: pacerWait };
    const rows = [{ id: 'r1', personId: 'p1', conversationId: null, values: {} }, { id: 'r2', personId: 'p2', conversationId: null, values: {} }];
    let claims = 0;
    prisma.$queryRaw.mockImplementation(async () => (claims++ === 0 ? rows : []) as never);
    sender.send.mockImplementation(async (_c: unknown, _r: unknown, stop?: () => boolean) => { expect(stop?.()).toBe(true); return 'RELEASED'; });
    engine.onModuleDestroy(); // el servidor se apaga justo después de reclamar
    // `stopping` ya es true antes del primer reclamo: se fuerza que el reclamo ocurra y el apagado llegue después
    (engine as unknown as { stopping: boolean }).stopping = false;
    const original = (engine as unknown as { claimUntilSettled: (...a: unknown[]) => Promise<unknown> }).claimUntilSettled.bind(engine);
    (engine as unknown as { claimUntilSettled: unknown }).claimUntilSettled = async (...a: unknown[]) => { const g = await original(...a); engine.onModuleDestroy(); return g; };
    const result = await engine.run('b1', 'a1');
    expect(result.state).toBe('stopped');
    expect(pacerWait).not.toHaveBeenCalled();
    expect(sender.send).toHaveBeenCalledTimes(2);
  });
});
