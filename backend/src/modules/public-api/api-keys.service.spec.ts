import { BadRequestException, NotFoundException } from '@nestjs/common';
import { TenantContext } from '../../common/context/tenant-context.js';
import { MAX_ACTIVE_KEYS, parseApiKey } from './api-key.js';
import { ApiKeysService } from './api-keys.service.js';

interface Row {
  id: string;
  accountId: string;
  name: string;
  prefix: string;
  keyHash: string;
  scopes: string[];
  createdById: string | null;
  lastUsedAt: Date | null;
  expiresAt: Date | null;
  revokedAt: Date | null;
  createdAt: Date;
}

function setup() {
  const rows: Row[] = [];
  let seq = 0;
  const prisma = {
    apiKey: {
      count: vi.fn(async ({ where }: { where: { accountId: string } }) =>
        rows.filter((r) => r.accountId === where.accountId && !r.revokedAt && (!r.expiresAt || r.expiresAt > new Date())).length,
      ),
      create: vi.fn(async ({ data }: { data: Partial<Row> }) => {
        const row = { id: `k${++seq}`, lastUsedAt: null, revokedAt: null, createdAt: new Date(), expiresAt: null, ...data } as Row;
        rows.push(row);
        return row;
      }),
      findMany: vi.fn(async ({ where }: { where: { accountId: string } }) => rows.filter((r) => r.accountId === where.accountId)),
      findFirst: vi.fn(async ({ where }: { where: { id: string; accountId: string } }) =>
        rows.find((r) => r.id === where.id && r.accountId === where.accountId) ?? null,
      ),
      update: vi.fn(async ({ where, data }: { where: { id: string }; data: Partial<Row> }) => {
        const row = rows.find((r) => r.id === where.id)!;
        Object.assign(row, data);
        return row;
      }),
    },
  };
  const audit = { log: vi.fn(async (_action: string, _entity: string, _id?: string, _diff?: Record<string, unknown>) => undefined) };
  const service = new ApiKeysService(prisma as never, audit as never);
  const as = <T>(accountId: string, fn: () => Promise<T>) =>
    TenantContext.run({ userId: 'user-1', accountId, role: 'OWNER', isPlatformAdmin: false }, fn);
  return { rows, prisma, audit, service, as };
}

describe('ApiKeysService', () => {
  it('B1/B20: crea la llave, la devuelve completa una sola vez y guarda solo el hash', async () => {
    const { service, as, rows } = setup();
    const created = await as('acc-1', () => service.create({ name: 'ERP', scopes: ['people:read'] }));

    expect(created.key).toMatch(/^rzk_[a-f0-9]{8}_[A-Za-z0-9_-]{43}$/);
    const secret = parseApiKey(created.key)!.secret;
    expect(JSON.stringify(rows)).not.toContain(secret);
    expect(rows[0]).toMatchObject({ accountId: 'acc-1', name: 'ERP', scopes: ['people:read'], createdById: 'user-1' });
    expect(created).not.toHaveProperty('keyHash');
  });

  it('B2: la lista no trae el secreto ni el hash', async () => {
    const { service, as } = setup();
    const created = await as('acc-1', () => service.create({ name: 'ERP', scopes: ['people:read'] }));
    const list = await as('acc-1', () => service.list());
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ id: created.id, name: 'ERP', prefix: created.prefix, revoked: false });
    const json = JSON.stringify(list);
    expect(json).not.toContain('keyHash');
    expect(json).not.toContain(parseApiKey(created.key)!.secret);
  });

  it('B5: otra cuenta no ve ni revoca mis llaves', async () => {
    const { service, as } = setup();
    const created = await as('acc-1', () => service.create({ name: 'ERP', scopes: ['people:read'] }));
    expect(await as('acc-2', () => service.list())).toEqual([]);
    await expect(as('acc-2', () => service.revoke(created.id))).rejects.toBeInstanceOf(NotFoundException);
    expect((await as('acc-1', () => service.list()))[0].revoked).toBe(false);
  });

  it('B3: revocar marca la llave y revocar dos veces no falla ni repite la auditoría', async () => {
    const { service, as, audit } = setup();
    const created = await as('acc-1', () => service.create({ name: 'ERP', scopes: ['people:read'] }));
    const first = await as('acc-1', () => service.revoke(created.id));
    const second = await as('acc-1', () => service.revoke(created.id));
    expect(first.revoked).toBe(true);
    expect(second.revoked).toBe(true);
    expect(audit.log.mock.calls.filter(([action]) => action === 'api_key.revoked')).toHaveLength(1);
  });

  it('B6: máximo de llaves activas; las revocadas no cuentan', async () => {
    const { service, as } = setup();
    const ids: string[] = [];
    for (let i = 0; i < MAX_ACTIVE_KEYS; i++) {
      ids.push((await as('acc-1', () => service.create({ name: `k${i}`, scopes: ['people:read'] }))).id);
    }
    await expect(as('acc-1', () => service.create({ name: 'una más', scopes: ['people:read'] }))).rejects.toBeInstanceOf(
      BadRequestException,
    );
    // otra cuenta no se ve afectada
    await expect(as('acc-2', () => service.create({ name: 'otra', scopes: ['people:read'] }))).resolves.toBeDefined();
    await as('acc-1', () => service.revoke(ids[0]));
    await expect(as('acc-1', () => service.create({ name: 'ahora sí', scopes: ['people:read'] }))).resolves.toBeDefined();
  });

  it('B8/B20: audita crear y revocar con quién y qué, sin secreto ni hash', async () => {
    const { service, as, audit } = setup();
    const created = await as('acc-1', () => service.create({ name: 'ERP', scopes: ['people:read'] }));
    await as('acc-1', () => service.revoke(created.id));
    const actions = audit.log.mock.calls.map(([action]) => action);
    expect(actions).toEqual(['api_key.created', 'api_key.revoked']);
    const logged = JSON.stringify(audit.log.mock.calls);
    expect(logged).not.toContain(parseApiKey(created.key)!.secret);
    expect(logged).not.toContain('keyHash');
  });
});
