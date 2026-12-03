import { describe, expect, it, vi } from 'vitest';
import { TenantContext } from '../../common/context/tenant-context.js';
import { UsersService } from './users.service.js';

function setup(row: Record<string, unknown> | null = null) {
  const findUnique = vi.fn().mockResolvedValue(row);
  const upsert = vi.fn().mockImplementation(({ create, update }: { create: Record<string, unknown>; update: Record<string, unknown> }) =>
    Promise.resolve({ ...(row ?? create), ...update }),
  );
  const prisma = { userViewPreference: { findUnique, upsert } };
  const service = new UsersService(prisma as never, {} as never, {} as never, {} as never);
  const as = <T>(fn: () => Promise<T>) => TenantContext.run({ userId: 'u1', accountId: 'acc-1', role: 'ADVISOR', isPlatformAdmin: false }, fn);
  return { service, as, findUnique, upsert };
}

describe('Preferencias de vista por persona y cuenta', () => {
  it('sin nada guardado, devuelve «sin elegir» (null) para que decida el ancho de la pantalla', async () => {
    const { service, as } = setup(null);
    expect(await as(() => service.getViewPreferences())).toEqual({ ficha: null, menuCompacto: null });
  });

  it('lee solo lo de esta persona en esta cuenta', async () => {
    const { service, as, findUnique } = setup({ ficha: true, menuCompacto: false });
    expect(await as(() => service.getViewPreferences())).toEqual({ ficha: true, menuCompacto: false });
    expect(findUnique).toHaveBeenCalledWith(expect.objectContaining({ where: { userId_accountId: { userId: 'u1', accountId: 'acc-1' } } }));
  });

  it('guarda solo lo que llega y no pisa lo demás', async () => {
    const { service, as, upsert } = setup({ ficha: true, menuCompacto: true });
    await as(() => service.setViewPreferences({ ficha: false }));
    const arg = upsert.mock.calls[0]![0];
    expect(arg.where).toEqual({ userId_accountId: { userId: 'u1', accountId: 'acc-1' } });
    expect(arg.update).toEqual({ ficha: false });
    expect(arg.create).toMatchObject({ userId: 'u1', accountId: 'acc-1', ficha: false });
  });

  it('acepta volver a «sin elegir» (null)', async () => {
    const { service, as, upsert } = setup({ ficha: true, menuCompacto: true });
    await as(() => service.setViewPreferences({ menuCompacto: null }));
    expect(upsert.mock.calls[0]![0].update).toEqual({ menuCompacto: null });
  });
});
