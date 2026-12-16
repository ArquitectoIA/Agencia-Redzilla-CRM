import { ForbiddenException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { TenantContext } from '../../common/context/tenant-context.js';
import { ChannelsService } from './channels.service.js';

/** A5 · Tope de números de WhatsApp: los de prueba no cuentan y reconectar el que ya existe nunca se impide. */
function montar(hayCupo: boolean) {
  const prisma = {
    channelConnection: {
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => ({ id: 'c1', ...data, settings: data.settings, credentials: null, status: 'CONNECTED' })),
      findFirst: vi.fn(async () => ({ id: 'c1', accountId: 'a1', type: 'WHATSAPP', credentials: null, status: 'DISCONNECTED' })),
      update: vi.fn(async () => ({ id: 'c1', accountId: 'a1', type: 'WHATSAPP', status: 'CONNECTED', credentials: null })),
    },
    account: { findUnique: vi.fn(async () => ({ planVenceEl: null })) },
  };
  const limits = {
    asegurarCupo: vi.fn(async () => {
      if (!hayCupo) throw new ForbiddenException({ code: 'PLAN_LIMIT', message: 'tope' });
    }),
    avisarSiToca: vi.fn(async () => undefined),
  };
  const crypto = { encrypt: (s: string) => s };
  const service = new ChannelsService(prisma as never, crypto as never, { log: vi.fn() } as never, [] as never, limits as never);
  return { service, prisma, limits };
}
const ctx = { userId: 'u1', accountId: 'a1', role: 'OWNER' as const, isPlatformAdmin: false };
const whatsapp = { type: 'WHATSAPP' as const, name: 'Ventas', externalId: '123', accessToken: 'tok' };

describe('canales · tope de números (A5)', () => {
  it('en el tope no deja conectar otro número y no crea nada', async () => {
    const { service, prisma } = montar(false);
    await TenantContext.run(ctx, async () => {
      await expect(service.create(whatsapp)).rejects.toBeInstanceOf(ForbiddenException);
    });
    expect(prisma.channelConnection.create).not.toHaveBeenCalled();
  });

  it('con cupo crea el número y revisa el aviso del 80 %', async () => {
    const { service, limits } = montar(true);
    await TenantContext.run(ctx, () => service.create(whatsapp));
    expect(limits.asegurarCupo).toHaveBeenCalledWith('a1', 'channels');
    expect(limits.avisarSiToca).toHaveBeenCalledWith('a1', 'channels');
  });

  it('un canal de prueba o de otro tipo no usa ni revisa el tope', async () => {
    const { service, prisma, limits } = montar(false);
    await TenantContext.run(ctx, async () => {
      await service.create({ type: 'WHATSAPP', name: 'Prueba', simulated: true });
      await service.create({ type: 'WEBCHAT', name: 'Web' });
    });
    expect(prisma.channelConnection.create).toHaveBeenCalledTimes(2);
    expect(limits.asegurarCupo).not.toHaveBeenCalled();
  });

  it('reconectar el número que ya existe no se impide aunque la cuenta esté en el tope', async () => {
    const { service, limits } = montar(false);
    await TenantContext.run(ctx, async () => {
      await expect(service.update('c1', { status: 'CONNECTED' })).resolves.toBeTruthy();
    });
    expect(limits.asegurarCupo).not.toHaveBeenCalled();
  });
});
