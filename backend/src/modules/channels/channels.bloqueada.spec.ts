import { ForbiddenException } from '@nestjs/common';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TenantContext } from '../../common/context/tenant-context.js';
import { ChannelsService } from './channels.service.js';

function montar(vence: Date | null) {
  const prisma = {
    channelConnection: {
      findFirst: vi.fn(async () => ({ id: 'c1', accountId: 'a1', type: 'WHATSAPP', credentials: null, status: 'CONNECTED' })),
      update: vi.fn(async () => ({ id: 'c1', accountId: 'a1', type: 'WHATSAPP', status: 'DISCONNECTED', credentials: null })),
    },
    account: { findUnique: vi.fn(async () => ({ planVenceEl: vence })) },
  };
  const service = new ChannelsService(prisma as never, {} as never, { log: vi.fn() } as never, [] as never);
  return { service, prisma };
}
const como = (bloqueada: boolean) => ({ userId: 'u1', accountId: 'a1', role: 'OWNER' as const, isPlatformAdmin: false, bloqueada });

describe('canales con la cuenta bloqueada (A4)', () => {
  it('bloqueada: solo se puede desconectar', async () => {
    const { service, prisma } = montar(new Date(Date.now() - 1000));
    await TenantContext.run(como(true), async () => {
      await expect(service.update('c1', { status: 'DISCONNECTED' })).resolves.toBeTruthy();
      expect(prisma.channelConnection.update).toHaveBeenCalledOnce();
      for (const cambio of [{ name: 'Otro' }, { status: 'CONNECTED' as const }, { status: 'DISCONNECTED' as const, accessToken: 'x' }]) {
        await expect(service.update('c1', cambio)).rejects.toBeInstanceOf(ForbiddenException);
      }
      expect(prisma.channelConnection.update).toHaveBeenCalledOnce();
    });
  });

  it('al día: se puede cambiar todo como siempre', async () => {
    const { service, prisma } = montar(null);
    await TenantContext.run(como(false), async () => {
      await service.update('c1', { name: 'Ventas' });
      expect(prisma.channelConnection.update).toHaveBeenCalledOnce();
    });
  });

  it('un envío de una cuenta vencida se rechaza aunque venga de un trabajo en segundo plano', async () => {
    const { service } = montar(new Date(Date.now() - 1000));
    const canal = { id: 'c1', accountId: 'a1', type: 'WHATSAPP' } as never;
    await expect(service.send(canal, { recipient: '57300', recipientType: 'PHONE' } as never, { type: 'TEXT', text: 'hola' } as never)).rejects.toBeInstanceOf(ForbiddenException);
  });
});

describe('el último seguro de los envíos recuerda 10 s, nunca más allá del vencimiento (A4)', () => {
  const canal = { id: 'c1', accountId: 'a1', type: 'WHATSAPP', settings: { simulated: true } } as never;
  const enviar = (s: ChannelsService) => s.send(canal, { recipient: '57300', recipientType: 'PHONE' } as never, { type: 'TEXT', text: 'hola' } as never);
  afterEach(() => vi.useRealTimers());

  it('una cuenta al día se lee una sola vez para varios envíos seguidos', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-16T15:00:00Z') });
    const { service, prisma } = montar(null);
    await enviar(service);
    await enviar(service);
    await enviar(service);
    expect(prisma.account.findUnique).toHaveBeenCalledOnce();
  });

  it('pasados los 10 s se vuelve a leer, y si ya venció se rechaza y no se recuerda', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-16T15:00:00Z') });
    const { service, prisma } = montar(null);
    await enviar(service);
    vi.setSystemTime(new Date('2026-12-16T15:00:11Z'));
    prisma.account.findUnique.mockResolvedValue({ planVenceEl: new Date('2026-12-16T15:00:05Z') });
    await expect(enviar(service)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(enviar(service)).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.account.findUnique).toHaveBeenCalledTimes(3);
  });

  it('lo recordado nunca vale más allá de la fecha de vencimiento', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-16T15:00:00Z') });
    const { service, prisma } = montar(new Date('2026-12-16T15:00:02Z'));
    await enviar(service);
    vi.setSystemTime(new Date('2026-12-16T15:00:03Z'));
    prisma.account.findUnique.mockResolvedValue({ planVenceEl: new Date('2026-12-16T15:00:02Z') });
    await expect(enviar(service)).rejects.toBeInstanceOf(ForbiddenException);
  });
});
