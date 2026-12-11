import { BadRequestException, ConflictException, ForbiddenException, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { TenantContext } from '../../common/context/tenant-context.js';
import { RemindersService } from './reminders.service.js';
import { nextMessageSchema } from './reminders.controller.js';

/**
 * El «siguiente mensaje»: un texto libre que sale solo a la hora elegida. Como el texto libre solo vale con la ventana de
 * 24 h abierta, la hora tiene que caer antes de que cierre (con 2 minutos de margen). Solo hay uno activo por conversación.
 */
const ahora = new Date('2026-12-11T10:00:00Z');
const MIN = 60_000;
const HORA = 60 * MIN;

type Ventana = { applies: boolean; expiresAt: Date | null; isOpen: boolean };
const ventanaDe = (horasRestantes: number): Ventana => ({ applies: true, expiresAt: new Date(ahora.getTime() + horasRestantes * HORA), isOpen: true });

function setup(f: { member?: boolean; role?: 'ADVISOR' | 'VIEWER'; window?: Ventana; send?: { canSend: boolean; reason: string | null }; createError?: unknown; inboxError?: Error } = {}) {
  const create = vi.fn(async (args: Record<string, any>) => {
    if (f.createError) throw f.createError;
    return { id: 'r1', status: 'PENDING', ...args.data };
  });
  const updateMany = vi.fn(async (_a: Record<string, any>) => ({ count: 1 }));
  const findFirst = vi.fn(async (_a: Record<string, any>) => ({ id: 'r1', kind: 'TEXT', status: 'PENDING' }));
  const prisma: Record<string, any> = { scheduledReminder: { create, updateMany, findFirst, findMany: vi.fn(async () => []), update: vi.fn(async () => ({})) } };
  prisma.$transaction = vi.fn(async (fn: (tx: unknown) => unknown) => fn(prisma));
  const inbox = {
    get: vi.fn(async () => {
      if (f.inboxError) throw f.inboxError;
      return { id: 'c1', send: f.send ?? { canSend: true, reason: null }, window: f.window ?? ventanaDe(10) };
    }),
    addSystemNote: vi.fn(async () => ({})),
    markUnreadFor: vi.fn(async () => undefined),
    emitConversation: vi.fn(async () => undefined),
    hasActiveMembership: vi.fn(async () => f.member ?? true),
    sendScheduledText: vi.fn(async (..._a: unknown[]) => ({ sent: true }) as { sent: true } | { sent: false; reason: string; clienteRespondio?: true }),
  };
  const tasks = { dismissNextAction: vi.fn(async () => undefined) };
  const service = new RemindersService(prisma as never, inbox as never, {} as never, tasks as never);
  vi.useFakeTimers();
  vi.setSystemTime(ahora);
  const as = <T>(fn: () => Promise<T>) => TenantContext.run({ userId: 'u1', accountId: 'acc-1', role: f.role ?? 'ADVISOR', isPlatformAdmin: false }, fn);
  return { service, as, prisma, create, updateMany, findFirst, inbox, tasks };
}

afterEach(() => vi.useRealTimers());

const en = (horas: number) => new Date(ahora.getTime() + horas * HORA);

describe('Programar el siguiente mensaje', () => {
  it('guarda el texto de quien lo programó, pendiente, con su comienzo como nombre', async () => {
    const { service, as, create } = setup();
    await as(() => service.scheduleText('c1', { body: '  Hola, ¿pudo revisar la propuesta que le envié?  ', runAt: en(2) }));
    expect(create.mock.calls[0][0].data).toEqual({
      accountId: 'acc-1', conversationId: 'c1', createdById: 'u1', runAt: en(2), kind: 'TEXT',
      body: 'Hola, ¿pudo revisar la propuesta que le envié?', label: 'Hola, ¿pudo revisar la propuesta que le envié?',
    });
  });

  it('el nombre del mensaje se corta a 60 caracteres', async () => {
    const { service, as, create } = setup();
    await as(() => service.scheduleText('c1', { body: 'a'.repeat(200), runAt: en(2) }));
    expect(create.mock.calls[0][0].data.label).toHaveLength(60);
    expect(create.mock.calls[0][0].data.body).toHaveLength(200);
  });

  it('acepta la hora hasta 2 minutos antes del cierre de la ventana', async () => {
    const { service, as } = setup({ window: ventanaDe(5) });
    await expect(as(() => service.scheduleText('c1', { body: 'Hola', runAt: new Date(en(5).getTime() - 2 * MIN) }))).resolves.toBeTruthy();
  });

  it('rechaza una hora más tarde que ese tope y dice hasta cuándo se puede', async () => {
    const { service, as, create } = setup({ window: ventanaDe(5) });
    const err = await as(() => service.scheduleText('c1', { body: 'Hola', runAt: new Date(en(5).getTime() - MIN) })).catch((e) => e);
    expect(err).toBeInstanceOf(UnprocessableEntityException);
    expect(err.getResponse()).toMatchObject({ code: 'AFTER_WINDOW', until: new Date(en(5).getTime() - 2 * MIN).toISOString() });
    expect(create).not.toHaveBeenCalled();
  });

  it('si la ventana cierra en menos de 2 minutos ya no hay hora posible', async () => {
    const { service, as } = setup({ window: { applies: true, expiresAt: new Date(ahora.getTime() + MIN), isOpen: true } });
    const err = await as(() => service.scheduleText('c1', { body: 'Hola', runAt: en(0.01) })).catch((e) => e);
    expect(err.getResponse()).toMatchObject({ code: 'AFTER_WINDOW' });
  });

  it('con la ventana cerrada no se programa texto libre', async () => {
    const { service, as, create } = setup({ window: { applies: true, expiresAt: new Date(ahora.getTime() - HORA), isOpen: false } });
    const err = await as(() => service.scheduleText('c1', { body: 'Hola', runAt: en(1) })).catch((e) => e);
    expect(err).toBeInstanceOf(UnprocessableEntityException);
    expect(err.getResponse()).toMatchObject({ code: 'WINDOW_CLOSED' });
    expect(create).not.toHaveBeenCalled();
  });

  it('en un canal sin ventana de 24 h no hay tope de horas, solo el de un año', async () => {
    const { service, as } = setup({ window: { applies: false, expiresAt: null, isOpen: true } });
    await expect(as(() => service.scheduleText('c1', { body: 'Hola', runAt: en(24 * 10) }))).resolves.toBeTruthy();
    await expect(as(() => service.scheduleText('c1', { body: 'Hola', runAt: en(24 * 367) }))).rejects.toThrow('más de un año');
  });

  it('rechaza una hora que ya pasó, un texto vacío y uno demasiado largo', async () => {
    const { service, as } = setup();
    await expect(as(() => service.scheduleText('c1', { body: 'Hola', runAt: en(-1) }))).rejects.toThrow('todavía no hayan pasado');
    await expect(as(() => service.scheduleText('c1', { body: '   ', runAt: en(1) }))).rejects.toBeInstanceOf(BadRequestException);
    await expect(as(() => service.scheduleText('c1', { body: 'a'.repeat(4097), runAt: en(1) }))).rejects.toBeInstanceOf(BadRequestException);
  });

  it('respeta las razones por las que no se puede enviar a este chat (canal desconectado, sin destinatario, bloqueado)', async () => {
    const { service, as, create } = setup({ send: { canSend: false, reason: 'CHANNEL_DISCONNECTED' } });
    const err = await as(() => service.scheduleText('c1', { body: 'Hola', runAt: en(1) })).catch((e) => e);
    expect(err.getResponse()).toMatchObject({ code: 'CHANNEL_DISCONNECTED' });
    expect(create).not.toHaveBeenCalled();
  });

  it('quien no es miembro activo de la cuenta no puede programar: el mensaje saldría a su nombre', async () => {
    const { service, as, create, inbox } = setup({ member: false });
    await expect(as(() => service.scheduleText('c1', { body: 'Hola', runAt: en(1) }))).rejects.toThrow('Solo las personas del equipo');
    expect(inbox.hasActiveMembership).toHaveBeenCalledWith('acc-1', 'u1');
    expect(create).not.toHaveBeenCalled();
  });

  it('el observador no puede programar', async () => {
    const { service, as } = setup({ role: 'VIEWER' });
    await expect(as(() => service.scheduleText('c1', { body: 'Hola', runAt: en(1) }))).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('programar otro reemplaza al pendiente: cancela el anterior y crea el nuevo en una sola operación', async () => {
    const { service, as, prisma, updateMany, create } = setup();
    await as(() => service.scheduleText('c1', { body: 'Hola', runAt: en(1) }));
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(updateMany).toHaveBeenCalledWith({ where: { accountId: 'acc-1', conversationId: 'c1', kind: 'TEXT', status: 'PENDING' }, data: { status: 'CANCELED' } });
    expect(updateMany.mock.invocationCallOrder[0]).toBeLessThan(create.mock.invocationCallOrder[0]);
  });

  it('si el anterior se está enviando justo ahora, avisa en vez de duplicar', async () => {
    const { service, as } = setup({ createError: Object.assign(new Error('unique'), { code: 'P2002' }) });
    const err = await as(() => service.scheduleText('c1', { body: 'Hola', runAt: en(1) })).catch((e) => e);
    expect(err).toBeInstanceOf(ConflictException);
    // El choque puede venir de otra petición igual hecha a la vez, no solo de un envío en curso: el aviso no afirma lo uno ni lo otro.
    expect(err.message).toBe('Ya hay otro mensaje programado en proceso en este chat. Espera un momento y vuelve a intentarlo.');
  });

  it('cierra la tarea de siguiente acción que hubiera abierta (la pide a Tareas, sin tocar su tabla) y avisa a las pantallas', async () => {
    const { service, as, tasks, inbox } = setup();
    await as(() => service.scheduleText('c1', { body: 'Hola', runAt: en(1) }));
    expect(tasks.dismissNextAction).toHaveBeenCalledWith('acc-1', 'c1');
    expect(inbox.emitConversation).toHaveBeenCalledWith('acc-1', 'c1');
  });
});

describe('Ver y cancelar el siguiente mensaje', () => {
  it('muestra el pendiente o el que se está enviando de esa conversación', async () => {
    const { service, as, findFirst } = setup();
    await as(() => service.activeText('c1'));
    expect(findFirst.mock.calls[0][0].where).toEqual({ accountId: 'acc-1', conversationId: 'c1', kind: 'TEXT', status: { in: ['PENDING', 'SENDING'] } });
  });

  it('cancelarlo lo deja cancelado y avisa a las pantallas; si ya no está pendiente no falla', async () => {
    const { service, as, updateMany, findFirst, inbox } = setup();
    await as(() => service.cancelText('c1'));
    expect(updateMany).toHaveBeenCalledWith({ where: { accountId: 'acc-1', conversationId: 'c1', kind: 'TEXT', status: 'PENDING' }, data: { status: 'CANCELED' } });
    expect(inbox.emitConversation).toHaveBeenCalledWith('acc-1', 'c1');
    updateMany.mockResolvedValueOnce({ count: 0 });
    findFirst.mockResolvedValueOnce(null as never);
    await expect(as(() => service.cancelText('c1'))).resolves.toBeUndefined();
  });

  it('si el programador ya lo tomó (se está enviando), cancelar avisa que no se puede en vez de decir «cancelado»', async () => {
    const { service, as, updateMany, findFirst, inbox } = setup();
    updateMany.mockResolvedValueOnce({ count: 0 });
    findFirst.mockResolvedValueOnce({ id: 'r1', kind: 'TEXT', status: 'SENDING' });
    await expect(as(() => service.cancelText('c1'))).rejects.toBeInstanceOf(ConflictException);
    expect(findFirst.mock.calls[0][0].where).toEqual({ accountId: 'acc-1', conversationId: 'c1', kind: 'TEXT', status: 'SENDING' });
    expect(inbox.emitConversation).not.toHaveBeenCalled();
  });

  it('el observador no puede cancelar', async () => {
    const { service, as } = setup({ role: 'VIEWER' });
    await expect(as(() => service.cancelText('c1'))).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('una conversación de otra cuenta (o que esta persona no ve) no se puede ver, programar ni cancelar', async () => {
    const { service, as, create, updateMany, findFirst } = setup({ inboxError: new NotFoundException('Conversación no encontrada') });
    await expect(as(() => service.activeText('c1'))).rejects.toBeInstanceOf(NotFoundException);
    await expect(as(() => service.scheduleText('c1', { body: 'Hola', runAt: en(1) }))).rejects.toBeInstanceOf(NotFoundException);
    await expect(as(() => service.cancelText('c1'))).rejects.toBeInstanceOf(NotFoundException);
    expect(create).not.toHaveBeenCalled();
    expect(updateMany).not.toHaveBeenCalled();
    expect(findFirst).not.toHaveBeenCalled();
  });
});

describe('Datos que acepta la ruta', () => {
  it('pide texto de 1 a 4096 caracteres y una fecha con zona horaria', () => {
    expect(nextMessageSchema.safeParse({ body: 'Hola', runAt: '2026-12-11T12:00:00Z' }).success).toBe(true);
    expect(nextMessageSchema.safeParse({ body: '', runAt: '2026-12-11T12:00:00Z' }).success).toBe(false);
    expect(nextMessageSchema.safeParse({ body: 'a'.repeat(4097), runAt: '2026-12-11T12:00:00Z' }).success).toBe(false);
    expect(nextMessageSchema.safeParse({ body: 'Hola', runAt: '2026-12-11 12:00' }).success).toBe(false);
  });
});
