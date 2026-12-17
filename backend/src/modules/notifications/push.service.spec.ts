import { describe, expect, it, vi } from 'vitest';
import { TenantContext } from '../../common/context/tenant-context.js';
import { PushService } from './push.service.js';
import type { WebPushClient } from './web-push.client.js';

const KEYS = { p256dh: 'p256dh-key', auth: 'auth-secret' };
const PAYLOAD = { title: 't', body: 'b', url: '/bandeja/c1', tag: 'x' };

/** Cifrado de juguete: basta con que el texto guardado NO sea el original. */
const crypto = {
  encrypt: (v: string) => `enc(${Buffer.from(v).toString('base64')})`,
  decrypt: (v: string) => Buffer.from(v.slice(4, -1), 'base64').toString('utf8'),
};

function build(options: { enabled?: boolean; send?: (...args: never[]) => Promise<void> } = {}) {
  const rows = new Map<string, { id: string; accountId: string; userId: string; endpoint: string; keysEncrypted: string }>();
  let seq = 0;
  const prisma = {
    pushSubscription: {
      upsert: vi.fn(async ({ where, create, update }) => {
        const existing = rows.get(where.endpoint);
        const row = existing ? { ...existing, ...update } : { id: `s${++seq}`, ...create };
        rows.set(where.endpoint, row);
        return { id: row.id };
      }),
      deleteMany: vi.fn(async ({ where }) => {
        for (const [endpoint, row] of rows) {
          const byEndpoint = where.endpoint === undefined || where.endpoint === endpoint;
          const byOwner = (where.accountId === undefined || where.accountId === row.accountId) && (where.userId === undefined || where.userId === row.userId);
          const byIds = where.id?.in === undefined || where.id.in.includes(row.id);
          if (byEndpoint && byOwner && byIds) rows.delete(endpoint);
        }
      }),
      findMany: vi.fn(async ({ where }) => [...rows.values()].filter((r) => r.accountId === where.accountId && r.userId === where.userId)),
      update: vi.fn(async () => ({})),
    },
  };
  const client = { enabled: options.enabled ?? true, publicKey: 'PUBLIC', send: vi.fn(options.send ?? (async () => undefined)) };
  const service = new PushService(prisma as never, crypto as never, client as unknown as WebPushClient);
  const as = <T>(userId: string, accountId: string, fn: () => T) =>
    TenantContext.run({ userId, accountId, role: 'ADVISOR', isPlatformAdmin: false }, fn);
  return { service, prisma, client, rows, as };
}

describe('PushService: suscripciones', () => {
  it('guarda el dispositivo del usuario en su cuenta con las claves cifradas', async () => {
    const { service, rows, as } = build();
    await as('u1', 'a1', () => service.subscribe({ endpoint: 'https://push.example/1', keys: KEYS }));
    const row = rows.get('https://push.example/1');
    expect(row).toMatchObject({ accountId: 'a1', userId: 'u1' });
    expect(row?.keysEncrypted).not.toContain(KEYS.auth);
    expect(JSON.parse(crypto.decrypt(row!.keysEncrypted))).toEqual(KEYS);
  });

  it('suscribirse dos veces desde el mismo navegador no duplica la fila', async () => {
    const { service, rows, as } = build();
    await as('u1', 'a1', () => service.subscribe({ endpoint: 'https://push.example/1', keys: KEYS }));
    await as('u1', 'a1', () => service.subscribe({ endpoint: 'https://push.example/1', keys: KEYS }));
    expect(rows.size).toBe(1);
  });

  it('si otro usuario se suscribe desde el mismo navegador, el dispositivo cambia de dueño', async () => {
    const { service, rows, as } = build();
    await as('u1', 'a1', () => service.subscribe({ endpoint: 'https://push.example/1', keys: KEYS }));
    await as('u2', 'a1', () => service.subscribe({ endpoint: 'https://push.example/1', keys: KEYS }));
    expect(rows.get('https://push.example/1')?.userId).toBe('u2');
  });

  it('quitar un dispositivo borra solo el propio', async () => {
    const { service, rows, as } = build();
    await as('u1', 'a1', () => service.subscribe({ endpoint: 'https://push.example/1', keys: KEYS }));
    await as('u2', 'a1', () => service.unsubscribe('https://push.example/1'));
    expect(rows.size).toBe(1); // otro usuario no puede borrarlo
    await as('u1', 'a2', () => service.unsubscribe('https://push.example/1'));
    expect(rows.size).toBe(1); // otra cuenta tampoco
    await as('u1', 'a1', () => service.unsubscribe('https://push.example/1'));
    expect(rows.size).toBe(0);
  });

  it('quitar un dispositivo que no existe no falla', async () => {
    const { service, as } = build();
    await expect(as('u1', 'a1', () => service.unsubscribe('https://push.example/nada'))).resolves.toBeUndefined();
  });

  it('publicKey: expone la clave pública y avisa si los avisos están apagados', () => {
    expect(build({ enabled: true }).service.publicKey()).toEqual({ enabled: true, publicKey: 'PUBLIC' });
    expect(build({ enabled: false }).service.publicKey()).toEqual({ enabled: false, publicKey: null });
  });
});

describe('PushService: envío', () => {
  it('envía a todos los dispositivos del usuario, con las claves descifradas', async () => {
    const { service, client, as } = build();
    await as('u1', 'a1', () => service.subscribe({ endpoint: 'https://push.example/1', keys: KEYS }));
    await as('u1', 'a1', () => service.subscribe({ endpoint: 'https://push.example/2', keys: KEYS }));
    const result = await service.sendToUser('a1', 'u1', PAYLOAD);
    expect(result).toEqual({ sent: 2, removed: 0 });
    expect(client.send).toHaveBeenCalledWith({ endpoint: 'https://push.example/1', keys: KEYS }, PAYLOAD);
  });

  it('no avisa a dispositivos de otro usuario ni de otra cuenta', async () => {
    const { service, client, as } = build();
    await as('u2', 'a1', () => service.subscribe({ endpoint: 'https://push.example/otro-usuario', keys: KEYS }));
    await as('u1', 'a2', () => service.subscribe({ endpoint: 'https://push.example/otra-cuenta', keys: KEYS }));
    expect(await service.sendToUser('a1', 'u1', PAYLOAD)).toEqual({ sent: 0, removed: 0 });
    expect(client.send).not.toHaveBeenCalled();
  });

  it.each([404, 410])('borra la suscripción cuando el servicio push responde %i', async (statusCode) => {
    const { service, rows, as } = build({ send: async () => Promise.reject(Object.assign(new Error('gone'), { statusCode })) });
    await as('u1', 'a1', () => service.subscribe({ endpoint: 'https://push.example/1', keys: KEYS }));
    expect(await service.sendToUser('a1', 'u1', PAYLOAD)).toEqual({ sent: 0, removed: 1 });
    expect(rows.size).toBe(0);
  });

  it('un error pasajero (500) conserva la suscripción y no lanza', async () => {
    const { service, rows, as } = build({ send: async () => Promise.reject(Object.assign(new Error('boom'), { statusCode: 500 })) });
    await as('u1', 'a1', () => service.subscribe({ endpoint: 'https://push.example/1', keys: KEYS }));
    await expect(service.sendToUser('a1', 'u1', PAYLOAD)).resolves.toEqual({ sent: 0, removed: 0 });
    expect(rows.size).toBe(1);
  });

  it('un dispositivo que falla no impide avisar a los demás', async () => {
    const send = vi.fn(async (target: { endpoint: string }) => {
      if (target.endpoint.endsWith('/1')) throw Object.assign(new Error('gone'), { statusCode: 410 });
    });
    const { service, rows, as } = build({ send: send as never });
    await as('u1', 'a1', () => service.subscribe({ endpoint: 'https://push.example/1', keys: KEYS }));
    await as('u1', 'a1', () => service.subscribe({ endpoint: 'https://push.example/2', keys: KEYS }));
    expect(await service.sendToUser('a1', 'u1', PAYLOAD)).toEqual({ sent: 1, removed: 1 });
    expect([...rows.keys()]).toEqual(['https://push.example/2']);
  });

  it('con los avisos apagados no consulta ni envía nada', async () => {
    const { service, prisma, client } = build({ enabled: false });
    expect(await service.sendToUser('a1', 'u1', PAYLOAD)).toEqual({ sent: 0, removed: 0 });
    expect(prisma.pushSubscription.findMany).not.toHaveBeenCalled();
    expect(client.send).not.toHaveBeenCalled();
  });
});


describe('PushService: estado de avisos del equipo', () => {
  function buildStatus(enabled = true) {
    const groupBy = vi.fn(async () => [
      { userId: 'u1', _count: { _all: 2 }, _max: { lastSuccessAt: new Date('2026-12-02T10:00:00Z') } },
      { userId: 'u2', _count: { _all: 1 }, _max: { lastSuccessAt: null } },
    ]);
    const service = new PushService({ pushSubscription: { groupBy } } as never, crypto as never, { enabled, publicKey: 'P' } as unknown as WebPushClient);
    const as = <T>(fn: () => T) => TenantContext.run({ userId: 'g1', accountId: 'a1', role: 'MANAGER', isPlatformAdmin: false }, fn);
    return { service, groupBy, as };
  }

  it('cuenta los dispositivos por usuario de la cuenta activa', async () => {
    const { service, groupBy, as } = buildStatus();
    const result = await as(() => service.membersStatus());
    expect(groupBy).toHaveBeenCalledWith(expect.objectContaining({ by: ['userId'], where: { accountId: 'a1' } }));
    expect(result.members).toEqual([
      { userId: 'u1', devices: 2, lastSuccessAt: new Date('2026-12-02T10:00:00Z') },
      { userId: 'u2', devices: 1, lastSuccessAt: null },
    ]);
  });

  it('no expone direcciones ni claves de los dispositivos', async () => {
    const { service, as } = buildStatus();
    const result = await as(() => service.membersStatus());
    for (const member of result.members) expect(Object.keys(member).sort()).toEqual(['devices', 'lastSuccessAt', 'userId']);
  });

  it('informa si los avisos están apagados en el servidor', async () => {
    const { service, as } = buildStatus(false);
    expect((await as(() => service.membersStatus())).enabled).toBe(false);
  });
});

describe('PushService: avisar a una persona en todas sus cuentas (A7)', () => {
  it('llega a los dispositivos de la persona suscritos desde cualquier cuenta, y a nadie más', async () => {
    const { service, client, prisma } = build();
    prisma.pushSubscription.findMany.mockImplementation(async ({ where }: { where: { accountId?: string; userId: string } }) =>
      [
        { id: 's1', accountId: 'a1', userId: 'p1', endpoint: 'https://push.example/1', keysEncrypted: crypto.encrypt(JSON.stringify(KEYS)) },
        { id: 's2', accountId: 'a2', userId: 'p1', endpoint: 'https://push.example/2', keysEncrypted: crypto.encrypt(JSON.stringify(KEYS)) },
        { id: 's3', accountId: 'a1', userId: 'otro', endpoint: 'https://push.example/3', keysEncrypted: crypto.encrypt(JSON.stringify(KEYS)) },
      ].filter((r) => r.userId === where.userId && (where.accountId === undefined || r.accountId === where.accountId)),
    );
    const r = await service.sendToUserEverywhere('p1', PAYLOAD);
    expect(r).toEqual({ sent: 2, removed: 0 });
    expect(client.send.mock.calls.map((c: unknown[]) => (c[0] as { endpoint: string }).endpoint).sort()).toEqual(['https://push.example/1', 'https://push.example/2']);
    // El filtro de la consulta NO lleva cuenta, pero sí la persona.
    expect(prisma.pushSubscription.findMany).toHaveBeenCalledWith({ where: { userId: 'p1' } });
  });

  it('con los avisos apagados no envía nada', async () => {
    const { service, client } = build({ enabled: false });
    expect(await service.sendToUserEverywhere('p1', PAYLOAD)).toEqual({ sent: 0, removed: 0 });
    expect(client.send).not.toHaveBeenCalled();
  });
});
