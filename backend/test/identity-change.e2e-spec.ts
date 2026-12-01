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
    const change: IdentityChange = { kind: 'number', externalEventId: 'wamid.SYS1', previousPhone: oldPhone, newPhone, newBsuid: bsuid, scope: SCOPE, occurredAt: new Date() };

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
    const out = await identity.applyChange(accountId, { kind: 'userId', externalEventId: 'wamid.SYS2', previousBsuid: u1, newBsuid: u2, scope: SCOPE, occurredAt: new Date() });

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

    const out = await identity.applyChange(accountId, { kind: 'number', externalEventId: 'wamid.SYS3', previousPhone: oldPhone, newPhone: takenPhone, scope: SCOPE, occurredAt: new Date() });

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
    const change: IdentityChange = { kind: 'number', externalEventId: 'wamid.SYS4', previousPhone: oldPhone, newPhone, scope: SCOPE, occurredAt: new Date() };

    expect((await identity.applyChange(accountId, change)).result).toBe('Applied');
    const afterFirst = await rows(personId);
    expect((await identity.applyChange(accountId, change)).result).toBe('NoOp');
    const afterSecond = await rows(personId);

    expect(afterSecond).toHaveLength(afterFirst.length);
    expect(afterSecond.map((i) => [i.value, i.retiredAt?.getTime() ?? null])).toEqual(afterFirst.map((i) => [i.value, i.retiredAt?.getTime() ?? null]));
  });

  it('un aviso sobre alguien que no conocemos no crea personas', async () => {
    const before = await prisma.person.count({ where: { accountId } });
    const out = await identity.applyChange(accountId, { kind: 'number', externalEventId: 'wamid.SYS5', previousPhone: phone(), newPhone: phone(), scope: SCOPE, occurredAt: new Date() });
    expect(out).toEqual({ result: 'Unmatched' });
    expect(await prisma.person.count({ where: { accountId } })).toBe(before);
  });

  it('el cambio solo afecta a la cuenta indicada', async () => {
    const [oldPhone, newPhone] = [phone(), phone()];
    const personId = await newPerson([{ type: 'PHONE', value: oldPhone }]);
    const other = await prisma.account.findFirstOrThrow({ where: { id: { not: accountId } } });

    const out = await identity.applyChange(other.id, { kind: 'number', externalEventId: 'wamid.SYS6', previousPhone: oldPhone, newPhone, scope: SCOPE, occurredAt: new Date() });

    expect(out).toEqual({ result: 'Unmatched' });
    expect((await rows(personId)).map((i) => i.value)).toEqual([oldPhone]);
  });

  it('A9: un aviso viejo reenviado fuera de orden no reactiva un número abandonado', async () => {
    const [p1, p2, p3] = [phone(), phone(), phone()];
    const personId = await newPerson([{ type: 'PHONE', value: p1 }]);
    const [t1, t2] = [new Date('2026-12-01T10:00:00Z'), new Date('2026-12-01T11:00:00Z')];
    const e1: IdentityChange = { kind: 'number', externalEventId: 'e1', previousPhone: p1, newPhone: p2, scope: SCOPE, occurredAt: t1 };
    const e2: IdentityChange = { kind: 'number', externalEventId: 'e2', previousPhone: p2, newPhone: p3, scope: SCOPE, occurredAt: t2 };
    expect((await identity.applyChange(accountId, e1)).result).toBe('Applied');
    expect((await identity.applyChange(accountId, e2)).result).toBe('Applied');

    // Meta reentrega E1 con retraso: ya quedó superado por E2.
    expect((await identity.applyChange(accountId, e1)).result).toBe('NoOp');

    const active = (await rows(personId)).filter((i) => !i.retiredAt).map((i) => i.value);
    expect(active).toEqual([p3]);
  });

  it('A6: si la persona vuelve a su número anterior, ese número vuelve a estar vigente', async () => {
    const [a, b] = [phone(), phone()];
    const personId = await newPerson([{ type: 'PHONE', value: a }]);
    const [t1, t2] = [new Date('2026-12-01T10:00:00Z'), new Date('2026-12-01T11:00:00Z')];
    await identity.applyChange(accountId, { kind: 'number', externalEventId: 'g1', previousPhone: a, newPhone: b, scope: SCOPE, occurredAt: t1 });
    const back = await identity.applyChange(accountId, { kind: 'number', externalEventId: 'g2', previousPhone: b, newPhone: a, scope: SCOPE, occurredAt: t2 });

    expect(back).toEqual({ result: 'Applied', personId });
    const all = await rows(personId);
    expect(all.find((i) => i.value === a)?.retiredAt).toBeNull();
    expect(all.find((i) => i.value === b)?.retiredAt).toBeInstanceOf(Date);
  });

  it('A8: la colisión también se detecta con BSUID: no se une sola y no se retira el anterior', async () => {
    const [u1, u2] = [`CO.${unique()}c`, `CO.${unique()}d`];
    const personId = await newPerson([{ type: 'BSUID', value: u1, scope: SCOPE }]);
    const otherId = await newPerson([{ type: 'BSUID', value: u2, scope: SCOPE }]);

    const out = await identity.applyChange(accountId, { kind: 'userId', externalEventId: 'c1', previousBsuid: u1, newBsuid: u2, scope: SCOPE, occurredAt: new Date() });

    expect(out.result).toBe('Suggested');
    expect((await rows(personId))[0]?.retiredAt).toBeNull();
    const pairs = await prisma.identitySuggestion.count({
      where: { accountId, status: 'PENDING', OR: [{ personId, candidateId: otherId }, { personId: otherId, candidateId: personId }] },
    });
    expect(pairs).toBe(1);
  });

  it('A8: si el identificador anterior y el nuevo apuntan a personas distintas, solo se sugiere y no se cambia nada', async () => {
    const [phoneA, phoneNew, bsuidB] = [phone(), phone(), `CO.${unique()}e`];
    const personA = await newPerson([{ type: 'PHONE', value: phoneA }]);
    const personB = await newPerson([{ type: 'BSUID', value: bsuidB, scope: SCOPE }]);

    const out = await identity.applyChange(accountId, { kind: 'number', externalEventId: 'm1', previousPhone: phoneA, newPhone: phoneNew, newBsuid: bsuidB, scope: SCOPE, occurredAt: new Date() });

    expect(out.result).toBe('Suggested');
    expect((await rows(personA)).map((i) => [i.value, i.retiredAt])).toEqual([[phoneA, null]]);
    expect((await rows(personB)).map((i) => [i.value, i.retiredAt])).toEqual([[bsuidB, null]]);
    const pairs = await prisma.identitySuggestion.count({
      where: { accountId, status: 'PENDING', OR: [{ personId: personA, candidateId: personB }, { personId: personB, candidateId: personA }] },
    });
    expect(pairs).toBe(1);
  });

  it('A9: repetir un aviso que terminó en sugerencia no duplica la sugerencia', async () => {
    const [oldPhone, takenPhone] = [phone(), phone()];
    const personId = await newPerson([{ type: 'PHONE', value: oldPhone }]);
    const otherId = await newPerson([{ type: 'PHONE', value: takenPhone }]);
    const change: IdentityChange = { kind: 'number', externalEventId: 'r1', previousPhone: oldPhone, newPhone: takenPhone, scope: SCOPE, occurredAt: new Date() };

    await identity.applyChange(accountId, change);
    await identity.applyChange(accountId, change);

    expect(await prisma.identitySuggestion.count({ where: { accountId, status: 'PENDING', personId, candidateId: otherId } })).toBe(1);
  });

  it('A7: un aviso que trae solo el BSUID nuevo ubica a la persona por ese BSUID', async () => {
    const [bsuid, newPhone] = [`CO.${unique()}f`, phone()];
    const personId = await newPerson([{ type: 'BSUID', value: bsuid, scope: SCOPE }]);
    const out = await identity.applyChange(accountId, { kind: 'number', externalEventId: 'n1', newPhone, newBsuid: bsuid, scope: SCOPE, occurredAt: new Date() });
    expect(out).toEqual({ result: 'Applied', personId });
    expect((await rows(personId)).map((i) => i.value).sort()).toEqual([bsuid, newPhone].sort());
  });

  it('A6: si el número anterior y el nuevo son el mismo, no se retira', async () => {
    const same = phone();
    const personId = await newPerson([{ type: 'PHONE', value: same }]);
    await identity.applyChange(accountId, { kind: 'number', externalEventId: 's1', previousPhone: same, newPhone: same, scope: SCOPE, occurredAt: new Date() });
    expect((await rows(personId))[0]?.retiredAt).toBeNull();
  });

  it('A8: si otro proceso toma el número nuevo justo antes de añadirlo, no se retira el anterior', async () => {
    const [oldPhone, racedPhone] = [phone(), phone()];
    const personId = await newPerson([{ type: 'PHONE', value: oldPhone }]);
    let otherId = '';
    const original = identity.attachIdentifiers.bind(identity);
    const spy = vi.spyOn(identity, 'attachIdentifiers').mockImplementation(async (acc, pid, ids) => {
      // Entra un mensaje desde el número nuevo y crea a otra persona antes de que se añada.
      otherId = await newPerson([{ type: 'PHONE', value: racedPhone }]);
      return original(acc, pid, ids);
    });
    try {
      const out = await identity.applyChange(accountId, { kind: 'number', externalEventId: 'x1', previousPhone: oldPhone, newPhone: racedPhone, scope: SCOPE, occurredAt: new Date() });
      expect(out).toEqual({ result: 'Suggested', personId });
    } finally {
      spy.mockRestore();
    }
    expect((await rows(personId)).map((i) => [i.value, i.retiredAt])).toEqual([[oldPhone, null]]);
    expect(await prisma.identitySuggestion.count({ where: { accountId, status: 'PENDING', personId, candidateId: otherId } })).toBe(1);
  });

  it('A8: si solo uno de los dos identificadores nuevos lo toma otro proceso, se deshace el alta del otro', async () => {
    const [oldPhone, newPhone, racedBsuid] = [phone(), phone(), `CO.${unique()}g`];
    const personId = await newPerson([{ type: 'PHONE', value: oldPhone }]);
    const original = identity.attachIdentifiers.bind(identity);
    const spy = vi.spyOn(identity, 'attachIdentifiers').mockImplementation(async (acc, pid, ids) => {
      await newPerson([{ type: 'BSUID', value: racedBsuid, scope: SCOPE }]);
      return original(acc, pid, ids);
    });
    try {
      const out = await identity.applyChange(accountId, {
        kind: 'number',
        externalEventId: 'x2',
        previousPhone: oldPhone,
        newPhone,
        newBsuid: racedBsuid,
        scope: SCOPE,
        occurredAt: new Date(),
      });
      expect(out.result).toBe('Suggested');
    } finally {
      spy.mockRestore();
    }
    // Ni el teléfono nuevo quedó añadido ni se retiró el anterior: la persona sigue como estaba.
    expect((await rows(personId)).map((i) => [i.value, i.retiredAt])).toEqual([[oldPhone, null]]);
  });

  it('A9: un aviso viejo reenviado después de volver al número anterior no deja a la persona sin número vigente', async () => {
    const [a, b] = [phone(), phone()];
    const personId = await newPerson([{ type: 'PHONE', value: a }]);
    const [t1, t2] = [new Date('2026-12-01T10:00:00Z'), new Date('2026-12-01T11:00:00Z')];
    const g1: IdentityChange = { kind: 'number', externalEventId: 'h1', previousPhone: a, newPhone: b, scope: SCOPE, occurredAt: t1 };
    const g2: IdentityChange = { kind: 'number', externalEventId: 'h2', previousPhone: b, newPhone: a, scope: SCOPE, occurredAt: t2 };
    await identity.applyChange(accountId, g1);
    await identity.applyChange(accountId, g2);

    expect((await identity.applyChange(accountId, g1)).result).toBe('NoOp');

    expect((await rows(personId)).filter((i) => !i.retiredAt).map((i) => i.value)).toEqual([a]);
  });

  it('A9: si el aviso posterior llega antes que el anterior se pide reintentar y, al llegar, queda el último número vigente', async () => {
    const [p1, p2, p3] = [phone(), phone(), phone()];
    const personId = await newPerson([{ type: 'PHONE', value: p1 }]);
    const [t1, t2] = [new Date('2026-12-01T10:00:00Z'), new Date('2026-12-01T11:00:00Z')];
    const e1: IdentityChange = { kind: 'number', externalEventId: 'o1', previousPhone: p1, newPhone: p2, scope: SCOPE, occurredAt: t1 };
    const e2: IdentityChange = { kind: 'number', externalEventId: 'o2', previousPhone: p2, newPhone: p3, scope: SCOPE, occurredAt: t2 };

    // E2 llega primero: todavía no conocemos p2, no se da por procesado.
    expect(await identity.applyChange(accountId, e2)).toEqual({ result: 'Unmatched' });
    expect((await identity.applyChange(accountId, e1)).result).toBe('Applied');
    // Se reintenta E2.
    expect((await identity.applyChange(accountId, e2)).result).toBe('Applied');

    expect((await rows(personId)).filter((i) => !i.retiredAt).map((i) => i.value)).toEqual([p3]);
  });

  it('A6: una hora futura se recorta al presente y no bloquea un aviso legítimo posterior', async () => {
    const [a, b] = [phone(), phone()];
    const personId = await newPerson([{ type: 'PHONE', value: a }]);
    const future = new Date(Date.now() + 30 * 24 * 3600 * 1000);
    await identity.applyChange(accountId, { kind: 'number', externalEventId: 'f1', previousPhone: a, newPhone: b, scope: SCOPE, occurredAt: future });
    const retiredAt = (await rows(personId)).find((i) => i.value === a)?.retiredAt;
    expect(retiredAt && retiredAt.getTime() <= Date.now()).toBe(true);

    // El aviso real de vuelta (ahora) sí se aplica.
    const back = await identity.applyChange(accountId, { kind: 'number', externalEventId: 'f2', previousPhone: b, newPhone: a, scope: SCOPE, occurredAt: new Date(Date.now() + 1000) });
    expect(back.result).toBe('Applied');
    expect((await rows(personId)).filter((i) => !i.retiredAt).map((i) => i.value)).toEqual([a]);
  });

  it('A8: si el aviso toca a dos personas, no se aplica nada aunque el teléfono nuevo esté libre', async () => {
    const [phoneA, freshPhone, bsuidB] = [phone(), phone(), `CO.${unique()}h`];
    const personA = await newPerson([{ type: 'PHONE', value: phoneA }]);
    const personB = await newPerson([{ type: 'BSUID', value: bsuidB, scope: SCOPE }]);

    const out = await identity.applyChange(accountId, {
      kind: 'number',
      externalEventId: 'k1',
      previousPhone: phoneA,
      previousBsuid: bsuidB,
      newPhone: freshPhone,
      scope: SCOPE,
      occurredAt: new Date(),
    });

    expect(out.result).toBe('Suggested');
    expect((await rows(personA)).map((i) => [i.value, i.retiredAt])).toEqual([[phoneA, null]]);
    expect((await rows(personB)).map((i) => [i.value, i.retiredAt])).toEqual([[bsuidB, null]]);
  });

  it('A8/A9: dos avisos cruzados en sentido contrario dejan una sola sugerencia', async () => {
    const [pa, na, pb, nb] = [phone(), phone(), phone(), phone()];
    const personA = await newPerson([{ type: 'PHONE', value: pa }, { type: 'PHONE', value: na }]);
    const personB = await newPerson([{ type: 'PHONE', value: pb }, { type: 'PHONE', value: nb }]);

    await identity.applyChange(accountId, { kind: 'number', externalEventId: 'q1', previousPhone: pa, newPhone: nb, scope: SCOPE, occurredAt: new Date() });
    await identity.applyChange(accountId, { kind: 'number', externalEventId: 'q2', previousPhone: pb, newPhone: na, scope: SCOPE, occurredAt: new Date() });

    const pairs = await prisma.identitySuggestion.count({
      where: { accountId, status: 'PENDING', OR: [{ personId: personA, candidateId: personB }, { personId: personB, candidateId: personA }] },
    });
    expect(pairs).toBe(1);
  });
});
