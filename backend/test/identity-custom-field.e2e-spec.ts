/**
 * E2: guardar un solo dato de «Datos adicionales» sin reemplazar el resto y sin cruzar cuentas.
 * Requiere Postgres y `pnpm db:seed`.
 */
import { IdentityService } from '../src/modules/identity/identity.service.js';
import { PrismaService } from '../src/infrastructure/prisma/prisma.service.js';

describe('IdentityService.setCustomField (E2)', () => {
  const prisma = new PrismaService();
  const identity = new IdentityService(prisma, { publish: vi.fn() } as never, { emitAsync: vi.fn() } as never, { log: vi.fn() } as never);
  let accountId = '';
  let otherAccountId = '';
  const personIds: string[] = [];
  const nueva = async (account: string, customFields: Record<string, unknown> = {}) => {
    const p = await prisma.person.create({ data: { accountId: account, name: 'Prueba campo', customFields: customFields as never } });
    personIds.push(p.id);
    return p.id;
  };
  const campos = async (id: string) => (await prisma.person.findUniqueOrThrow({ where: { id } })).customFields as Record<string, unknown>;

  beforeAll(async () => {
    await prisma.$connect();
    const accounts = await prisma.account.findMany({ orderBy: { createdAt: 'asc' }, take: 2 });
    [accountId, otherAccountId] = [accounts[0].id, accounts[1].id];
  });
  afterAll(async () => {
    await prisma.person.deleteMany({ where: { id: { in: personIds } } });
    await prisma.$disconnect();
  });

  it('suma el dato y conserva los que ya había', async () => {
    const id = await nueva(accountId, { empresa: 'ACME' });
    expect(await identity.setCustomField(accountId, id, 'interes', 'Casas')).toBe(true);
    expect(await campos(id)).toEqual({ empresa: 'ACME', interes: 'Casas' });
    expect(await identity.setCustomField(accountId, id, 'interes', 'Apartamentos')).toBe(true);
    expect(await campos(id)).toEqual({ empresa: 'ACME', interes: 'Apartamentos' });
  });

  it('dos respuestas a la vez no se pisan', async () => {
    const id = await nueva(accountId);
    await Promise.all([identity.setCustomField(accountId, id, 'a', '1'), identity.setCustomField(accountId, id, 'b', '2'), identity.setCustomField(accountId, id, 'c', '3')]);
    expect(await campos(id)).toEqual({ a: '1', b: '2', c: '3' });
  });

  it('una persona de otra cuenta no se toca', async () => {
    const ajena = await nueva(otherAccountId, { empresa: 'Otra' });
    expect(await identity.setCustomField(accountId, ajena, 'interes', 'Casas')).toBe(false);
    expect(await campos(ajena)).toEqual({ empresa: 'Otra' });
  });

  it('respeta el tope de 30 datos: uno nuevo no entra, uno que ya existe sí se actualiza', async () => {
    const lleno = Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`k${i}`, 'x']));
    const id = await nueva(accountId, lleno);
    expect(await identity.setCustomField(accountId, id, 'nuevo', 'v')).toBe(false);
    expect(await identity.setCustomField(accountId, id, 'k3', 'v')).toBe(true);
    expect((await campos(id)).k3).toBe('v');
    expect(Object.keys(await campos(id))).toHaveLength(30);
  });
});
