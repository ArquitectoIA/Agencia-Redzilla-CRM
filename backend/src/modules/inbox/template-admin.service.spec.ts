import { ForbiddenException } from '@nestjs/common';
import { TenantContext } from '../../common/context/tenant-context.js';
import type { TemplateDraft } from '../channels/template-draft.js';
import { MetaApiError } from '../channels/adapters/whatsapp-template-api.js';
import { TemplateAdminService } from './template-admin.service.js';

const jpg = { data: Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 1]), fileName: 'C:\\fotos\\promo navidad.jpg' };
const pdf = { data: new TextEncoder().encode('%PDF-1.7'), fileName: 'factura.pdf' };
const channel = { id: 'ch1', name: 'Ventas' };
const draft = (over: Partial<TemplateDraft> = {}): TemplateDraft => ({ category: 'MARKETING', body: 'Hola {{1}}, mira esto.', examples: ['Ana'], buttons: [], ...over });
const stored = (over: Record<string, unknown> = {}) => ({
  id: 't1', accountId: 'acc', wabaId: 'waba-1', name: 'promo', language: 'es', category: 'MARKETING', status: 'APPROVED', body: 'Hola', metaId: '987',
  components: [{ type: 'BODY', text: 'Hola' }], parameterFormat: 'POSITIONAL', ...over,
});

function setup(options: { canManage?: boolean; template?: Record<string, unknown> | null; existing?: object | null; storedMedia?: object | null; accounts?: object[]; automations?: object[]; reminders?: number } = {}) {
  const template = options.template === undefined ? stored() : options.template;
  const prisma = {
    messageTemplate: {
      // La búsqueda de duplicados lleva nombre; las demás, id.
      findFirst: vi.fn().mockImplementation(({ where }) => Promise.resolve(where.name ? (options.existing ?? null) : template && where.accountId === template.accountId ? template : null)),
      findFirstOrThrow: vi.fn().mockImplementation(() => Promise.resolve({ ...(template ?? stored()), media: null })),
      create: vi.fn().mockImplementation(({ data }) => Promise.resolve({ id: 'nuevo', ...data })),
      update: vi.fn().mockReturnValue('update'),
      deleteMany: vi.fn().mockResolvedValue({ count: 1 }),
    },
    templateMedia: {
      findFirst: vi.fn().mockResolvedValue(options.storedMedia ?? null),
      deleteMany: vi.fn().mockReturnValue('deleteMedia'),
      create: vi.fn().mockReturnValue('createMedia'),
    },
    automation: { findMany: vi.fn().mockResolvedValue(options.automations ?? []) },
    scheduledReminder: { count: vi.fn().mockResolvedValue(options.reminders ?? 0) },
    $transaction: vi.fn().mockResolvedValue([]),
  };
  const channels = {
    whatsappAccounts: vi.fn().mockResolvedValue(options.accounts ?? [{ wabaId: 'waba-1', channels: [channel] }, { wabaId: null, channels: [{ id: 'ch9', name: 'Sin cuenta' }] }]),
    createTemplate: vi.fn().mockResolvedValue({ id: '987', status: 'PENDING', category: 'MARKETING' }),
    editTemplate: vi.fn().mockResolvedValue(undefined),
    deleteTemplate: vi.fn().mockResolvedValue(undefined),
    uploadTemplateSample: vi.fn().mockResolvedValue('HANDLE-1'),
  };
  const templates = {
    canManage: vi.fn().mockResolvedValue(options.canManage ?? true),
    assertCanManage: vi.fn().mockImplementation(() => (options.canManage === false ? Promise.reject(new ForbiddenException('No tienes permiso')) : Promise.resolve())),
  };
  const audit = { log: vi.fn() };
  const service = new TemplateAdminService(prisma as never, channels as never, templates as never, audit as never);
  return { service, prisma, channels, audit };
}
const run = <T>(fn: () => Promise<T>) => TenantContext.run({ userId: 'u1', accountId: 'acc', role: 'ADVISOR', isPlatformAdmin: false }, fn);
const create = (s: TemplateAdminService, d: TemplateDraft, file?: typeof jpg, over: object = {}) => run(() => s.create({ wabaId: 'waba-1', name: 'promo', language: 'es', draft: d, ...over }, file));

describe('sin permiso', () => {
  it('no crea, edita, borra, sube archivo ni consulta el uso; y no llama a Meta', async () => {
    const { service, channels, prisma } = setup({ canManage: false });
    await expect(create(service, draft())).rejects.toThrow('No tienes permiso');
    await expect(run(() => service.update('t1', draft()))).rejects.toThrow('No tienes permiso');
    await expect(run(() => service.remove('t1'))).rejects.toThrow('No tienes permiso');
    await expect(run(() => service.setMedia('t1', jpg))).rejects.toThrow('No tienes permiso');
    await expect(run(() => service.removeMedia('t1'))).rejects.toThrow('No tienes permiso');
    await expect(run(() => service.usage('t1'))).rejects.toThrow('No tienes permiso');
    for (const call of Object.values(channels)) if (call !== channels.whatsappAccounts) expect(call).not.toHaveBeenCalled();
    expect(prisma.messageTemplate.create).not.toHaveBeenCalled();
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('la pantalla sabe que no puede y solo ve cuentas con ID', async () => {
    const { service } = setup({ canManage: false });
    expect(await run(() => service.management())).toEqual({ canManage: false, accounts: [{ wabaId: 'waba-1', channels: ['Ventas'] }] });
  });
});

describe('crear', () => {
  it('la manda a Meta y la guarda en revisión, para esta empresa y esa cuenta', async () => {
    const { service, channels, prisma, audit } = setup();
    await create(service, draft({ footer: 'Redzilla', buttons: [{ type: 'QUICK_REPLY', text: 'Recibido' }] }));
    const components = [
      { type: 'BODY', text: 'Hola {{1}}, mira esto.', example: { body_text: [['Ana']] } },
      { type: 'FOOTER', text: 'Redzilla' },
      { type: 'BUTTONS', buttons: [{ type: 'QUICK_REPLY', text: 'Recibido' }] },
    ];
    expect(channels.createTemplate).toHaveBeenCalledWith(channel, { name: 'promo', language: 'es', category: 'MARKETING', components });
    expect(prisma.messageTemplate.create).toHaveBeenCalledWith({
      data: { accountId: 'acc', wabaId: 'waba-1', name: 'promo', language: 'es', category: 'MARKETING', status: 'PENDING', body: 'Hola {{1}}, mira esto.', components, parameterFormat: 'POSITIONAL', metaId: '987' },
    });
    expect(channels.uploadTemplateSample).not.toHaveBeenCalled();
    expect(audit.log).toHaveBeenCalledWith('template.created', 'MessageTemplate', 'nuevo', { name: 'promo', language: 'es', category: 'MARKETING', wabaId: 'waba-1', media: null, fixedFile: false });
  });

  it('con imagen: comprueba el archivo, sube la muestra y guarda la copia', async () => {
    const { service, channels, prisma, audit } = setup();
    await create(service, draft({ header: { type: 'IMAGE' } }), jpg);
    expect(channels.uploadTemplateSample).toHaveBeenCalledWith(channel, { data: jpg.data, mimeType: 'image/jpeg', fileName: 'promo navidad.jpg' });
    expect(channels.createTemplate.mock.calls[0]![1].components[0]).toEqual({ type: 'HEADER', format: 'IMAGE', example: { header_handle: ['HANDLE-1'] } });
    expect(prisma.messageTemplate.create.mock.calls[0]![0].data.media).toEqual({ create: { accountId: 'acc', kind: 'IMAGE', mimeType: 'image/jpeg', fileName: 'promo navidad.jpg', sizeBytes: 5, data: jpg.data } });
    // La auditoría dice qué tipo de archivo, nunca su contenido.
    expect(JSON.stringify(audit.log.mock.calls)).not.toContain('255');
    expect(audit.log.mock.calls[0]![3]).toMatchObject({ media: 'IMAGE' });
  });

  it('con imagen y «elegir en cada envío»: Meta recibe la muestra, pero no queda archivo fijo', async () => {
    const { service, channels, prisma, audit } = setup();
    await create(service, draft({ header: { type: 'IMAGE' } }), jpg, { keepFile: false });
    expect(channels.uploadTemplateSample).toHaveBeenCalledTimes(1);
    expect(channels.createTemplate.mock.calls[0]![1].components[0]).toEqual({ type: 'HEADER', format: 'IMAGE', example: { header_handle: ['HANDLE-1'] } });
    expect(prisma.messageTemplate.create.mock.calls[0]![0].data.media).toBeUndefined();
    expect(audit.log.mock.calls[0]![3]).toMatchObject({ media: 'IMAGE', fixedFile: false });
  });

  it.each<[string, Partial<TemplateDraft>, typeof jpg | undefined, string]>([
    ['encabezado de imagen sin archivo', { header: { type: 'IMAGE' } }, undefined, 'Sube el archivo'],
    ['un PDF donde va una imagen', { header: { type: 'IMAGE' } }, pdf, 'JPG o PNG'],
    ['una regla de Meta rota', { body: 'Hola {{2}} fin', examples: ['a', 'b'] }, undefined, 'en orden'],
  ])('rechaza %s sin llamar a Meta', async (_n, over, file, reason) => {
    const { service, channels, prisma } = setup();
    await expect(create(service, draft(over), file)).rejects.toThrow(reason);
    expect(channels.uploadTemplateSample).not.toHaveBeenCalled();
    expect(channels.createTemplate).not.toHaveBeenCalled();
    expect(prisma.messageTemplate.create).not.toHaveBeenCalled();
  });

  it('rechaza un nombre inválido', async () => {
    const { service, channels } = setup();
    await expect(create(service, draft(), undefined, { name: 'Promo Navidad' })).rejects.toThrow('minúsculas');
    expect(channels.createTemplate).not.toHaveBeenCalled();
  });

  it('una cuenta de WhatsApp que no es de la empresa no sirve', async () => {
    const { service, channels } = setup();
    await expect(create(service, draft(), undefined, { wabaId: 'waba-ajena' })).rejects.toThrow('número real');
    expect(channels.whatsappAccounts).toHaveBeenCalledWith('acc');
    expect(channels.createTemplate).not.toHaveBeenCalled();
  });

  it('solo con números simulados explica que hace falta uno real', async () => {
    const { service } = setup({ accounts: [] });
    await expect(create(service, draft())).rejects.toThrow('número real');
  });

  it('si ya existe con ese nombre e idioma, avisa antes de ir a Meta', async () => {
    const { service, channels, prisma } = setup({ existing: { id: 'x' } });
    await expect(create(service, draft())).rejects.toThrow('Ya hay una plantilla');
    expect(prisma.messageTemplate.findFirst).toHaveBeenCalledWith({ where: { accountId: 'acc', wabaId: 'waba-1', name: 'promo', language: 'es' }, select: { id: true } });
    expect(channels.createTemplate).not.toHaveBeenCalled();
  });

  it('si Meta la rechaza no queda nada guardado y se ve el motivo', async () => {
    const { service, channels, prisma, audit } = setup();
    channels.createTemplate.mockRejectedValue(new MetaApiError('Meta no creó la plantilla: nombre repetido (código 100/2388024)'));
    await expect(create(service, draft())).rejects.toThrow('Meta no creó la plantilla: nombre repetido (código 100/2388024)');
    expect(prisma.messageTemplate.create).not.toHaveBeenCalled();
    expect(audit.log).not.toHaveBeenCalled();
  });

  it('si Meta la acepta y aquí no se guarda, dice cómo recuperarla', async () => {
    const { service, prisma } = setup();
    prisma.messageTemplate.create.mockRejectedValue(new Error('db'));
    await expect(create(service, draft())).rejects.toThrow('Actualizar plantillas');
  });
});

describe('editar', () => {
  it('manda las partes nuevas, la deja en revisión y no toca la categoría de una aprobada', async () => {
    const { service, channels, prisma, audit } = setup();
    await run(() => service.update('t1', draft({ category: 'UTILITY', body: 'Texto nuevo', examples: [] })));
    expect(prisma.messageTemplate.findFirst).toHaveBeenCalledWith({ where: { id: 't1', accountId: 'acc' } });
    expect(channels.editTemplate).toHaveBeenCalledWith(channel, '987', { components: [{ type: 'BODY', text: 'Texto nuevo' }], category: undefined });
    expect(prisma.messageTemplate.update).toHaveBeenCalledWith({ where: { id: 't1', accountId: 'acc' }, data: { components: [{ type: 'BODY', text: 'Texto nuevo' }], body: 'Texto nuevo', status: 'PENDING', rejectedReason: null } });
    // Ya no lleva archivo: si había copia, se quita.
    expect(prisma.templateMedia.deleteMany).toHaveBeenCalledWith({ where: { accountId: 'acc', templateId: 't1' } });
    expect(audit.log).toHaveBeenCalledWith('template.updated', 'MessageTemplate', 't1', expect.objectContaining({ name: 'promo' }));
  });

  it.each([
    ['datos con nombre', { parameterFormat: 'NAMED' }],
    ['un botón con enlace variable', { components: [{ type: 'BODY', text: 'Hola' }, { type: 'BUTTONS', buttons: [{ type: 'URL', text: 'Ver', url: 'https://a.co/{{1}}' }] }] }],
    ['un formato especial', { components: [{ type: 'BODY', text: 'Hola' }, { type: 'CAROUSEL' }] }],
  ])('no edita una plantilla con %s: se perdería esa parte', async (_caso, over) => {
    const { service, channels, prisma } = setup({ template: stored(over) });
    await expect(run(() => service.update('t1', draft({ body: 'Texto nuevo', examples: [] })))).rejects.toThrow('edítala en Meta');
    expect(channels.editTemplate).not.toHaveBeenCalled();
    expect(prisma.messageTemplate.update).not.toHaveBeenCalled();
  });

  it('una rechazada sí puede cambiar de categoría', async () => {
    const { service, channels, prisma } = setup({ template: stored({ status: 'REJECTED' }) });
    await run(() => service.update('t1', draft({ category: 'UTILITY', body: 'Texto', examples: [] })));
    expect(channels.editTemplate.mock.calls[0]![2].category).toBe('UTILITY');
    expect(prisma.messageTemplate.update.mock.calls[0]![0].data.category).toBe('UTILITY');
  });

  it.each([
    ['PENDING', 'revisando'],
    ['DISABLED', 'no deja editar'],
  ])('en estado %s no se edita ni se llama a Meta', async (status, reason) => {
    const { service, channels } = setup({ template: stored({ status }) });
    await expect(run(() => service.update('t1', draft()))).rejects.toThrow(reason);
    expect(channels.editTemplate).not.toHaveBeenCalled();
  });

  it('si Meta rechaza la edición, la plantilla conserva su contenido', async () => {
    const { service, channels, prisma } = setup();
    channels.editTemplate.mockRejectedValue(new MetaApiError('Meta no aceptó los cambios: límite de ediciones'));
    await expect(run(() => service.update('t1', draft()))).rejects.toThrow('límite de ediciones');
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('con imagen y sin archivo nuevo, reutiliza la copia guardada como muestra y la conserva', async () => {
    const { service, channels, prisma } = setup({ storedMedia: { kind: 'IMAGE', data: jpg.data, mimeType: 'image/jpeg', fileName: 'vieja.jpg' } });
    await run(() => service.update('t1', draft({ header: { type: 'IMAGE' } })));
    expect(prisma.templateMedia.findFirst).toHaveBeenCalledWith({ where: { accountId: 'acc', templateId: 't1' } });
    expect(channels.uploadTemplateSample).toHaveBeenCalledWith(channel, { data: jpg.data, mimeType: 'image/jpeg', fileName: 'vieja.jpg' });
    expect(prisma.templateMedia.deleteMany).not.toHaveBeenCalled();
    expect(prisma.templateMedia.create).not.toHaveBeenCalled();
  });

  it('al pasar a «elegir en cada envío», usa la copia como muestra y la quita', async () => {
    const { service, channels, prisma, audit } = setup({ storedMedia: { kind: 'IMAGE', data: jpg.data, mimeType: 'image/jpeg', fileName: 'vieja.jpg' } });
    await run(() => service.update('t1', draft({ header: { type: 'IMAGE' } }), undefined, false));
    expect(audit.log).toHaveBeenCalledWith('template.updated', 'MessageTemplate', 't1', expect.objectContaining({ media: 'sin cambios', fixedFile: false }));
    expect(channels.uploadTemplateSample).toHaveBeenCalledWith(channel, { data: jpg.data, mimeType: 'image/jpeg', fileName: 'vieja.jpg' });
    expect(prisma.templateMedia.deleteMany).toHaveBeenCalledWith({ where: { accountId: 'acc', templateId: 't1' } });
    expect(prisma.templateMedia.create).not.toHaveBeenCalled();
  });

  it('con archivo nuevo y «elegir en cada envío», no lo guarda', async () => {
    const { service, prisma, audit } = setup();
    await run(() => service.update('t1', draft({ header: { type: 'IMAGE' } }), jpg, false));
    expect(audit.log).toHaveBeenCalledWith('template.updated', 'MessageTemplate', 't1', expect.objectContaining({ media: 'IMAGE', fixedFile: false }));
    expect(prisma.templateMedia.create).not.toHaveBeenCalled();
    expect(prisma.templateMedia.deleteMany).toHaveBeenCalledWith({ where: { accountId: 'acc', templateId: 't1' } });
  });

  it('con archivo nuevo, reemplaza la copia', async () => {
    const { service, prisma } = setup({ storedMedia: { kind: 'IMAGE', data: jpg.data, mimeType: 'image/jpeg', fileName: 'vieja.jpg' } });
    await run(() => service.update('t1', draft({ header: { type: 'IMAGE' } }), jpg));
    expect(prisma.templateMedia.deleteMany).toHaveBeenCalledWith({ where: { accountId: 'acc', templateId: 't1' } });
    expect(prisma.templateMedia.create).toHaveBeenCalledWith({ data: expect.objectContaining({ accountId: 'acc', templateId: 't1', kind: 'IMAGE', fileName: 'promo navidad.jpg' }) });
  });

  it.each([
    ['no hay copia', null],
    ['la copia es de otro tipo', { kind: 'VIDEO', data: jpg.data, mimeType: 'video/mp4', fileName: 'v.mp4' }],
  ])('pide el archivo si %s', async (_n, storedMedia) => {
    const { service, channels } = setup({ storedMedia });
    await expect(run(() => service.update('t1', draft({ header: { type: 'IMAGE' } })))).rejects.toThrow('Sube el archivo');
    expect(channels.editTemplate).not.toHaveBeenCalled();
  });

  it.each([
    ['de otra empresa', stored({ accountId: 'otra' }), 'no encontrada'],
    ['de ejemplo', stored({ wabaId: '' }), 'de ejemplo'],
    ['sin identificador de Meta', stored({ metaId: null }), 'Actualizar plantillas'],
  ])('una plantilla %s no se edita ni se borra', async (_n, template, reason) => {
    const { service, channels } = setup({ template });
    await expect(run(() => service.update('t1', draft()))).rejects.toThrow(reason);
    await expect(run(() => service.remove('t1'))).rejects.toThrow(reason);
    expect(channels.editTemplate).not.toHaveBeenCalled();
    expect(channels.deleteTemplate).not.toHaveBeenCalled();
  });
});

describe('fallos que no son de Meta', () => {
  it('un fallo interno no se le muestra a la persona', async () => {
    const { service, channels } = setup();
    channels.editTemplate.mockRejectedValue(new Error('Unexpected token: {"accessToken":"SECRETO"'));
    const error = await run(() => service.update('t1', draft({ body: 'Texto nuevo', examples: [] }))).catch((e: Error) => e);
    expect((error as Error).message).toContain('No se pudo completar la operación con Meta');
    expect((error as Error).message).not.toContain('SECRETO');
  });

  it('si Meta acepta la edición y aquí no se guarda, dice cómo recuperarla', async () => {
    const { service, prisma, audit } = setup();
    prisma.$transaction.mockRejectedValue(new Error('db'));
    await expect(run(() => service.update('t1', draft({ body: 'Texto nuevo', examples: [] })))).rejects.toThrow('Pulsa «Actualizar plantillas»');
    expect(audit.log).not.toHaveBeenCalled();
  });
});

describe('borrar', () => {
  it('la borra en Meta (solo ese idioma) y luego aquí, con auditoría', async () => {
    const { service, channels, prisma, audit } = setup();
    await run(() => service.remove('t1'));
    expect(channels.deleteTemplate).toHaveBeenCalledWith(channel, '987', 'promo');
    expect(prisma.messageTemplate.deleteMany).toHaveBeenCalledWith({ where: { id: 't1', accountId: 'acc' } });
    expect(audit.log).toHaveBeenCalledWith('template.deleted', 'MessageTemplate', 't1', { name: 'promo', language: 'es', wabaId: 'waba-1' });
  });

  it('si Meta falla, sigue en la lista', async () => {
    const { service, channels, prisma } = setup();
    channels.deleteTemplate.mockRejectedValue(new MetaApiError('Meta no borró la plantilla: x'));
    await expect(run(() => service.remove('t1'))).rejects.toThrow('Meta no borró la plantilla: x');
    expect(prisma.messageTemplate.deleteMany).not.toHaveBeenCalled();
  });

  it('avisa cuántas automatizaciones y recordatorios pendientes la usan', async () => {
    const node = (templateName: string, templateLanguage?: string) => ({ data: { templateName, templateLanguage } });
    const { service, prisma } = setup({
      automations: [{ graph: { nodes: [node('promo')] } }, { graph: { nodes: [node('otra'), node('promo', 'es')] } }, { graph: { nodes: [node('promo', 'en_US')] } }, { graph: null }],
      reminders: 3,
    });
    expect(await run(() => service.usage('t1'))).toEqual({ automations: 2, reminders: 3 });
    expect(prisma.automation.findMany).toHaveBeenCalledWith({ where: { accountId: 'acc' }, select: { graph: true } });
    expect(prisma.scheduledReminder.count).toHaveBeenCalledWith({ where: { accountId: 'acc', status: 'PENDING', kind: 'TEMPLATE', templateName: 'promo', OR: [{ templateLanguage: null }, { templateLanguage: 'es' }] } });
  });
});

describe('archivo de una plantilla traída de Meta', () => {
  const withImage = stored({ components: [{ type: 'HEADER', format: 'IMAGE' }, { type: 'BODY', text: 'Hola' }] });

  it('quitar el archivo fijo lo borra solo en esta empresa y queda en auditoría', async () => {
    const { service, prisma, audit, channels } = setup({ template: withImage });
    prisma.templateMedia.deleteMany.mockResolvedValue({ count: 1 });
    await run(() => service.removeMedia('t1'));
    expect(prisma.templateMedia.deleteMany).toHaveBeenCalledWith({ where: { accountId: 'acc', templateId: 't1' } });
    expect(audit.log).toHaveBeenCalledWith('template.media_removed', 'MessageTemplate', 't1', { name: 'promo', language: 'es' });
    expect(channels.editTemplate).not.toHaveBeenCalled();
  });

  it('quitar el archivo de una plantilla de otra empresa no encuentra nada', async () => {
    const { service, prisma } = setup({ template: { ...withImage, accountId: 'otra' } });
    await expect(run(() => service.removeMedia('t1'))).rejects.toThrow('Plantilla no encontrada');
    expect(prisma.templateMedia.deleteMany).not.toHaveBeenCalled();
  });

  it('guarda la copia, sin llamar a Meta', async () => {
    const { service, prisma, channels, audit } = setup({ template: withImage });
    await run(() => service.setMedia('t1', jpg));
    expect(prisma.templateMedia.deleteMany).toHaveBeenCalledWith({ where: { accountId: 'acc', templateId: 't1' } });
    expect(prisma.templateMedia.create).toHaveBeenCalledWith({ data: { accountId: 'acc', templateId: 't1', kind: 'IMAGE', mimeType: 'image/jpeg', fileName: 'promo navidad.jpg', sizeBytes: 5, data: jpg.data } });
    expect(channels.uploadTemplateSample).not.toHaveBeenCalled();
    expect(audit.log).toHaveBeenCalledWith('template.media_updated', 'MessageTemplate', 't1', { name: 'promo', language: 'es', media: 'IMAGE', sizeBytes: 5 });
  });

  it.each([
    ['un archivo de otro tipo', withImage, pdf, 'JPG o PNG'],
    ['ningún archivo', withImage, undefined, 'Sube el archivo'],
    ['una plantilla sin archivo en el encabezado', stored(), jpg, 'no lleva archivo'],
    ['una plantilla de otra empresa', stored({ accountId: 'otra' }), jpg, 'no encontrada'],
  ])('rechaza %s', async (_n, template, file, reason) => {
    const { service, prisma } = setup({ template });
    await expect(run(() => service.setMedia('t1', file))).rejects.toThrow(reason);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('el archivo se sirve solo dentro de la empresa', async () => {
    const { service, prisma } = setup({ storedMedia: { data: jpg.data, mimeType: 'image/jpeg', fileName: 'a.jpg' } });
    await run(() => service.getMedia('t1'));
    expect(prisma.templateMedia.findFirst).toHaveBeenCalledWith({ where: { accountId: 'acc', templateId: 't1' }, select: { data: true, mimeType: true, fileName: true } });
    await expect(run(() => setup().service.getMedia('t1'))).rejects.toThrow('no tiene un archivo');
  });
});
