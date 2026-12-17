import { describe, expect, it, vi } from 'vitest';
import { TenantContext } from '../../common/context/tenant-context.js';
import { VideosVistosService } from './videos-vistos.service.js';

type Fila = { accountId: string; userId: string; videoId: string };

function build(inicial: Fila[] = []) {
  const filas = [...inicial];
  const prisma = {
    videoVisto: {
      findMany: vi.fn(async ({ where }) => filas.filter((f) => f.accountId === where.accountId && f.userId === where.userId)),
      upsert: vi.fn(async ({ where, create }) => {
        const k = where.accountId_userId_videoId;
        if (!filas.some((f) => f.accountId === k.accountId && f.userId === k.userId && f.videoId === k.videoId)) filas.push(create);
      }),
      deleteMany: vi.fn(async ({ where }) => {
        for (let i = filas.length - 1; i >= 0; i--) {
          const f = filas[i]!;
          if (f.accountId === where.accountId && f.userId === where.userId && f.videoId === where.videoId) filas.splice(i, 1);
        }
      }),
    },
  };
  const service = new VideosVistosService(prisma as never);
  const como = <T>(fn: () => T, userId = 'u1', accountId = 'a1') => TenantContext.run({ userId, accountId, role: 'ADVISOR', isPlatformAdmin: false }, fn);
  return { service, filas, como };
}

describe('VideosVistosService (C5)', () => {
  it('sin nada marcado devuelve la lista vacía', async () => {
    const { service, como } = build();
    expect(await como(() => service.ids())).toEqual({ ids: [] });
  });

  it('marcar como visto guarda el video de la persona y de la cuenta activa', async () => {
    const { service, filas, como } = build();
    await como(() => service.marcar('v1'));
    expect(filas).toEqual([{ accountId: 'a1', userId: 'u1', videoId: 'v1' }]);
    expect(await como(() => service.ids())).toEqual({ ids: ['v1'] });
  });

  it('marcar dos veces el mismo video no lo duplica', async () => {
    const { service, filas, como } = build();
    await como(() => service.marcar('v1'));
    await como(() => service.marcar('v1'));
    expect(filas).toHaveLength(1);
  });

  it('desmarcar quita solo ese video', async () => {
    const { service, como } = build([
      { accountId: 'a1', userId: 'u1', videoId: 'v1' },
      { accountId: 'a1', userId: 'u1', videoId: 'v2' },
    ]);
    await como(() => service.desmarcar('v1'));
    expect(await como(() => service.ids())).toEqual({ ids: ['v2'] });
  });

  it('cada persona y cada cuenta ve solo lo suyo (regla 7)', async () => {
    const { service, como } = build([
      { accountId: 'a1', userId: 'u1', videoId: 'v1' },
      { accountId: 'a1', userId: 'u2', videoId: 'v2' },
      { accountId: 'a2', userId: 'u1', videoId: 'v3' },
    ]);
    expect(await como(() => service.ids(), 'u1', 'a1')).toEqual({ ids: ['v1'] });
    expect(await como(() => service.ids(), 'u2', 'a1')).toEqual({ ids: ['v2'] });
    expect(await como(() => service.ids(), 'u1', 'a2')).toEqual({ ids: ['v3'] });
  });

  it('desmarcar no toca los videos de otra persona', async () => {
    const { service, filas, como } = build([{ accountId: 'a1', userId: 'u2', videoId: 'v1' }]);
    await como(() => service.desmarcar('v1'), 'u1', 'a1');
    expect(filas).toHaveLength(1);
  });
});
