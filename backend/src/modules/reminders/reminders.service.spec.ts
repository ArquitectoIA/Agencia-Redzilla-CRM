import { ForbiddenException, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { TenantContext } from '../../common/context/tenant-context.js';
import { RemindersService } from './reminders.service.js';
import { createSchema } from './reminders.controller.js';

/**
 * Recordatorios programados: se validan al crearlos (fecha futura, flujo activo, plantilla enviable) y el programador los
 * ejecuta a su hora. Si fallan, queda dicho en el chat, vuelve a verse como no leído y la lista lo marca.
 */
const ahora = new Date('2026-12-03T10:00:00Z');
const futuro = new Date('2026-12-04T10:00:00Z');
const plantilla = { id: 't1', name: 'seguimiento', language: 'es', structure: { slots: [] as unknown[] } };

function setup(f: { role?: 'ADMIN' | 'VIEWER'; flow?: Record<string, unknown> | null; plantillas?: unknown[]; due?: Record<string, unknown>[]; stale?: Record<string, unknown>[] } = {}) {
  const create = vi.fn(async (args: Record<string, any>) => ({ id: 'r1', ...args.data }));
  const update = vi.fn(async (_a: Record<string, unknown>) => ({}));
  const updateMany = vi.fn(async (_a: Record<string, any>) => ({ count: 1 }));
  const findMany = vi.fn(async (args: Record<string, any>) => (args.where.status === 'SENDING' ? (f.stale ?? []) : args.where.status === 'PENDING' ? (f.due ?? []) : []));
  const prisma = {
    account: { findMany: vi.fn(async () => []) },
    scheduledReminder: { create, update, updateMany, findMany, groupBy: vi.fn(async () => []) },
    automation: { findFirst: vi.fn(async () => (f.flow === undefined ? { id: 'a1', name: 'Bienvenida', isActive: true } : f.flow)), findMany: vi.fn(async () => []) },
    message: { findFirst: vi.fn(async () => null) },
  };
  const inbox = {
    get: vi.fn(async () => ({ id: 'c1' })),
    sendableTemplates: vi.fn(async () => f.plantillas ?? [plantilla]),
    sendTemplateForSystem: vi.fn(async (..._a: unknown[]) => ({ sent: true }) as { sent: true } | { sent: false; reason: string }),
    addSystemNote: vi.fn(async () => ({})),
    markUnreadFor: vi.fn(async () => undefined),
    emitConversation: vi.fn(async () => undefined),
  };
  const engine = { runManually: vi.fn(async (..._a: unknown[]) => ({ ok: true }) as { ok: true } | { ok: false; reason: string }) };
  const service = new RemindersService(prisma as never, inbox as never, engine as never, {} as never);
  vi.useFakeTimers();
  vi.setSystemTime(ahora);
  const as = <T>(fn: () => Promise<T>) => TenantContext.run({ userId: 'u1', accountId: 'acc-1', role: f.role ?? 'ADMIN', isPlatformAdmin: false }, fn);
  return { service, as, prisma, create, update, updateMany, inbox, engine };
}

afterEach(() => vi.useRealTimers());

const recordatorio = (extra: Record<string, unknown> = {}) => ({
  id: 'r1', accountId: 'acc-1', conversationId: 'c1', createdById: 'u1', runAt: new Date('2026-12-03T09:59:00Z'), kind: 'TEMPLATE',
  automationId: null, templateName: 'seguimiento', templateLanguage: 'es', label: 'seguimiento', status: 'PENDING', ...extra,
});

describe('Programar un recordatorio', () => {
  it('una plantilla se guarda con su nombre e idioma, de quien la programó y pendiente', async () => {
    const { service, as, create } = setup();
    await as(() => service.create('c1', { kind: 'TEMPLATE', runAt: futuro, templateId: 't1' }));
    expect(create.mock.calls[0][0].data).toEqual({
      accountId: 'acc-1', conversationId: 'c1', createdById: 'u1', runAt: futuro,
      kind: 'TEMPLATE', automationId: null, templateName: 'seguimiento', templateLanguage: 'es', label: 'seguimiento',
    });
  });

  it('un flujo se guarda con su nombre', async () => {
    const { service, as, create } = setup();
    await as(() => service.create('c1', { kind: 'FLOW', runAt: futuro, automationId: 'a1' }));
    expect(create.mock.calls[0][0].data).toMatchObject({ kind: 'FLOW', automationId: 'a1', label: 'Bienvenida', templateName: null });
  });

  it('no deja una hora que ya pasó ni una a más de un año', async () => {
    const { service, as, create } = setup();
    await expect(as(() => service.create('c1', { kind: 'TEMPLATE', runAt: new Date('2026-12-03T09:00:00Z'), templateId: 't1' }))).rejects.toBeInstanceOf(UnprocessableEntityException);
    await expect(as(() => service.create('c1', { kind: 'TEMPLATE', runAt: new Date('2028-01-01T00:00:00Z'), templateId: 't1' }))).rejects.toBeInstanceOf(UnprocessableEntityException);
    expect(create).not.toHaveBeenCalled();
  });

  it('un flujo desactivado o que ya no existe se rechaza con motivo', async () => {
    const off = setup({ flow: { id: 'a1', name: 'X', isActive: false } });
    await expect(off.as(() => off.service.create('c1', { kind: 'FLOW', runAt: futuro, automationId: 'a1' }))).rejects.toThrow('desactivado');
    vi.useRealTimers();
    const gone = setup({ flow: null });
    await expect(gone.as(() => gone.service.create('c1', { kind: 'FLOW', runAt: futuro, automationId: 'a1' }))).rejects.toThrow('ya no existe');
  });

  it('una plantilla que ese canal no puede enviar, o con varios datos por completar, se rechaza', async () => {
    const otra = setup({ plantillas: [] });
    await expect(otra.as(() => otra.service.create('c1', { kind: 'TEMPLATE', runAt: futuro, templateId: 't1' }))).rejects.toThrow('no se puede enviar por el canal');
    vi.useRealTimers();
    const varios = setup({ plantillas: [{ ...plantilla, structure: { slots: [1, 2] } }] });
    await expect(varios.as(() => varios.service.create('c1', { kind: 'TEMPLATE', runAt: futuro, templateId: 't1' }))).rejects.toThrow('varios datos');
    vi.useRealTimers();
    const conArchivo = setup({ plantillas: [{ ...plantilla, structure: { slots: [], headerMedia: 'IMAGE', needsMedia: true } }] });
    await expect(conArchivo.as(() => conArchivo.service.create('c1', { kind: 'TEMPLATE', runAt: futuro, templateId: 't1' }))).rejects.toThrow('pide elegir un archivo');
  });

  it('quien solo puede mirar no programa', async () => {
    const { service, as, create } = setup({ role: 'VIEWER' });
    await expect(as(() => service.create('c1', { kind: 'TEMPLATE', runAt: futuro, templateId: 't1' }))).rejects.toBeInstanceOf(ForbiddenException);
    expect(create).not.toHaveBeenCalled();
  });

  it('cancelar solo sirve con uno pendiente o fallido; si no, avisa', async () => {
    const { service, as, updateMany } = setup();
    await as(() => service.cancel('c1', 'r1'));
    expect(updateMany.mock.calls[0][0].where).toMatchObject({ id: 'r1', accountId: 'acc-1', conversationId: 'c1', status: { in: ['PENDING', 'FAILED'] } });
    updateMany.mockResolvedValueOnce({ count: 0 });
    await expect(as(() => service.cancel('c1', 'r1'))).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe('El programador ejecuta lo que ya llegó a su hora', () => {
  it('toma el recordatorio con una condición (para que dos servidores no lo repitan) y envía la plantilla', async () => {
    const { service, updateMany, inbox, update } = setup({ due: [recordatorio()] });
    const n = await service.runDue(ahora);
    expect(n).toBe(1);
    expect(updateMany.mock.calls[0][0]).toMatchObject({ where: { id: 'r1', status: 'PENDING' }, data: { status: 'SENDING', claimedAt: ahora } });
    expect(inbox.sendTemplateForSystem).toHaveBeenCalledWith('acc-1', 'c1', 'seguimiento', 'es');
    expect(update.mock.calls[0][0]).toMatchObject({ data: { status: 'SENT' } });
    expect(inbox.markUnreadFor).not.toHaveBeenCalled();
  });

  it('si otro servidor ya lo tomó, éste no lo ejecuta', async () => {
    const { service, updateMany, inbox } = setup({ due: [recordatorio()] });
    updateMany.mockResolvedValueOnce({ count: 0 });
    expect(await service.runDue(ahora)).toBe(0);
    expect(inbox.sendTemplateForSystem).not.toHaveBeenCalled();
  });

  it('un flujo se ejecuta sobre la conversación', async () => {
    const { service, engine, update } = setup({ due: [recordatorio({ kind: 'FLOW', automationId: 'a1', templateName: null, label: 'Bienvenida' })] });
    await service.runDue(ahora);
    expect(engine.runManually).toHaveBeenCalledWith('acc-1', 'a1', 'c1');
    expect(update.mock.calls[0][0]).toMatchObject({ data: { status: 'SENT' } });
  });

  it('si la plantilla no sale: queda fallido con el motivo, aviso en el chat, no leído para quien lo programó y la lista se refresca', async () => {
    const { service, inbox, update } = setup({ due: [recordatorio()] });
    inbox.sendTemplateForSystem.mockResolvedValueOnce({ sent: false, reason: 'No se pudo entregar: ventana cerrada' });
    await service.runDue(ahora);
    expect(update.mock.calls[0][0]).toMatchObject({ data: { status: 'FAILED', error: 'No se pudo entregar: ventana cerrada' } });
    expect((inbox.addSystemNote.mock.calls[0] as unknown[])[2]).toContain('No se pudo enviar el recordatorio «seguimiento»: No se pudo entregar: ventana cerrada');
    expect(inbox.markUnreadFor).toHaveBeenCalledWith('acc-1', 'u1', 'c1');
    expect(inbox.emitConversation).toHaveBeenCalledWith('acc-1', 'c1');
  });

  it('si el flujo se detiene por un error, también es un fallo visible', async () => {
    const { service, engine, update, inbox } = setup({ due: [recordatorio({ kind: 'FLOW', automationId: 'a1', templateName: null, label: 'Bienvenida' })] });
    engine.runManually.mockResolvedValueOnce({ ok: false, reason: 'El flujo está desactivado' });
    await service.runDue(ahora);
    expect(update.mock.calls[0][0]).toMatchObject({ data: { status: 'FAILED', error: 'El flujo está desactivado' } });
    expect(inbox.markUnreadFor).toHaveBeenCalled();
  });

  it('si un mensaje del flujo fue rechazado por el canal, cuenta como fallo aunque el flujo haya terminado', async () => {
    const { service, prisma, update } = setup({ due: [recordatorio({ kind: 'FLOW', automationId: 'a1', templateName: null, label: 'Bienvenida' })] });
    prisma.message.findFirst.mockResolvedValueOnce({ error: 'fuera de las 24 h' } as never);
    await service.runDue(ahora);
    expect(update.mock.calls[0][0]).toMatchObject({ data: { status: 'FAILED' } });
    expect((update.mock.calls[0][0] as { data: { error: string } }).data.error).toContain('fuera de las 24 h');
  });

  it('un error inesperado al enviar no tumba al programador: queda como fallo', async () => {
    const { service, inbox, update } = setup({ due: [recordatorio()] });
    inbox.sendTemplateForSystem.mockRejectedValueOnce(new Error('se cayó la base'));
    await expect(service.runDue(ahora)).resolves.toBe(1);
    expect(update.mock.calls[0][0]).toMatchObject({ data: { status: 'FAILED', error: 'se cayó la base' } });
  });

  it('un envío que quedó «enviándose» hace más de 10 min se marca fallido y no se repite', async () => {
    const { service, update, inbox } = setup({ stale: [recordatorio({ status: 'SENDING', claimedAt: new Date('2026-12-03T09:00:00Z') })] });
    await service.runDue(ahora);
    expect(update.mock.calls[0][0]).toMatchObject({ data: { status: 'FAILED' } });
    expect(inbox.sendTemplateForSystem).not.toHaveBeenCalled();
  });
});

describe('Datos que acepta la API', () => {
  it('plantilla o flujo con fecha ISO; la fecha pasa a ser Date', () => {
    const r = createSchema.safeParse({ kind: 'TEMPLATE', runAt: '2026-12-04T10:00:00-05:00', templateId: 't1' });
    expect(r.success).toBe(true);
    if (r.success) expect(r.data.runAt).toBeInstanceOf(Date);
    expect(createSchema.safeParse({ kind: 'FLOW', runAt: '2026-12-04T10:00:00Z', automationId: 'a1' }).success).toBe(true);
  });

  it('rechaza fechas mal escritas, tipos desconocidos y datos que faltan', () => {
    expect(createSchema.safeParse({ kind: 'TEMPLATE', runAt: 'mañana', templateId: 't1' }).success).toBe(false);
    expect(createSchema.safeParse({ kind: 'OTRO', runAt: '2026-12-04T10:00:00Z' }).success).toBe(false);
    expect(createSchema.safeParse({ kind: 'FLOW', runAt: '2026-12-04T10:00:00Z' }).success).toBe(false);
  });
});
