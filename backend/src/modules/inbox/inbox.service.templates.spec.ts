import { UnprocessableEntityException } from '@nestjs/common';
import { TenantContext } from '../../common/context/tenant-context.js';
import { InboxService } from './inbox.service.js';

const prepared = { ok: true as const, name: 'aviso', language: 'en_US', body: 'Hola Ana', components: [{ type: 'body' }] };

function setup(options: { prepare?: unknown; open?: boolean; send?: ReturnType<typeof vi.fn>; person?: string | null; slots?: number; needsMedia?: boolean } = {}) {
  const send = options.send ?? vi.fn().mockResolvedValue({ externalId: 'wamid.1' });
  const conversation = {
    id: 'c1', accountId: 'acc', channelId: 'ch1', channel: { id: 'ch1', type: 'WHATSAPP' }, window: { isOpen: options.open ?? false }, send: { canSend: true, reason: null },
    person: { name: options.person === undefined ? 'Ana Ruiz' : options.person, identifiers: [{ type: 'PHONE', value: '57300', retiredAt: null, createdAt: new Date() }] },
    aiState: 'OFF', firstResponseAt: new Date(), awaitingSince: null,
  };
  const prisma = {
    conversationUserState: { upsert: vi.fn().mockResolvedValue({}) },
    user: { findMany: vi.fn().mockResolvedValue([{ id: 'u', name: 'Laura Martínez' }]) },
    conversation: { findFirst: vi.fn().mockResolvedValue(conversation), findFirstOrThrow: vi.fn().mockResolvedValue(conversation), update: vi.fn().mockResolvedValue(conversation) },
    message: {
      create: vi.fn().mockImplementation(({ data }) => Promise.resolve({ id: 'm1', ...data })),
      update: vi.fn().mockImplementation(({ data }) => Promise.resolve({ id: 'm1', ...data })),
    },
  };
  const templates = {
    sendable: vi.fn().mockResolvedValue(['lista']),
    prepare: vi.fn().mockImplementation((_a, _c, _r, valuesFor) => {
      const slots = Array.from({ length: options.slots ?? 1 }, (_, i) => ({ key: `body.${i + 1}`, component: 'body', name: String(i + 1) }));
      const values = valuesFor({ slots, needsMedia: options.needsMedia }) as Record<string, string>;
      if (options.needsMedia) return Promise.resolve({ ok: false, reason: 'Esta plantilla pide un archivo: elígelo para enviarla' });
      if (options.prepare) return Promise.resolve(options.prepare);
      return Promise.resolve(slots.every((s) => values[s.key]) ? { ...prepared, body: `Hola ${values['body.1'] ?? ''}`.trim() } : { ok: false, reason: 'Faltan datos' });
    }),
  };
  const service = Object.create(InboxService.prototype) as InboxService;
  Object.assign(service, { prisma, templates, channels: { adapter: () => ({ recipientIdentifier: ['PHONE'] }), send }, realtime: { toAccount: vi.fn(), toUser: vi.fn() }, events: { publish: vi.fn() } });
  service.get = vi.fn().mockResolvedValue(conversation) as never;
  return { service, send, prisma, templates };
}
const as = <T>(role: 'ADVISOR' | 'VIEWER', fn: () => Promise<T>) => TenantContext.run({ userId: 'u', accountId: 'acc', role, isPlatformAdmin: false }, fn);
const fromUser = { type: 'TEMPLATE' as const, templateId: 't1', values: { 'body.1': 'Ana' } };

describe('InboxService: enviar plantillas', () => {
  it.each([true, false])('envía con idioma y componentes y deja en el chat el texto final (ventana abierta: %s)', async (open) => {
    const { service, send, prisma, templates } = setup({ open });
    await as('ADVISOR', () => service.sendFromUser('c1', fromUser));
    expect(templates.prepare).toHaveBeenCalledWith('acc', 'ch1', { id: 't1' }, expect.any(Function), undefined);
    expect(send).toHaveBeenCalledWith(expect.anything(), expect.anything(), { type: 'TEMPLATE', body: 'Hola Ana', templateName: 'aviso', templateLanguage: 'en_US', templateComponents: [{ type: 'body' }] });
    expect(prisma.message.create.mock.calls[0]![0].data).toMatchObject({ type: 'TEMPLATE', body: 'Hola Ana', templateName: 'aviso' });
  });

  it('guarda en el mensaje los nombres de los botones, sin mandarlos aparte a Meta', async () => {
    const { service, send, prisma } = setup({ prepare: { ...prepared, buttons: ['Recibido'] } });
    await as('ADVISOR', () => service.sendFromUser('c1', fromUser));
    expect(prisma.message.create.mock.calls[0]![0].data.payload).toEqual({ buttons: ['Recibido'] });
    expect(send.mock.calls[0]![2]).not.toHaveProperty('buttons');
  });

  it('también los guarda cuando la envía una automatización', async () => {
    const { service, prisma } = setup({ prepare: { ...prepared, buttons: ['Recibido'] } });
    await service.sendTemplateForSystem('acc', 'c1', 'aviso');
    expect(prisma.message.create.mock.calls[0]![0].data.payload).toEqual({ buttons: ['Recibido'] });
  });

  const media = { kind: 'IMAGE', mimeType: 'image/jpeg', fileName: 'promo.jpg', providerMediaId: 'MEDIA-1' };

  it('con archivo en el encabezado, el mensaje guarda el adjunto para que el chat lo muestre', async () => {
    const { service, prisma } = setup({ prepare: { ...prepared, components: [{ type: 'header' }], media } });
    await as('ADVISOR', () => service.sendFromUser('c1', fromUser));
    const created = prisma.message.create.mock.calls[0]![0];
    expect(created.data.attachment).toEqual({ create: { accountId: 'acc', ...media, status: 'READY' } });
    expect(created.include).toEqual({ attachment: { select: { id: true, kind: true, mimeType: true, fileName: true } } });
    expect(prisma.message.update.mock.calls[0]![0].include).toEqual(created.include);
  });

  it('también cuando la envía una automatización', async () => {
    const { service, prisma } = setup({ prepare: { ...prepared, media } });
    await service.sendTemplateForSystem('acc', 'c1', 'aviso');
    expect(prisma.message.create.mock.calls[0]![0].data.attachment.create).toMatchObject({ providerMediaId: 'MEDIA-1', accountId: 'acc' });
  });

  it('sin archivo no crea adjunto ni lo pide de vuelta', async () => {
    const { service, prisma } = setup();
    await as('ADVISOR', () => service.sendFromUser('c1', fromUser));
    expect(prisma.message.create.mock.calls[0]![0].data).not.toHaveProperty('attachment');
    expect(prisma.message.create.mock.calls[0]![0]).not.toHaveProperty('include');
  });

  it('sin botones no guarda nada adicional', async () => {
    const { service, prisma } = setup({ prepare: { ...prepared, buttons: [] } });
    await as('ADVISOR', () => service.sendFromUser('c1', fromUser));
    expect(prisma.message.create.mock.calls[0]![0].data.payload).toBeUndefined();
  });

  it('si no se puede preparar la rechaza sin llamar a Meta ni guardar mensaje', async () => {
    const { service, send, prisma } = setup({ prepare: { ok: false, reason: 'La plantilla no está aprobada por Meta' } });
    await expect(as('ADVISOR', () => service.sendFromUser('c1', fromUser))).rejects.toThrow('no está aprobada');
    expect(send).not.toHaveBeenCalled();
    expect(prisma.message.create).not.toHaveBeenCalled();
  });

  it('el observador no puede enviar', async () => {
    const { service, send } = setup();
    await expect(as('VIEWER', () => service.sendFromUser('c1', fromUser))).rejects.toThrow('observador');
    expect(send).not.toHaveBeenCalled();
  });

  it('si Meta la rechaza el mensaje queda fallido con la razón', async () => {
    const { service } = setup({ send: vi.fn().mockRejectedValue(new Error('(#131042) Falta método de pago')) });
    expect(await as('ADVISOR', () => service.sendFromUser('c1', fromUser))).toMatchObject({ status: 'FAILED', error: '(#131042) Falta método de pago' });
  });

  it('el texto libre con la ventana cerrada sigue rechazado', async () => {
    const { service, send } = setup({ open: false });
    await expect(as('ADVISOR', () => service.sendFromUser('c1', { type: 'TEXT', body: 'hola' }))).rejects.toThrow(UnprocessableEntityException);
    expect(send).not.toHaveBeenCalled();
  });

  it('las plantillas de una conversación pasan por la misma puerta que la conversación', async () => {
    const { service, templates } = setup();
    expect(await as('ADVISOR', () => service.sendableTemplates('c1'))).toEqual(['lista']);
    expect(service.get).toHaveBeenCalledWith('c1');
    expect(templates.sendable).toHaveBeenCalledWith('acc', 'ch1');
  });
});

describe('InboxService: plantilla con archivo elegido para el envío', () => {
  it('le pasa el archivo a la preparación y deja el adjunto en el chat', async () => {
    const file = { data: Uint8Array.from([1, 2]), fileName: 'oferta.png' };
    const { service, templates } = setup({ open: false });
    await as('ADVISOR', () => service.sendFromUser('c1', fromUser, file));
    expect(templates.prepare).toHaveBeenCalledWith('acc', 'ch1', { id: 't1' }, expect.any(Function), file);
  });
});

describe('InboxService.sendTemplateForSystem (automatizaciones)', () => {
  it('llena el único hueco con el primer nombre', async () => {
    const { service, send } = setup();
    expect(await service.sendTemplateForSystem('acc', 'c1', 'aviso', 'es')).toEqual({ sent: true });
    expect(send.mock.calls[0]![2]).toMatchObject({ body: 'Hola Ana' });
  });

  it('pide la plantilla de la cuenta y el número de la conversación, con su idioma, y llena el hueco por su nombre', async () => {
    const { service, templates } = setup();
    let values: unknown;
    templates.prepare.mockImplementation((_a, _c, _r, valuesFor) => {
      values = valuesFor({ slots: [{ key: 'body.nombre', component: 'body', name: 'nombre' }] });
      return Promise.resolve(prepared);
    });
    await service.sendTemplateForSystem('acc', 'c1', 'aviso', 'en_US');
    expect(templates.prepare).toHaveBeenCalledWith('acc', 'ch1', { name: 'aviso', language: 'en_US' }, expect.any(Function));
    expect(values).toEqual({ 'body.nombre': 'Ana' });
  });

  it('sin huecos envía aunque el contacto no tenga nombre', async () => {
    const { service } = setup({ slots: 0, person: null });
    expect(await service.sendTemplateForSystem('acc', 'c1', 'aviso')).toEqual({ sent: true });
  });

  it.each([
    ['con varios huecos', { slots: 2 }, /varios datos/],
    ['que pide elegir el archivo al enviarla', { needsMedia: true, slots: 0 }, /pide elegir un archivo.*archivo fijo en Ajustes/],
    ['con un hueco y contacto sin nombre', { person: null }, /nombre/],
    ['que no se puede preparar', { prepare: { ok: false, reason: 'La plantilla no existe en la cuenta de WhatsApp de este número' } }, /no existe/],
  ])('no envía una plantilla %s y dice por qué', async (_n, options, reason) => {
    const { service, send } = setup(options);
    expect(await service.sendTemplateForSystem('acc', 'c1', 'aviso')).toEqual({ sent: false, reason: expect.stringMatching(reason) });
    expect(send).not.toHaveBeenCalled();
  });

  it('si Meta la rechaza lo devuelve como no enviada', async () => {
    const { service } = setup({ send: vi.fn().mockRejectedValue(new Error('rechazo')) });
    expect(await service.sendTemplateForSystem('acc', 'c1', 'aviso')).toEqual({ sent: false, reason: expect.stringContaining('rechazo') });
  });

  it('una conversación de otra empresa no se toca', async () => {
    const { service, prisma, send } = setup();
    prisma.conversation.findFirst.mockResolvedValue(null);
    expect(await service.sendTemplateForSystem('acc', 'ajena', 'aviso')).toEqual({ sent: false, reason: expect.any(String) });
    expect(prisma.conversation.findFirst.mock.calls[0]![0].where).toEqual({ id: 'ajena', accountId: 'acc' });
    expect(send).not.toHaveBeenCalled();
  });
});
