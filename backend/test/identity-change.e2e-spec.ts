/**
 * Cambios de número y de usuario de Meta (T005/T006, A6-A9) contra la base de demostración.
 * Requiere Postgres de docker-compose y `pnpm db:seed`.
 */
import { IdentityService, type IdentityChange } from '../src/modules/identity/identity.service.js';
import { PrismaService } from '../src/infrastructure/prisma/prisma.service.js';

const SCOPE = 'waba-test';
const unique = () => `${Date.now()}${Math.floor(Math.random() * 1000)}`;
const phone = () => `5730${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;

describe('IdentityService.applyChange (A6-A9)', () => {
  const prisma = new PrismaService();
  const publish = vi.fn().mockResolvedValue(undefined);
  const identity = new IdentityService(prisma, { publish } as never, { emitAsync: vi.fn() } as never, { log: vi.fn() } as never);
  let accountId = '';
  const personIds: string[] = [];

  async function newPerson(identifiers: { type: 'PHONE' | 'BSUID'; value: string; scope?: string }[]) {
    const person = await prisma.person.create({
      data: { accountId, name: 'Prueba cambio', identifiers: { create: identifiers.map((i) => ({ accountId, scope: '', ...i })) } },
    });
    personIds.push(person.id);
    return person.id;
  }
  const rows = (personId: string) => prisma.personIdentifier.findMany({ where: { personId }, orderBy: { createdAt: 'asc' } });

  beforeAll(async () => {
    await prisma.$connect();
    accountId = (await prisma.account.findFirstOrThrow()).id;
  });
  afterAll(async () => {
    await prisma.identitySuggestion.deleteMany({ where: { accountId, OR: [{ personId: { in: personIds } }, { candidateId: { in: personIds } }] } });
    await prisma.person.deleteMany({ where: { id: { in: personIds } } });
    await prisma.$disconnect();
  });
  beforeEach(() => publish.mockClear());

  it('A6: un cambio de número deja la misma persona con el número nuevo vigente y el viejo retirado', async () => {
    const [oldPhone, newPhone, bsuid] = [phone(), phone(), `CO.${unique()}`];
    const personId = await newPerson([{ type: 'PHONE', value: oldPhone }, { type: 'BSUID', value: bsuid, scope: SCOPE }]);
    const change: IdentityChange = { kind: 'number', externalEventId: 'wamid.SYS1', previousPhone: oldPhone, newPhone, newBsuid: bsuid, scope: SCOPE };

    const out = await identity.applyChange(accountId, change);

    expect(out).toEqual({ result: 'Applied', personId });
    const all = await rows(personId);
    expect(all.find((i) => i.value === newPhone)?.retiredAt).toBeNull();
    expect(all.find((i) => i.value === oldPhone)?.retiredAt).toBeInstanceOf(Date);
    expect(all.find((i) => i.value === bsuid)?.retiredAt).toBeNull();
    // El número viejo sigue reconociendo a la persona (no se crea otra).
    const again = await identity.resolvePerson(accountId, [{ type: 'PHONE', value: oldPhone }]);
    expect(again).toEqual({ personId, created: false });
  });

  it('A7: un cambio de usuario añade el BSUID nuevo, retira el anterior y no duplica la persona', async () => {
    const [u1, u2] = [`CO.${unique()}a`, `CO.${unique()}b`];
    const personId = await newPerson([{ type: 'BSUID', value: u1, scope: SCOPE }]);
    const out = await identity.applyChange(accountId, { kind: 'userId', externalEventId: 'wamid.SYS2', previousBsuid: u1, newBsuid: u2, scope: SCOPE });

    expect(out).toEqual({ result: 'Applied', personId });
    const all = await rows(personId);
    expect(all.find((i) => i.value === u2)?.retiredAt).toBeNull();
    expect(all.find((i) => i.value === u1)?.retiredAt).toBeInstanceOf(Date);
    const viaNew = await identity.resolvePerson(accountId, [{ type: 'BSUID', value: u2, scope: SCOPE }]);
    expect(viaNew).toEqual({ personId, created: false });
  });

  it('A8: si el número nuevo ya es de otra persona, no se unen solas y queda una sugerencia', async () => {
    const [oldPhone, takenPhone] = [phone(), phone()];
    const personId = await newPerson([{ type: 'PHONE', value: oldPhone }]);
    const otherId = await newPerson([{ type: 'PHONE', value: takenPhone }]);

    const out = await identity.applyChange(accountId, { kind: 'number', externalEventId: 'wamid.SYS3', previousPhone: oldPhone, newPhone: takenPhone, scope: SCOPE });

    expect(out).toEqual({ result: 'Suggested', personId });
    expect((await rows(personId)).map((i) => i.value)).toEqual([oldPhone]);
    expect((await rows(personId))[0]?.retiredAt).toBeNull();
    expect((await rows(otherId)).map((i) => i.value)).toEqual([takenPhone]);
    const pending = await prisma.identitySuggestion.count({ where: { accountId, status: 'PENDING', personId, candidateId: otherId } });
    expect(pending).toBe(1);
  });

  it('A9: el mismo aviso dos veces da el mismo resultado que una sola vez', async () => {
    const [oldPhone, newPhone] = [phone(), phone()];
    const personId = await newPerson([{ type: 'PHONE', value: oldPhone }]);
    const change: IdentityChange = { kind: 'number', externalEventId: 'wamid.SYS4', previousPhone: oldPhone, newPhone, scope: SCOPE };

    expect((await identity.applyChange(accountId, change)).result).toBe('Applied');
    const afterFirst = await rows(personId);
    expect((await identity.applyChange(accountId, change)).result).toBe('NoOp');
    const afterSecond = await rows(personId);

    expect(afterSecond).toHaveLength(afterFirst.length);
    expect(afterSecond.map((i) => [i.value, i.retiredAt?.getTime() ?? null])).toEqual(afterFirst.map((i) => [i.value, i.retiredAt?.getTime() ?? null]));
  });

  it('un aviso sobre alguien que no conocemos no crea personas', async () => {
    const before = await prisma.person.count({ where: { accountId } });
    const out = await identity.applyChange(accountId, { kind: 'number', externalEventId: 'wamid.SYS5', previousPhone: phone(), newPhone: phone(), scope: SCOPE });
    expect(out).toEqual({ result: 'NoOp' });
    expect(await prisma.person.count({ where: { accountId } })).toBe(before);
  });

  it('el cambio solo afecta a la cuenta indicada', async () => {
    const [oldPhone, newPhone] = [phone(), phone()];
    const personId = await newPerson([{ type: 'PHONE', value: oldPhone }]);
    const other = await prisma.account.findFirstOrThrow({ where: { id: { not: accountId } } });

    const out = await identity.applyChange(other.id, { kind: 'number', externalEventId: 'wamid.SYS6', previousPhone: oldPhone, newPhone, scope: SCOPE });

    expect(out).toEqual({ result: 'NoOp' });
    expect((await rows(personId)).map((i) => i.value)).toEqual([oldPhone]);
  });
});
