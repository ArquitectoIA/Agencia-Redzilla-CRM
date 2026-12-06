import { IdentityService } from './identity.service.js';

/**
 * `importContacts` (plan difusiones T16; M15, M18): cada fila del archivo pasa por la misma identificación que el resto
 * de contactos (la llave es la persona, no el teléfono). Base en memoria: lo que se comprueba es la regla.
 */
interface FakePerson {
  id: string;
  accountId: string;
  ownerId: string | null;
  name?: string;
  mergedIntoId?: string | null;
}

function setup(seed: { phone: string; ownerId: string | null; accountId?: string; mergedIntoId?: string }[] = []) {
  const people: FakePerson[] = [];
  const identifiers: { accountId: string; value: string; personId: string }[] = [];
  const tags: { personId: string; tagId: string; accountId: string }[] = [];
  let n = 0;
  for (const s of seed) {
    const id = `seed-${++n}`;
    people.push({ id, accountId: s.accountId ?? 'acc-1', ownerId: s.ownerId, mergedIntoId: s.mergedIntoId ?? null });
    identifiers.push({ accountId: s.accountId ?? 'acc-1', value: s.phone, personId: id });
  }
  const prisma = {
    tag: { findFirst: vi.fn(async ({ where }: { where: { id: string; accountId: string } }) => (where.id === 'tag-1' && where.accountId === 'acc-1' ? { id: 'tag-1' } : null)) },
    personIdentifier: {
      createMany: vi.fn(async ({ data }: { data: { accountId: string; value: string; personId: string }[] }) => {
        for (const d of data) {
          if (identifiers.some((i) => i.accountId === d.accountId && i.value === d.value)) throw Object.assign(new Error('Unique'), { code: 'P2002' });
          identifiers.push({ accountId: d.accountId, value: d.value, personId: d.personId });
        }
        return { count: data.length };
      }),
      findMany: vi.fn(async ({ where }: { where: { accountId: string; value: { in: string[] } } }) =>
        identifiers
          .filter((i) => i.accountId === where.accountId && where.value.in.includes(i.value))
          .map((i) => ({ value: i.value, person: people.find((p) => p.id === i.personId)! })),
      ),
    },
    person: {
      findMany: vi.fn(async ({ where }: { where: { accountId: string; id: { in: string[] } } }) => people.filter((p) => p.accountId === where.accountId && where.id.in.includes(p.id))),
      createMany: vi.fn(async ({ data }: { data: { id: string; accountId: string; name?: string; ownerId: string }[] }) => {
        for (const d of data) people.push({ id: d.id, accountId: d.accountId, ownerId: d.ownerId, name: d.name });
        return { count: data.length };
      }),
      create: vi.fn(async ({ data }: { data: { accountId: string; name?: string; ownerId: string; identifiers: { create: { value: string }[] } } }) => {
        if (data.identifiers.create.some((c) => identifiers.some((i) => i.accountId === data.accountId && i.value === c.value))) throw Object.assign(new Error('Unique'), { code: 'P2002' });
        const id = `new-${++n}`;
        people.push({ id, accountId: data.accountId, ownerId: data.ownerId, name: data.name });
        for (const i of data.identifiers.create) identifiers.push({ accountId: data.accountId, value: i.value, personId: id });
        return { id };
      }),
    },
    $transaction: vi.fn(async (fn: (tx: unknown) => Promise<void>) => {
      const snapshot = { people: [...people], identifiers: [...identifiers] };
      try {
        await fn(prisma);
      } catch (e) {
        people.splice(0, people.length, ...snapshot.people);
        identifiers.splice(0, identifiers.length, ...snapshot.identifiers);
        throw e;
      }
    }),
    personTag: {
      createMany: vi.fn(async ({ data }: { data: { personId: string; tagId: string; accountId: string }[] }) => {
        for (const d of data) if (!tags.some((t) => t.personId === d.personId && t.tagId === d.tagId)) tags.push(d);
        return { count: data.length };
      }),
    },
  };
  const events = { publish: vi.fn(async () => undefined), publishMany: vi.fn(async () => []) };
  const service = new IdentityService(prisma as never, events as never, {} as never, {} as never);
  return { service, prisma, people, identifiers, tags, events };
}

const OPTS = { ownerId: 'uploader', tagId: 'tag-1' };

describe('IdentityService.importContacts', () => {
  it('3 buenas, 1 sin teléfono y 1 repetida: 3 aceptadas y 2 rechazadas con su motivo', async () => {
    const { service } = setup();
    const { results } = await service.importContacts(
      'acc-1',
      [
        { phone: '3001112233', name: 'Ana' },
        { phone: '' },
        { phone: '+57 300 111 2233' }, // el mismo número escrito distinto
        { phone: '3002223344' },
        { phone: '300-333-4455' },
      ],
      OPTS,
    );
    expect(results.map((r) => [r.row, !!r.personId, r.reason])).toEqual([
      [1, true, undefined],
      [2, false, 'NO_PHONE'],
      [3, false, 'DUPLICATE'],
      [4, true, undefined],
      [5, true, undefined],
    ]);
  });

  it('un teléfono inválido sale NOT_LOADED', async () => {
    const { service } = setup();
    const { results } = await service.importContacts('acc-1', [{ phone: 'abc' }, { phone: '123' }, { phone: null }, { phone: '   ' }], OPTS);
    expect(results.map((r) => r.reason)).toEqual(['NOT_LOADED', 'NOT_LOADED', 'NO_PHONE', 'NO_PHONE']);
  });

  it('el nuevo queda a nombre de quien sube y el existente conserva su responsable, sin duplicar', async () => {
    const { service, people, identifiers } = setup([{ phone: '573001112233', ownerId: 'otro-responsable' }]);
    const { results } = await service.importContacts('acc-1', [{ phone: '300 111 2233' }, { phone: '3009998877', name: 'Nuevo' }], OPTS);
    expect(results[0]).toMatchObject({ personId: 'seed-1', created: false });
    expect(results[1]).toMatchObject({ created: true });
    expect(people.find((p) => p.id === 'seed-1')!.ownerId).toBe('otro-responsable');
    expect(people.find((p) => p.id === results[1].personId)).toMatchObject({ ownerId: 'uploader', name: 'Nuevo' });
    expect(people).toHaveLength(2);
    expect(identifiers.filter((i) => i.value === '573001112233')).toHaveLength(1);
  });

  it('todos los aceptados, nuevos y existentes, reciben la etiqueta de la carga', async () => {
    const { service, tags } = setup([{ phone: '573001112233', ownerId: null }]);
    const { results } = await service.importContacts('acc-1', [{ phone: '3001112233' }, { phone: '3005556677' }, { phone: 'x' }], OPTS);
    const accepted = results.filter((r) => r.personId).map((r) => r.personId);
    expect(accepted).toHaveLength(2);
    expect(tags.map((t) => t.personId).toSorted((a, b) => a.localeCompare(b))).toEqual(accepted.toSorted((a, b) => a!.localeCompare(b!)));
    expect(tags.every((t) => t.tagId === 'tag-1' && t.accountId === 'acc-1')).toBe(true);
  });

  it('un asesor no puede cargar un contacto que no ve: sale NOT_LOADED, igual que un teléfono inválido, y no se toca', async () => {
    const { service, tags, people } = setup([
      { phone: '573001112233', ownerId: 'otro-asesor' },
      { phone: '573004445566', ownerId: null },
      { phone: '573007778899', ownerId: 'asesor' },
    ]);
    const { results } = await service.importContacts('acc-1', [{ phone: '3001112233' }, { phone: 'abc' }, { phone: '3004445566' }, { phone: '3007778899' }], { ...OPTS, ownerId: 'asesor', restrictOwnerId: 'asesor' });
    expect(results[0]).toEqual({ row: 1, created: false, reason: 'NOT_LOADED' });
    expect(results[1]).toEqual({ row: 2, created: false, reason: 'NOT_LOADED' });
    expect(results[2]).toEqual({ row: 3, created: false, reason: 'NOT_LOADED' }); // sin responsable: el asesor tampoco lo ve
    expect(results[3]).toMatchObject({ personId: 'seed-3', created: false });
    expect(tags.map((t) => t.personId)).toEqual(['seed-3']);
    expect(people.find((p) => p.id === 'seed-1')!.ownerId).toBe('otro-asesor');
  });

  it('nada cruza entre cuentas: el teléfono de otra cuenta no cuenta como existente', async () => {
    const { service, people } = setup([{ phone: '573001112233', ownerId: 'x', accountId: 'acc-2' }]);
    const { results } = await service.importContacts('acc-1', [{ phone: '3001112233' }], OPTS);
    expect(results[0]).toMatchObject({ created: true });
    expect(people.filter((p) => p.accountId === 'acc-1')).toHaveLength(1);
  });

  it('confirmar dos veces no crea de más', async () => {
    const { service, people, tags } = setup();
    const rows = [{ phone: '3001112233' }, { phone: '3002223344' }];
    const first = await service.importContacts('acc-1', rows, OPTS);
    const second = await service.importContacts('acc-1', rows, OPTS);
    expect(people).toHaveLength(2);
    expect(tags).toHaveLength(2);
    expect(second.results.map((r) => r.personId)).toEqual(first.results.map((r) => r.personId));
    expect(second.results.every((r) => r.created === false)).toBe(true);
  });

  it('usa el número de fila que trae cada fila', async () => {
    const { service } = setup();
    const { results } = await service.importContacts('acc-1', [{ row: 7, phone: '3001112233' }, { row: 9, phone: '' }], OPTS);
    expect(results.map((r) => r.row)).toEqual([7, 9]);
  });

  it('una etiqueta que no es de la cuenta se rechaza antes de crear nada', async () => {
    const { service, people } = setup();
    await expect(service.importContacts('acc-1', [{ phone: '3001112233' }], { ...OPTS, tagId: 'tag-ajena' })).rejects.toThrow();
    expect(people).toHaveLength(0);
  });

  it('un contacto fusionado en otro se resuelve a la persona que quedó', async () => {
    // el identificador todavía apunta a la persona absorbida (seed-1); la que quedó es seed-2
    const s = setup([{ phone: '573001112233', ownerId: 'x', mergedIntoId: 'seed-2' }]);
    s.people.push({ id: 'seed-2', accountId: 'acc-1', ownerId: 'uploader', mergedIntoId: null });
    const { results } = await s.service.importContacts('acc-1', [{ phone: '3001112233' }], OPTS);
    expect(results[0]).toMatchObject({ personId: 'seed-2', created: false });
  });

  it('si otro proceso crea el mismo teléfono a la vez, no falla: usa a esa persona', async () => {
    const { service, prisma, people, identifiers } = setup();
    prisma.$transaction.mockImplementationOnce(async () => {
      people.push({ id: 'carrera', accountId: 'acc-1', ownerId: 'uploader' });
      identifiers.push({ accountId: 'acc-1', value: '573001112233', personId: 'carrera' });
      throw Object.assign(new Error('Unique'), { code: 'P2002' });
    });
    const { results } = await service.importContacts('acc-1', [{ phone: '3001112233' }, { phone: '3002223344' }], OPTS);
    expect(results[0]).toMatchObject({ personId: 'carrera', created: false });
    expect(results[1]).toMatchObject({ created: true });
    expect(people.filter((p) => p.accountId === 'acc-1')).toHaveLength(2);
  });

  it('1 000 filas nuevas: pocas consultas (por lotes, no por fila) y un solo evento por lote', async () => {
    const { service, prisma, events } = setup();
    const rows = Array.from({ length: 1000 }, (_, i) => ({ phone: `3${String(100000000 + i)}`, name: `P${i}` }));
    const { results } = await service.importContacts('acc-1', rows, OPTS);
    expect(results.every((r) => r.created && r.personId)).toBe(true);
    expect(prisma.person.create).not.toHaveBeenCalled();
    expect(prisma.person.createMany.mock.calls.length).toBeLessThanOrEqual(2);
    expect(prisma.personIdentifier.findMany.mock.calls.length).toBeLessThanOrEqual(2);
    expect(events.publish).not.toHaveBeenCalled();
    expect(events.publishMany).toHaveBeenCalledTimes(1);
    expect((events.publishMany.mock.calls[0] as unknown as [string, string, unknown[]])[2]).toHaveLength(1000);
  });

  it('no emite lead.tagged por cada persona (una carga no debe lanzar automatizaciones por fila)', async () => {
    const { service, events } = setup();
    await service.importContacts('acc-1', [{ phone: '3001112233' }], OPTS);
    const types = [...events.publish.mock.calls, ...events.publishMany.mock.calls].map((c) => (c as unknown as [string, string])[1]);
    expect(types).toEqual(['contact.created']);
  });

  it('sigue la cadena de fusiones hasta la persona que quedó', async () => {
    const s = setup([{ phone: '573001112233', ownerId: 'x', mergedIntoId: 'hop-1' }]);
    s.people.push({ id: 'hop-1', accountId: 'acc-1', ownerId: 'x', mergedIntoId: 'hop-2' });
    s.people.push({ id: 'hop-2', accountId: 'acc-1', ownerId: 'uploader', mergedIntoId: null });
    const { results } = await s.service.importContacts('acc-1', [{ phone: '3001112233' }], OPTS);
    expect(results[0]).toMatchObject({ personId: 'hop-2', created: false });
  });

  it('una cadena de fusiones que no termina (o es demasiado larga) no se carga y no se cuelga', async () => {
    const s = setup([{ phone: '573001112233', ownerId: 'x', mergedIntoId: 'a' }]);
    s.people.push({ id: 'a', accountId: 'acc-1', ownerId: 'x', mergedIntoId: 'b' }, { id: 'b', accountId: 'acc-1', ownerId: 'x', mergedIntoId: 'a' });
    const { results } = await s.service.importContacts('acc-1', [{ phone: '3001112233' }], OPTS);
    expect(results[0]).toEqual({ row: 1, created: false, reason: 'NOT_LOADED' });
  });

  it('teléfonos mal leídos: 3001234567.0 casa con el contacto 573001234567; con letras es NOT_LOADED; repetido tras limpiar es DUPLICATE', async () => {
    const { service, people } = setup([{ phone: '573001234567', ownerId: 'otro' }]);
    const { results } = await service.importContacts(
      'acc-1',
      [{ phone: '3001234567.0' }, { phone: '300 123 4567 ext 12' }, { phone: '3.001234567E9' }, { phone: '+57 300 123 4567' }, { phone: '3001234567.5' }],
      OPTS,
    );
    expect(results.map((r) => [r.personId, r.reason])).toEqual([['seed-1', undefined], [undefined, 'NOT_LOADED'], [undefined, 'DUPLICATE'], [undefined, 'DUPLICATE'], [undefined, 'NOT_LOADED']]);
    expect(people).toHaveLength(1);
  });
});
