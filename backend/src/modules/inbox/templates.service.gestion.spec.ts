import { TenantContext } from '../../common/context/tenant-context.js';
import { TemplatesService, withStructure } from './templates.service.js';

const channel = { id: 'ch1', name: 'Ventas' };
const imageTemplate = (over: Record<string, unknown> = {}) => ({
  id: 't1', accountId: 'acc', wabaId: 'waba-1', name: 'promo', language: 'es', category: 'MARKETING', status: 'APPROVED', body: 'Hola {{1}}, mira',
  components: [{ type: 'HEADER', format: 'IMAGE' }, { type: 'BODY', text: 'Hola {{1}}, mira' }], parameterFormat: 'POSITIONAL',
  media: { kind: 'IMAGE', mimeType: 'image/jpeg', fileName: 'promo.jpg', sizeBytes: 3 }, ...over,
});

function setup(options: { member?: object | null; template?: object | null; media?: Record<string, unknown> | null; remote?: object[] } = {}) {
  const prisma = {
    membership: { findFirst: vi.fn().mockResolvedValue(options.member ?? null) },
    messageTemplate: {
      findFirst: vi.fn().mockResolvedValue(options.template === undefined ? imageTemplate() : options.template),
      findMany: vi.fn().mockResolvedValue([]),
      upsert: vi.fn().mockImplementation(({ create }) => Promise.resolve({ id: `id-${create.name}`, ...create })),
      deleteMany: vi.fn().mockResolvedValue({ count: 0 }),
    },
    templateMedia: {
      findFirst: vi.fn().mockResolvedValue(options.media === undefined ? { id: 'm1', kind: 'IMAGE', mimeType: 'image/jpeg', fileName: 'promo.jpg', providerIds: {} } : options.media),
      findFirstOrThrow: vi.fn().mockResolvedValue({ data: Uint8Array.from([1, 2, 3]) }),
      update: vi.fn().mockResolvedValue({}),
    },
  };
  const channels = {
    whatsappAccounts: vi.fn().mockResolvedValue([{ wabaId: 'waba-1', channels: [channel] }]),
    fetchTemplates: vi.fn().mockResolvedValue(options.remote ?? []),
    templateRejection: vi.fn().mockResolvedValue('INVALID_FORMAT'),
    uploadMedia: vi.fn().mockResolvedValue('MEDIA-9'),
    findById: vi.fn().mockResolvedValue(channel),
    templateScope: vi.fn().mockReturnValue({ kind: 'waba', wabaId: 'waba-1' }),
  };
  return { service: new TemplatesService(prisma as never, channels as never), prisma, channels };
}
const as = <T>(role: string, fn: () => Promise<T>) => TenantContext.run({ userId: 'u1', accountId: 'acc', role: role as never, isPlatformAdmin: false }, fn);

describe('permiso para gestionar plantillas', () => {
  it.each(['OWNER', 'ADMIN'])('%s siempre puede, sin consultar', async (role) => {
    const { service, prisma } = setup();
    expect(await as(role, () => service.canManage())).toBe(true);
    expect(prisma.membership.findFirst).not.toHaveBeenCalled();
  });

  it.each(['ADVISOR', 'MANAGER'])('%s puede solo si se lo dieron, y se mira su ficha de esta empresa', async (role) => {
    const con = setup({ member: { canManageTemplates: true } });
    expect(await as(role, () => con.service.canManage())).toBe(true);
    expect(con.prisma.membership.findFirst).toHaveBeenCalledWith({ where: { accountId: 'acc', userId: 'u1', isActive: true }, select: { canManageTemplates: true } });
    expect(await as(role, () => setup({ member: { canManageTemplates: false } }).service.canManage())).toBe(false);
    expect(await as(role, () => setup({ member: null }).service.canManage())).toBe(false);
  });

  it('el observador nunca, aunque su ficha lo diga', async () => {
    expect(await as('VIEWER', () => setup({ member: { canManageTemplates: true } }).service.canManage())).toBe(false);
  });

  it('sin permiso no se actualiza desde Meta', async () => {
    const { service, channels } = setup({ member: { canManageTemplates: false } });
    await expect(as('ADVISOR', () => service.sync())).rejects.toThrow('No tienes permiso');
    expect(channels.fetchTemplates).not.toHaveBeenCalled();
  });

  it('con permiso, un asesor actualiza', async () => {
    const { service, channels } = setup({ member: { canManageTemplates: true } });
    await as('ADVISOR', () => service.sync());
    expect(channels.fetchTemplates).toHaveBeenCalled();
  });
});

describe('copia del archivo de otro tipo', () => {
  const row = (format: string) => ({ category: 'UTILITY', body: 'Mira', parameterFormat: 'POSITIONAL', components: [{ type: 'HEADER', format }, { type: 'BODY', text: 'Mira' }], media: { kind: 'IMAGE', mimeType: 'image/jpeg', fileName: 'a.jpg', sizeBytes: 3 } });

  it('si en Meta el encabezado pasó de imagen a video, la copia guardada no sirve: falta el archivo', () => {
    expect(withStructure(row('IMAGE') as never).structure.needsMedia).toBeUndefined();
    expect(withStructure(row('VIDEO') as never).structure).toMatchObject({ headerMedia: 'VIDEO', needsMedia: true, unsupported: 'Falta subir el archivo del encabezado' });
  });
});

describe('actualizar: identificador y motivo de rechazo', () => {
  it('si no puede consultar el motivo, conserva el que ya se conocía', async () => {
    const { service, prisma, channels } = setup({ remote: [{ name: 'b', language: 'es', status: 'REJECTED', category: 'UTILITY', parameterFormat: 'POSITIONAL', components: [{ type: 'BODY', text: 'x' }], id: 'meta-b' }] });
    channels.templateRejection.mockResolvedValue(null);
    await as('OWNER', () => service.sync());
    const update = prisma.messageTemplate.upsert.mock.calls[0]![0].update;
    expect('rejectedReason' in update && update.rejectedReason !== undefined).toBe(false);
  });

  const remote = (name: string, over: object = {}) => ({ name, language: 'es', status: 'APPROVED', category: 'UTILITY', parameterFormat: 'POSITIONAL', components: [{ type: 'BODY', text: 'x' }], id: `meta-${name}`, ...over });

  it('guarda el identificador de Meta y pide el motivo solo de las rechazadas', async () => {
    const { service, prisma, channels } = setup({ remote: [remote('a'), remote('b', { status: 'REJECTED' })] });
    await as('OWNER', () => service.sync());
    const [a, b] = prisma.messageTemplate.upsert.mock.calls.map((c) => c[0].update);
    expect(a).toMatchObject({ metaId: 'meta-a', rejectedReason: null });
    expect(b).toMatchObject({ metaId: 'meta-b', rejectedReason: 'INVALID_FORMAT' });
    expect(channels.templateRejection).toHaveBeenCalledTimes(1);
    expect(channels.templateRejection).toHaveBeenCalledWith(channel, 'meta-b');
  });

  it('pide como mucho 20 motivos por actualización', async () => {
    const { service, channels } = setup({ remote: Array.from({ length: 25 }, (_, i) => remote(`r${i}`, { status: 'REJECTED' })) });
    await as('OWNER', () => service.sync());
    expect(channels.templateRejection).toHaveBeenCalledTimes(20);
  });
});

describe('enviar una plantilla con archivo', () => {
  it('sube la copia guardada, recuerda el id por canal y arma el encabezado', async () => {
    const { service, prisma, channels } = setup();
    const prepared = await service.prepare('acc', 'ch1', { id: 't1' }, () => ({ 'body.1': 'Ana' }));
    expect(prepared).toMatchObject({
      ok: true,
      media: { kind: 'IMAGE', mimeType: 'image/jpeg', fileName: 'promo.jpg', providerMediaId: 'MEDIA-9' },
      components: [{ type: 'header', parameters: [{ type: 'image', image: { id: 'MEDIA-9' } }] }, { type: 'body', parameters: [{ type: 'text', text: 'Ana' }] }],
    });
    expect(prisma.templateMedia.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { accountId: 'acc', templateId: 't1' } }));
    expect(channels.uploadMedia).toHaveBeenCalledWith(channel, { data: Uint8Array.from([1, 2, 3]), mimeType: 'image/jpeg', fileName: 'promo.jpg' });
    expect(prisma.templateMedia.update).toHaveBeenCalledWith({ where: { id: 'm1' }, data: { providerIds: { ch1: { id: 'MEDIA-9', at: expect.any(String) } } } });
  });

  it('si WhatsApp ya la tiene y es reciente, no la vuelve a subir', async () => {
    const { service, channels } = setup({ media: { id: 'm1', kind: 'IMAGE', mimeType: 'image/jpeg', fileName: 'promo.jpg', providerIds: { ch1: { id: 'MEDIA-1', at: new Date(Date.now() - 86_400_000).toISOString() } } } });
    expect(await service.prepare('acc', 'ch1', { id: 't1' }, () => ({ 'body.1': 'Ana' }))).toMatchObject({ ok: true, media: { providerMediaId: 'MEDIA-1' } });
    expect(channels.uploadMedia).not.toHaveBeenCalled();
  });

  it.each([
    ['vieja (26 días)', { ch1: { id: 'MEDIA-1', at: new Date(Date.now() - 26 * 86_400_000).toISOString() } }],
    ['de otro número', { ch2: { id: 'MEDIA-2', at: new Date().toISOString() } }],
  ])('la sube otra vez si la que hay es %s', async (_n, providerIds) => {
    const { service, channels } = setup({ media: { id: 'm1', kind: 'IMAGE', mimeType: 'image/jpeg', fileName: 'promo.jpg', providerIds } });
    expect(await service.prepare('acc', 'ch1', { id: 't1' }, () => ({ 'body.1': 'Ana' }))).toMatchObject({ ok: true, media: { providerMediaId: 'MEDIA-9' } });
    expect(channels.uploadMedia).toHaveBeenCalledTimes(1);
  });

  it('sin copia guardada no se puede enviar ni se llama a WhatsApp', async () => {
    const { service, channels } = setup({ template: imageTemplate({ media: null }) });
    expect(await service.prepare('acc', 'ch1', { id: 't1' }, () => ({ 'body.1': 'Ana' }))).toEqual({ ok: false, reason: expect.stringContaining('Falta subir el archivo') });
    expect(channels.uploadMedia).not.toHaveBeenCalled();
  });

  it('si WhatsApp no recibe el archivo, se explica y no se envía', async () => {
    const { service, channels } = setup();
    channels.uploadMedia.mockRejectedValue(new Error('WhatsApp no recibió el archivo: muy grande'));
    expect(await service.prepare('acc', 'ch1', { id: 't1' }, () => ({ 'body.1': 'Ana' }))).toEqual({ ok: false, reason: 'No se pudo preparar el archivo de la plantilla: WhatsApp no recibió el archivo: muy grande' });
  });
});
