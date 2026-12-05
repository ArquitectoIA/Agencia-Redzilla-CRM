import { TenantContext } from '../../common/context/tenant-context.js';
import { TemplatesService } from './templates.service.js';

type Row = Record<string, unknown> & { id: string; accountId: string; wabaId: string; name: string; language: string; status: string };

const row = (over: Partial<Row> = {}): Row => ({
  id: 't1', accountId: 'acc', wabaId: 'waba-1', name: 'aviso', language: 'es', category: 'UTILITY', status: 'APPROVED',
  body: 'Hola {{1}}', components: [{ type: 'BODY', text: 'Hola {{1}}' }], parameterFormat: 'POSITIONAL', ...over,
});
const remote = (name: string, over: Record<string, unknown> = {}) => ({ name, language: 'es', status: 'APPROVED', category: 'UTILITY', parameterFormat: 'POSITIONAL', components: [{ type: 'BODY', text: `Texto ${name}` }], ...over });

function setup(options: { rows?: Row[]; accounts?: { wabaId: string | null; channels: { id: string; name: string }[] }[]; fetch?: ReturnType<typeof vi.fn>; scope?: object; channel?: object | null } = {}) {
  const rows = options.rows ?? [];
  const messageTemplate = {
    findMany: vi.fn().mockImplementation(({ where }) => Promise.resolve(rows.filter((r) => r.accountId === where.accountId && (where.wabaId === undefined || r.wabaId === where.wabaId) && (where.status === undefined || r.status === where.status)))),
    findFirst: vi.fn().mockImplementation(({ where }) => Promise.resolve(rows.find((r) => r.accountId === where.accountId && r.wabaId === where.wabaId && (where.id === undefined || r.id === where.id) && (where.name === undefined || r.name === where.name) && (where.language === undefined || r.language === where.language)) ?? null)),
    upsert: vi.fn().mockImplementation(({ create }) => Promise.resolve({ id: `id-${create.name}`, ...create })),
    deleteMany: vi.fn().mockResolvedValue({ count: 0 }),
  };
  const channels = {
    whatsappAccounts: vi.fn().mockResolvedValue(options.accounts ?? [{ wabaId: 'waba-1', channels: [{ id: 'ch1', name: 'Ventas' }] }]),
    fetchTemplates: options.fetch ?? vi.fn().mockResolvedValue([]),
    templateRejection: vi.fn().mockResolvedValue('INVALID_FORMAT'),
    uploadMedia: vi.fn().mockResolvedValue('MEDIA-1'),
    findById: vi.fn().mockResolvedValue(options.channel === undefined ? { id: 'ch1' } : options.channel),
    templateScope: vi.fn().mockReturnValue(options.scope ?? { kind: 'waba', wabaId: 'waba-1' }),
  };
  const service = new TemplatesService({ messageTemplate } as never, channels as never);
  return { service, messageTemplate, channels };
}
const asOwner = <T>(fn: () => Promise<T>) => TenantContext.run({ userId: 'u', accountId: 'acc', role: 'OWNER', isPlatformAdmin: false }, fn);

describe('TemplatesService.sync', () => {
  it('guarda lo que Meta devuelve y borra de esa cuenta lo que ya no viene', async () => {
    const { service, messageTemplate } = setup({ fetch: vi.fn().mockResolvedValue([remote('a'), remote('b', { status: 'PAUSED', category: 'MARKETING' }), remote('c', { status: 'IN_APPEAL' }), remote('d', { status: 'DELETED' })]) });
    const result = await asOwner(() => service.sync());
    expect(result.accounts).toEqual([{ wabaId: 'waba-1', channels: ['Ventas'], ok: true, count: 3 }]);
    expect(messageTemplate.upsert.mock.calls.map((c) => [c[0].create.name, c[0].create.status, c[0].create.accountId, c[0].create.wabaId])).toEqual([
      ['a', 'APPROVED', 'acc', 'waba-1'], ['b', 'PAUSED', 'acc', 'waba-1'], ['c', 'OTHER', 'acc', 'waba-1'],
    ]);
    expect(messageTemplate.deleteMany).toHaveBeenCalledWith({ where: { accountId: 'acc', wabaId: 'waba-1', id: { notIn: ['id-a', 'id-b', 'id-c'] } } });
    expect(messageTemplate.deleteMany).toHaveBeenCalledWith({ where: { accountId: 'acc', wabaId: { notIn: ['', 'waba-1'] } } });
  });

  it('la cuenta que falla conserva su lista y las demás se actualizan', async () => {
    const fetch = vi.fn().mockRejectedValueOnce(new Error('Meta no respondió')).mockResolvedValueOnce([remote('a')]);
    const { service, messageTemplate } = setup({ fetch, accounts: [{ wabaId: 'waba-1', channels: [{ id: 'ch1', name: 'Ventas' }] }, { wabaId: 'waba-2', channels: [{ id: 'ch2', name: 'Soporte' }] }] });
    const result = await asOwner(() => service.sync());
    expect(result.accounts[0]).toMatchObject({ ok: false, error: 'Meta no respondió' });
    expect(result.accounts[1]).toMatchObject({ ok: true, count: 1 });
    expect(messageTemplate.deleteMany.mock.calls.some((c) => c[0].where.wabaId === 'waba-1')).toBe(false);
  });

  it('guarda categoría, estado, estructura y formato, también al actualizar una que ya existía', async () => {
    const components = [{ type: 'HEADER', format: 'IMAGE' }, { type: 'BODY', text: 'Hola {{nombre}}' }];
    const statuses = ['REJECTED', 'PENDING', 'DISABLED', 'PAUSED'];
    const fetch = vi.fn().mockResolvedValue([remote('a', { category: 'MARKETING', parameterFormat: 'NAMED', components }), remote('b', { category: 'AUTHENTICATION' }), ...statuses.map((s) => remote(s, { status: s }))]);
    const { service, messageTemplate } = setup({ fetch });
    await asOwner(() => service.sync());
    const [a, b, ...rest] = messageTemplate.upsert.mock.calls.map((c) => c[0]);
    const data = { category: 'MARKETING', status: 'APPROVED', body: 'Hola {{nombre}}', components, parameterFormat: 'NAMED' };
    expect(a.create).toMatchObject(data);
    expect(a.update).toEqual({ ...data, metaId: undefined, rejectedReason: null });
    expect(b.create.category).toBe('AUTHENTICATION');
    expect(rest.map((c) => c.update.status)).toEqual(statuses);
  });

  it('al purgar cuentas sin número conserva la que falló', async () => {
    const fetch = vi.fn().mockRejectedValueOnce(new Error('Meta no respondió')).mockResolvedValueOnce([remote('a')]);
    const { service, messageTemplate } = setup({ fetch, accounts: [{ wabaId: 'waba-1', channels: [{ id: 'ch1', name: 'Ventas' }] }, { wabaId: 'waba-2', channels: [{ id: 'ch2', name: 'Soporte' }] }] });
    await asOwner(() => service.sync());
    expect(messageTemplate.deleteMany).toHaveBeenCalledWith({ where: { accountId: 'acc', wabaId: { notIn: ['', 'waba-1', 'waba-2'] } } });
  });

  it('si algún número no tiene WABA no purga, aunque otros se actualicen', async () => {
    const { service, messageTemplate } = setup({ accounts: [{ wabaId: 'waba-1', channels: [{ id: 'ch1', name: 'Ventas' }] }, { wabaId: null, channels: [{ id: 'ch2', name: 'Soporte' }] }] });
    await asOwner(() => service.sync());
    expect(messageTemplate.deleteMany.mock.calls.every((c) => c[0].where.wabaId === 'waba-1')).toBe(true);
  });

  it('si el token de un número falla prueba con otro de la misma cuenta', async () => {
    const fetch = vi.fn().mockRejectedValueOnce(new Error('token')).mockResolvedValueOnce([remote('a')]);
    const { service } = setup({ fetch, accounts: [{ wabaId: 'waba-1', channels: [{ id: 'ch1', name: 'Ventas' }, { id: 'ch2', name: 'Soporte' }] }] });
    expect((await asOwner(() => service.sync())).accounts[0]).toMatchObject({ ok: true, count: 1 });
  });

  it('un número sin WABA se informa y no se purga nada ajeno', async () => {
    const { service, messageTemplate, channels } = setup({ accounts: [{ wabaId: null, channels: [{ id: 'ch1', name: 'Ventas' }] }] });
    const result = await asOwner(() => service.sync());
    expect(result.accounts[0]).toMatchObject({ ok: false, error: expect.stringContaining('WABA') });
    expect(channels.fetchTemplates).not.toHaveBeenCalled();
    expect(messageTemplate.deleteMany).not.toHaveBeenCalled();
  });
});

describe('TemplatesService: lista y envío', () => {
  it('lista solo las de la empresa, con su estructura y la cuenta a la que pertenecen', async () => {
    const { service } = setup({ rows: [row(), row({ id: 'ajena', accountId: 'otra' })] });
    const list = await asOwner(() => service.list());
    expect(list.map((t) => t.id)).toEqual(['t1']);
    expect(list[0]).toMatchObject({ channels: ['Ventas'], structure: { slots: [{ key: 'body.1' }] } });
  });

  it('a una conversación solo le ofrece las aprobadas y admitidas de su cuenta; la que lleva archivo sin fijar también, para elegirlo al enviar', async () => {
    const { service } = setup({ rows: [row(), row({ id: 't2', status: 'PENDING' }), row({ id: 't3', wabaId: 'waba-2' }), row({ id: 't4', components: [{ type: 'HEADER', format: 'IMAGE' }, { type: 'BODY', text: 'x' }] }), row({ id: 't5', components: [{ type: 'HEADER', format: 'LOCATION' }, { type: 'BODY', text: 'x' }] })] });
    const offered = await service.sendable('acc', 'ch1');
    expect(offered.map((t) => t.id)).toEqual(['t1', 't4']);
    expect(offered[1]!.structure).toMatchObject({ headerMedia: 'IMAGE', needsMedia: true });
  });

  it('en un canal simulado ofrece las locales y en uno sin cuenta ninguna', async () => {
    const rows = [row(), row({ id: 'local', wabaId: '', components: null })];
    expect((await setup({ rows, scope: { kind: 'local' } }).service.sendable('acc', 'ch1')).map((t) => t.id)).toEqual(['local']);
    expect(await setup({ rows, scope: { kind: 'none' } }).service.sendable('acc', 'ch1')).toEqual([]);
  });

  it('prepara el envío con idioma, componentes y texto final', async () => {
    const { service } = setup({ rows: [row({ language: 'en_US' })] });
    expect(await service.prepare('acc', 'ch1', { id: 't1' }, () => ({ 'body.1': 'Ana' }))).toEqual({
      ok: true, name: 'aviso', language: 'en_US', body: 'Hola Ana', buttons: [], components: [{ type: 'body', parameters: [{ type: 'text', text: 'Ana' }] }],
    });
  });

  it('prepara también los nombres de los botones, para mostrarlos en el chat', async () => {
    const components = [{ type: 'BODY', text: 'Hola {{1}}' }, { type: 'BUTTONS', buttons: [{ type: 'QUICK_REPLY', text: 'Recibido' }, { type: 'URL', text: 'Ver pedido', url: 'https://example.com' }] }];
    const { service } = setup({ rows: [row({ components })] });
    expect(await service.prepare('acc', 'ch1', { id: 't1' }, () => ({ 'body.1': 'Ana' }))).toMatchObject({ ok: true, buttons: ['Recibido', 'Ver pedido'] });
  });

  it.each([
    ['no aprobada', [row({ status: 'PAUSED' })], {}, /aprobada/],
    ['no admitida', [row({ category: 'AUTHENTICATION' })], {}, /disponible/],
    ['de otra cuenta de WhatsApp', [row({ wabaId: 'waba-2' })], {}, /no existe/i],
    ['de otra empresa', [row({ accountId: 'otra' })], {}, /no existe/i],
    ['con huecos sin llenar', [row()], {}, /completar/i],
  ])('no prepara una plantilla %s', async (_n, rows, values, reason) => {
    const { service } = setup({ rows });
    expect(await service.prepare('acc', 'ch1', { id: 't1' }, () => values)).toEqual({ ok: false, reason: expect.stringMatching(reason) });
  });

  const languages = () => [row({ id: 'otra', name: 'otro' }), row(), row({ id: 't2', language: 'en_US', body: 'Hi {{1}}', components: [{ type: 'BODY', text: 'Hi {{1}}' }] })];

  it('buscada por nombre e idioma prepara justo esa', async () => {
    const { service } = setup({ rows: languages() });
    expect(await service.prepare('acc', 'ch1', { name: 'aviso', language: 'en_US' }, () => ({ 'body.1': 'Ana' }))).toMatchObject({ ok: true, name: 'aviso', language: 'en_US', body: 'Hi Ana' });
  });

  it('buscada solo por nombre vale si hay un único idioma que se pueda enviar', async () => {
    const { service } = setup({ rows: [row(), row({ id: 't2', language: 'en_US', status: 'PENDING' })] });
    expect(await service.prepare('acc', 'ch1', { name: 'aviso' }, () => ({ 'body.1': 'Ana' }))).toMatchObject({ ok: true, language: 'es' });
  });

  it('con huecos con nombre el envío lleva parameter_name', async () => {
    const { service } = setup({ rows: [row({ parameterFormat: 'NAMED', components: [{ type: 'BODY', text: 'Hola {{nombre}}' }] })] });
    expect(await service.prepare('acc', 'ch1', { id: 't1' }, () => ({ 'body.nombre': 'Ana' }))).toMatchObject({ components: [{ type: 'body', parameters: [{ type: 'text', parameter_name: 'nombre', text: 'Ana' }] }] });
  });

  it('buscada por nombre con varios idiomas pide elegir', async () => {
    const { service } = setup({ rows: [row(), row({ id: 't2', language: 'en_US' })] });
    expect(await service.prepare('acc', 'ch1', { name: 'aviso' }, () => ({ 'body.1': 'Ana' }))).toEqual({ ok: false, reason: expect.stringMatching(/idioma/) });
  });
});

describe('TemplatesService.prepare con un archivo que ya está en WhatsApp (difusiones)', () => {
  const conImagen = () => row({ components: [{ type: 'HEADER', format: 'IMAGE' }, { type: 'BODY', text: 'Hola {{1}}' }] });
  const subido = { kind: 'IMAGE' as const, mimeType: 'image/png', fileName: 'promo.png', providerMediaId: 'MEDIA-YA-SUBIDO' };

  it('usa el identificador recibido y no sube nada otra vez', async () => {
    const { service, channels } = setup({ rows: [conImagen()] });
    const r = await service.prepare('acc', 'ch1', { id: 't1' }, () => ({ 'body.1': 'Ana' }), undefined, subido);
    expect(r).toMatchObject({ ok: true, media: subido, components: expect.arrayContaining([{ type: 'header', parameters: [{ type: 'image', image: { id: 'MEDIA-YA-SUBIDO' } }] }]) });
    expect(channels.uploadMedia).not.toHaveBeenCalled();
  });

  it('una plantilla que no lleva archivo lo rechaza', async () => {
    const { service, channels } = setup({ rows: [row()] });
    expect(await service.prepare('acc', 'ch1', { id: 't1' }, () => ({ 'body.1': 'Ana' }), undefined, subido)).toEqual({ ok: false, reason: expect.stringMatching(/no lleva archivo/) });
    expect(channels.uploadMedia).not.toHaveBeenCalled();
  });

  it('un archivo de otro tipo que el del encabezado se rechaza', async () => {
    const { service } = setup({ rows: [conImagen()] });
    expect(await service.prepare('acc', 'ch1', { id: 't1' }, () => ({ 'body.1': 'Ana' }), undefined, { ...subido, kind: 'DOCUMENT' })).toEqual({ ok: false, reason: expect.stringMatching(/tipo/) });
  });

  it('sin archivo, una plantilla que lo pide sigue pidiéndolo', async () => {
    const { service } = setup({ rows: [conImagen()] });
    expect(await service.prepare('acc', 'ch1', { id: 't1' }, () => ({ 'body.1': 'Ana' }))).toEqual({ ok: false, reason: expect.stringMatching(/archivo/) });
  });
});
