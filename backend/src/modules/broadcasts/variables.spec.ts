import { BODY_TEXT_MAX, HEADER_TEXT_MAX, VariablesService, resolveValues } from './variables.service.js';
import type { Variables } from './definition.schema.js';

/**
 * Valores de cada hueco por persona (T08: M7, M9; R26), sin base de datos. Aislamiento por cuenta y lectura por
 * lotes: se afirma por las llamadas que se hacen a identidad y a las filas de la carga.
 */
const fields: Variables = { 'body.1': { kind: 'FIELD', field: 'firstName', fallback: 'cliente' } };

describe('resolveValues: reserva limpia y largo por tipo de hueco', () => {
  it('la reserva se limpia igual que los demás valores (saltos de línea y espacios seguidos)', () => {
    const v: Variables = { 'body.1': { kind: 'FIELD', field: 'firstName', fallback: 'estimado\n  cliente\t' } };
    expect(resolveValues(v, { name: null, firstName: null })).toEqual({ 'body.1': 'estimado cliente' });
    const c: Variables = { 'body.1': { kind: 'COLUMN', column: 'x', fallback: 'a \n\n b' } };
    expect(resolveValues(c, undefined, {})).toEqual({ 'body.1': 'a b' });
  });

  it('un dato de contacto o de columna que pasa el límite del hueco se cambia por la reserva; en cabecera el límite es menor', () => {
    const header: Variables = { 'header.t': { kind: 'FIELD', field: 'name', fallback: 'cliente' } };
    expect(resolveValues(header, { name: 'x'.repeat(HEADER_TEXT_MAX), firstName: null })).toEqual({ 'header.t': 'x'.repeat(HEADER_TEXT_MAX) });
    expect(resolveValues(header, { name: 'x'.repeat(HEADER_TEXT_MAX + 1), firstName: null })).toEqual({ 'header.t': 'cliente' });
    const body: Variables = { 'body.1': { kind: 'COLUMN', column: 'nota', fallback: 'ver detalle' } };
    expect(resolveValues(body, undefined, { nota: 'y'.repeat(HEADER_TEXT_MAX + 1) })).toEqual({ 'body.1': 'y'.repeat(HEADER_TEXT_MAX + 1) });
    expect(resolveValues(body, undefined, { nota: 'y'.repeat(BODY_TEXT_MAX + 1) })).toEqual({ 'body.1': 'ver detalle' });
  });

  it('si ni la reserva cabe, se recorta en vez de dejar a la persona sin mensaje', () => {
    const v: Variables = { 'header.t': { kind: 'COLUMN', column: 'c', fallback: 'r'.repeat(HEADER_TEXT_MAX + 20) } };
    const out = resolveValues(v, undefined, { c: 'z'.repeat(HEADER_TEXT_MAX + 5) });
    expect(out['header.t']).toBe('r'.repeat(HEADER_TEXT_MAX));
  });

  it('al recortar no parte un emoji por la mitad: 1 023 letras y un emoji con tope de 1 024 dejan solo las letras', () => {
    expect(BODY_TEXT_MAX).toBe(1024);
    const v: Variables = { 'body.1': { kind: 'COLUMN', column: 'c', fallback: `${'a'.repeat(1023)}😀` } };
    const out = resolveValues(v, undefined, { c: 'z'.repeat(BODY_TEXT_MAX + 5) })['body.1'];
    expect(out).toBe('a'.repeat(1023));
    expect(out.length).toBeLessThanOrEqual(BODY_TEXT_MAX);
    // Ningún par sustituto suelto (un emoji partido): el texto es válido de punta a punta.
    expect(out.isWellFormed()).toBe(true);
    // Con espacio de sobra el emoji se conserva entero.
    const cabe: Variables = { 'body.1': { kind: 'COLUMN', column: 'c', fallback: `${'a'.repeat(1022)}😀` } };
    expect(resolveValues(cabe, undefined, { c: 'z'.repeat(BODY_TEXT_MAX + 5) })['body.1']).toBe(`${'a'.repeat(1022)}😀`);
  });
});

describe('resolveValues (una persona)', () => {
  it('«Ana» recibe «Ana»', () => {
    expect(resolveValues(fields, { name: 'Ana Pérez', firstName: 'Ana' })).toEqual({ 'body.1': 'Ana' });
  });

  it('sin nombre recibe «cliente»; vacío o solo espacios también', () => {
    expect(resolveValues(fields, { name: null, firstName: null })).toEqual({ 'body.1': 'cliente' });
    expect(resolveValues(fields, { name: '  ', firstName: '   ' })).toEqual({ 'body.1': 'cliente' });
    expect(resolveValues(fields, undefined)).toEqual({ 'body.1': 'cliente' });
  });

  it('sin primer nombre usa la primera palabra del nombre; «name» da el nombre completo', () => {
    expect(resolveValues(fields, { name: 'Ana Pérez', firstName: null })).toEqual({ 'body.1': 'Ana' });
    expect(resolveValues({ 'body.1': { kind: 'FIELD', field: 'name', fallback: 'cliente' } }, { name: ' Ana  Pérez ', firstName: 'Ana' })).toEqual({ 'body.1': 'Ana Pérez' });
  });

  it('el texto fijo es igual para todos, incluso para quien no tiene datos', () => {
    const v: Variables = { 'body.1': { kind: 'TEXT', text: 'Oferta de junio' } };
    expect(resolveValues(v, { name: 'Ana', firstName: 'Ana' })).toEqual({ 'body.1': 'Oferta de junio' });
    expect(resolveValues(v, undefined)).toEqual({ 'body.1': 'Oferta de junio' });
  });

  it('hueco de cabecera y de cuerpo en la misma plantilla', () => {
    const v: Variables = {
      'header.titulo': { kind: 'TEXT', text: 'Hola' },
      'body.nombre': { kind: 'FIELD', field: 'firstName', fallback: 'cliente' },
    };
    expect(resolveValues(v, { name: 'Ana', firstName: 'Ana' })).toEqual({ 'header.titulo': 'Hola', 'body.nombre': 'Ana' });
    expect(resolveValues(v, { name: null, firstName: null })).toEqual({ 'header.titulo': 'Hola', 'body.nombre': 'cliente' });
  });

  it('columna del archivo: el valor de su fila, y la reserva si la celda está vacía o no hay fila (R26)', () => {
    const v: Variables = { 'body.1': { kind: 'COLUMN', column: 'saldo', fallback: 'tu saldo' } };
    expect(resolveValues(v, undefined, { saldo: '120.000' })).toEqual({ 'body.1': '120.000' });
    expect(resolveValues(v, undefined, { saldo: '  ' })).toEqual({ 'body.1': 'tu saldo' });
    expect(resolveValues(v, undefined, {})).toEqual({ 'body.1': 'tu saldo' });
    expect(resolveValues(v, undefined, undefined)).toEqual({ 'body.1': 'tu saldo' });
  });

  it('Meta no admite saltos de línea, tabulaciones ni muchos espacios seguidos en un hueco: se reducen a un espacio', () => {
    const v: Variables = { 'body.1': { kind: 'COLUMN', column: 'nota', fallback: 'x' } };
    expect(resolveValues(v, undefined, { nota: 'uno\ndos\t\ttres      cuatro' })).toEqual({ 'body.1': 'uno dos tres cuatro' });
  });
});

interface ImportRow {
  accountId: string;
  importId: string;
  personId: string | null;
  rowNumber: number;
  /** Los valores por posición, en el orden de `COLS` (así los guarda la carga). */
  data: string[];
}
const COLS = ['saldo', 'nombre', '__proto__'];

/** El doble de las filas de carga respeta `where` completo (cuenta, carga, personas) y `orderBy`, como la base. */
function setup(stored: ImportRow[] = []) {
  const people = new Map([
    ['p1', { name: 'Ana Pérez', firstName: 'Ana' }],
    ['p2', { name: null, firstName: null }],
    ['p3', { name: 'Luis', firstName: null }],
  ]);
  const identity = {
    fieldsFor: vi.fn(async (_acc: string, ids: string[]) => ids.filter((id) => people.has(id)).map((id) => ({ personId: id, ...people.get(id)! }))),
  };
  const prisma = {
    contactImport: { findFirst: vi.fn(async (args: { where: { id: string; accountId: string } }) => (args.where.id === 'imp-1' && args.where.accountId === 'acc-1' ? { columns: COLS } : null)) },
    contactImportRow: {
      findMany: vi.fn(async (args: { where: { accountId: string; importId: string; personId: { in: string[] } }; orderBy?: { rowNumber: 'asc' | 'desc' } }) => {
        const found = stored.filter((r) => r.accountId === args.where.accountId && r.importId === args.where.importId && r.personId && args.where.personId.in.includes(r.personId));
        const dir = args.orderBy?.rowNumber === 'desc' ? -1 : 1;
        return found.toSorted((x, y) => dir * (x.rowNumber - y.rowNumber)).map((r) => ({ personId: r.personId, data: r.data }));
      }),
    },
  };
  return { service: new VariablesService(prisma as never, identity as never), identity, prisma };
}

const row = (personId: string, data: Record<string, string>, over: Partial<ImportRow> = {}): ImportRow => ({ accountId: 'acc-1', importId: 'imp-1', personId, rowNumber: 1, data: COLS.map((c) => (Object.hasOwn(data, c) ? data[c] : '')), ...over });

describe('VariablesService', () => {
  const col: Variables = { 'body.1': { kind: 'COLUMN', column: 'saldo', fallback: 'tu saldo' } };

  it('con filas repetidas de la misma persona gana la primera del archivo', async () => {
    const { service } = setup([row('p1', { saldo: 'tercera' }, { rowNumber: 9 }), row('p1', { saldo: 'primera' }, { rowNumber: 2 }), row('p1', { saldo: 'segunda' }, { rowNumber: 5 })]);
    expect((await service.resolveBatch('acc-1', col, ['p1'], 'imp-1')).get('p1')).toEqual({ 'body.1': 'primera' });
  });

  it('las filas de otra cuenta o de otra carga no se ven', async () => {
    const { service } = setup([row('p1', { saldo: 'ajena' }, { accountId: 'acc-2' }), row('p1', { saldo: 'otra carga' }, { importId: 'imp-9' })]);
    expect((await service.resolveBatch('acc-1', col, ['p1'], 'imp-1')).get('p1')).toEqual({ 'body.1': 'tu saldo' });
  });

  it('resuelve por persona: «Ana» recibe «Ana», sin nombre recibe «cliente», quien no existe también', async () => {
    const { service } = setup();
    const out = await service.resolveBatch('acc-1', fields, ['p1', 'p2', 'zz']);
    expect(out.get('p1')).toEqual({ 'body.1': 'Ana' });
    expect(out.get('p2')).toEqual({ 'body.1': 'cliente' });
    expect(out.get('zz')).toEqual({ 'body.1': 'cliente' });
  });

  it('un título de columna como «__proto__» es una columna más: no toca ningún prototipo', async () => {
    const { service } = setup([row('p1', { ['__proto__']: 'valor raro', saldo: '5' })]);
    const out = await service.resolveBatch('acc-1', { 'body.1': { kind: 'COLUMN', column: '__proto__', fallback: 'r' }, 'body.2': { kind: 'COLUMN', column: 'constructor', fallback: 'sin' } }, ['p1'], 'imp-1');
    expect(out.get('p1')).toEqual({ 'body.1': 'valor raro', 'body.2': 'sin' });
    expect(({} as Record<string, unknown>).constructor).toBe(Object);
  });

  it('una persona de la cuenta con columna: su fila; quien entra solo por filtro, la reserva (R26)', async () => {
    const { service, prisma } = setup([row('p1', { saldo: '500' })]);
    const v: Variables = { 'body.1': { kind: 'COLUMN', column: 'saldo', fallback: 'tu saldo' } };
    const out = await service.resolveBatch('acc-1', v, ['p1', 'p3'], 'imp-1');
    expect(out.get('p1')).toEqual({ 'body.1': '500' });
    expect(out.get('p3')).toEqual({ 'body.1': 'tu saldo' });
    const where = (prisma.contactImportRow.findMany.mock.calls[0] as unknown as [{ where: Record<string, unknown> }])[0].where;
    expect(where).toMatchObject({ accountId: 'acc-1', importId: 'imp-1' });
  });

  it('un hueco de columna sin archivo usa la reserva y no consulta filas', async () => {
    const { service, prisma } = setup();
    const out = await service.resolveBatch('acc-1', { 'body.1': { kind: 'COLUMN', column: 'saldo', fallback: 'r' } }, ['p1']);
    expect(out.get('p1')).toEqual({ 'body.1': 'r' });
    expect(prisma.contactImportRow.findMany).not.toHaveBeenCalled();
  });

  it('solo pide a la base lo que los huecos necesitan', async () => {
    const { service, identity, prisma } = setup();
    await service.resolveBatch('acc-1', { 'body.1': { kind: 'TEXT', text: 'fijo' } }, ['p1', 'p2'], 'imp-1');
    expect(identity.fieldsFor).not.toHaveBeenCalled();
    expect(prisma.contactImportRow.findMany).not.toHaveBeenCalled();
  });

  it('por lotes: 1 200 personas se piden en tandas de 500 con la cuenta de la difusión, sin traerlas todas a la vez', async () => {
    const { service, identity } = setup();
    const ids = Array.from({ length: 1200 }, (_, i) => `q${i}`);
    const sizes: number[] = [];
    let total = 0;
    for await (const batch of service.resolveAll('acc-1', fields, ids)) {
      sizes.push(batch.size);
      total += batch.size;
      expect(batch.get('q0') ?? batch.get('q500') ?? batch.get('q1000')).toEqual({ 'body.1': 'cliente' });
    }
    expect(sizes).toEqual([500, 500, 200]);
    expect(total).toBe(1200);
    expect(identity.fieldsFor).toHaveBeenCalledTimes(3);
    expect(identity.fieldsFor.mock.calls.every((c) => c[0] === 'acc-1' && c[1].length <= 500)).toBe(true);
  });
});
