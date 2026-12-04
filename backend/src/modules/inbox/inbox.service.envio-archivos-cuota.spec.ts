import { describe, expect, it, vi } from 'vitest';
import { PayloadTooLargeException } from '@nestjs/common';
import { TenantContext } from '../../common/context/tenant-context.js';
import { InboxService, MAX_ALMACENADO_POR_CUENTA } from './inbox.service.js';

/** P1-6 etapa 1: el espacio de la cuenta, las subidas a la vez y repetir un envío con archivo. */
const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);

function setup(opts: { usado?: number; yaEnviado?: unknown; adjuntoCreado?: boolean } = {}) {
  const prisma = {
    message: { findFirst: vi.fn().mockResolvedValue(opts.yaEnviado ?? null) },
    messageAttachment: {
      create: vi.fn().mockResolvedValue({}), groupBy: vi.fn().mockResolvedValue([{ _max: { sizeBytes: opts.usado ?? 0 } }]),
      findFirst: vi.fn().mockResolvedValue(opts.adjuntoCreado ? { id: 'att' } : null),
    },
    conversation: { update: vi.fn().mockResolvedValue({}) },
    conversationUserState: { upsert: vi.fn().mockResolvedValue({}) },
    membership: { findFirst: vi.fn().mockResolvedValue({ createdAt: new Date() }) },
  };
  const storage = { save: vi.fn().mockResolvedValue('acc-1/abc'), remove: vi.fn().mockResolvedValue(undefined), read: vi.fn() };
  const service = new InboxService(prisma as never, { toAccount: vi.fn(), toUser: vi.fn() } as never, { publish: vi.fn() } as never, {} as never, {} as never, storage as never);
  vi.spyOn(service, 'get').mockResolvedValue({
    send: { canSend: true, reason: null },
    window: { isOpen: true },
    awaitingSince: null,
    slaDueAt: null,
    firstResponseAt: null,
    aiState: 'PAUSED',
    assigneeId: 'u1',
  } as never);
  const deliver = vi.spyOn(service, 'deliver').mockResolvedValue({ id: 'new1', status: 'SENT' } as never);
  const run = <T>(fn: () => Promise<T>) => TenantContext.run({ userId: 'u1', accountId: 'acc-1', role: 'ADVISOR', isPlatformAdmin: false }, fn);
  return { service, prisma, storage, deliver, run };
}
const enviar = (s: ReturnType<typeof setup>, extra: Record<string, unknown> = {}) => s.run(() => s.service.sendAttachment('c1', { data: PNG, mimeType: 'image/png', ...extra }));

describe('Espacio de la cuenta y subidas a la vez', () => {
  it('la cuota se cuenta solo con los archivos de esta cuenta', async () => {
    const s = setup();
    await enviar(s);
    expect(s.prisma.messageAttachment.groupBy).toHaveBeenCalledWith({ by: ['storageRef'], where: { accountId: 'acc-1', storageRef: { not: null } }, _max: { sizeBytes: true } });
  });

  it('dos subidas a la vez no pueden pasarse del tope juntas: la segunda cuenta lo que la primera ya reservó', async () => {
    const s = setup({ usado: MAX_ALMACENADO_POR_CUENTA - PNG.byteLength });
    let terminar: () => void = () => undefined;
    s.deliver.mockImplementationOnce(() => new Promise((r) => (terminar = () => r({ id: 'm1', status: 'SENT' } as never))));
    const primera = enviar(s);
    const segunda = enviar(s);
    await expect(segunda).rejects.toBeInstanceOf(PayloadTooLargeException);
    terminar();
    await primera;
    expect(s.storage.save).toHaveBeenCalledTimes(1);
  });

  it('al terminar el envío el lugar reservado se libera', async () => {
    const s = setup({ usado: MAX_ALMACENADO_POR_CUENTA - PNG.byteLength });
    await enviar(s);
    // La base (simulada) sigue diciendo lo mismo: si la reserva no se liberara, este segundo envío ya no cabría.
    await enviar(s);
    expect(s.storage.save).toHaveBeenCalledTimes(2);
  });

  it('si no se puede guardar el archivo, la reserva también se libera', async () => {
    const s = setup({ usado: MAX_ALMACENADO_POR_CUENTA - PNG.byteLength });
    s.storage.save.mockRejectedValueOnce(new Error('disco lleno'));
    await expect(enviar(s)).rejects.toThrow('disco lleno');
    await enviar(s);
    expect(s.storage.save).toHaveBeenCalledTimes(2);
  });
});

describe('Repetir un envío con archivo', () => {
  it('devuelve el mensaje que ya existe junto con su archivo, para que la pantalla no lo pierda', async () => {
    const s = setup({ yaEnviado: { id: 'viejo' } });
    await enviar(s, { clientId: 'cli-12345' });
    expect(s.prisma.message.findFirst).toHaveBeenCalledWith(expect.objectContaining({ include: { attachment: { select: { id: true, kind: true, mimeType: true, fileName: true } } } }));
  });

  it('dos peticiones iguales a la vez: la que pierde borra su copia y devuelve el mensaje ganador con su archivo', async () => {
    const s = setup();
    s.prisma.message.findFirst.mockResolvedValueOnce(null).mockResolvedValueOnce({ id: 'ganador', attachment: { id: 'a1' } } as never);
    s.deliver.mockRejectedValueOnce(Object.assign(new Error('unique'), { code: 'P2002' }));
    const r = await enviar(s, { clientId: 'cli-12345' });
    expect(r).toEqual({ id: 'ganador', attachment: { id: 'a1' } });
    expect(s.storage.remove).toHaveBeenCalledWith('acc-1', 'acc-1/abc');
  });

  it('si el envío falla después de crear el mensaje, el archivo se queda porque el mensaje lo usa', async () => {
    const s = setup({ adjuntoCreado: true });
    s.deliver.mockRejectedValueOnce(new Error('base caída al final'));
    await expect(enviar(s)).rejects.toThrow('base caída al final');
    expect(s.storage.remove).not.toHaveBeenCalled();
  });
});
