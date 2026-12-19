import { describe, expect, it, vi } from 'vitest';
import { TenancyService } from './tenancy.service.js';
import type { PrismaService } from '../../infrastructure/prisma/prisma.service.js';

const DIA = 86_400_000;
const AHORA = new Date('2027-03-10T15:00:00.000Z');
const venceEn = (dias: number) => new Date(AHORA.getTime() + (dias - 0.5) * DIA);

/** Cuentas en una «base» de juguete: `updateMany` solo cambia si la condición `pruebaAvisoDia < dia` se cumple, igual que la base real. */
function build(cuentas: { id: string; plan: string; planVenceEl: Date | null; pruebaAvisoDia: number; status?: string }[]) {
  const filas = cuentas.map((c) => ({ status: 'ACTIVE', ...c }));
  const prisma = {
    account: {
      findMany: vi.fn(async () => filas.filter((c) => c.status === 'ACTIVE')),
      updateMany: vi.fn(async ({ where, data }: { where: { id: string; pruebaAvisoDia: { lt: number } }; data: { pruebaAvisoDia: number } }) => {
        const fila = filas.find((c) => c.id === where.id && c.pruebaAvisoDia < where.pruebaAvisoDia.lt);
        if (!fila) return { count: 0 };
        fila.pruebaAvisoDia = data.pruebaAvisoDia;
        return { count: 1 };
      }),
    },
  };
  const service = new TenancyService(prisma as unknown as PrismaService, {} as never, {} as never, {} as never, {} as never, {} as never);
  return { service, prisma, filas };
}

describe('A2 · reclamar los avisos de la prueba (día 4 y día 5)', () => {
  it('el día 4 (quedan 2 días) reclama el aviso de esa cuenta', async () => {
    const { service } = build([{ id: 'a', plan: 'Demo', planVenceEl: venceEn(2), pruebaAvisoDia: 0 }]);
    expect(await service.reclamarAvisosDePrueba(AHORA)).toEqual([{ accountId: 'a', dia: 4 }]);
  });

  it('el día 5 (queda 1 día) reclama el aviso del día 5, aunque el del día 4 ya se hubiera enviado', async () => {
    const { service } = build([{ id: 'a', plan: 'Demo', planVenceEl: venceEn(1), pruebaAvisoDia: 4 }]);
    expect(await service.reclamarAvisosDePrueba(AHORA)).toEqual([{ accountId: 'a', dia: 5 }]);
  });

  it('no repite: una segunda vuelta no reclama lo ya reclamado', async () => {
    const { service } = build([{ id: 'a', plan: 'Demo', planVenceEl: venceEn(2), pruebaAvisoDia: 0 }]);
    await service.reclamarAvisosDePrueba(AHORA);
    expect(await service.reclamarAvisosDePrueba(AHORA)).toEqual([]);
  });

  it('dos relojes a la vez no reclaman dos veces el mismo aviso', async () => {
    const { service } = build([{ id: 'a', plan: 'Demo', planVenceEl: venceEn(2), pruebaAvisoDia: 0 }]);
    const [x, y] = await Promise.all([service.reclamarAvisosDePrueba(AHORA), service.reclamarAvisosDePrueba(AHORA)]);
    expect(x.length + y.length).toBe(1);
  });

  it('los días 1 a 3, una cuenta de pago o sin fecha no reciben aviso', async () => {
    const { service } = build([
      { id: 'dia3', plan: 'Demo', planVenceEl: venceEn(3), pruebaAvisoDia: 0 },
      { id: 'paga', plan: 'Básico', planVenceEl: venceEn(1), pruebaAvisoDia: 0 },
      { id: 'sinfecha', plan: 'Demo', planVenceEl: null, pruebaAvisoDia: 0 },
      { id: 'vencida', plan: 'Demo', planVenceEl: new Date(AHORA.getTime() - DIA), pruebaAvisoDia: 0 },
    ]);
    expect(await service.reclamarAvisosDePrueba(AHORA)).toEqual([]);
  });

  it('«DEMO» con otras mayúsculas también cuenta, y una cuenta suspendida no', async () => {
    const { service } = build([
      { id: 'mayus', plan: ' DEMO ', planVenceEl: venceEn(1), pruebaAvisoDia: 0 },
      { id: 'susp', plan: 'Demo', planVenceEl: venceEn(1), pruebaAvisoDia: 0, status: 'SUSPENDED' },
    ]);
    expect(await service.reclamarAvisosDePrueba(AHORA)).toEqual([{ accountId: 'mayus', dia: 5 }]);
  });

  it('cada cuenta se reclama por separado y solo con su propio id', async () => {
    const { service, prisma } = build([
      { id: 'a', plan: 'Demo', planVenceEl: venceEn(2), pruebaAvisoDia: 0 },
      { id: 'b', plan: 'Demo', planVenceEl: venceEn(1), pruebaAvisoDia: 0 },
    ]);
    expect(await service.reclamarAvisosDePrueba(AHORA)).toEqual([
      { accountId: 'a', dia: 4 },
      { accountId: 'b', dia: 5 },
    ]);
    expect(prisma.account.updateMany).toHaveBeenCalledWith({ where: { id: 'a', pruebaAvisoDia: { lt: 4 } }, data: { pruebaAvisoDia: 4 } });
    expect(prisma.account.updateMany).toHaveBeenCalledWith({ where: { id: 'b', pruebaAvisoDia: { lt: 5 } }, data: { pruebaAvisoDia: 5 } });
  });
});

describe('A2 · lo que se le pide a la base y la creación de la cuenta', () => {
  it('pide solo cuentas activas, en prueba y sin vencer: el filtro va en la consulta, no solo en el código', async () => {
    const { service, prisma } = build([]);
    await service.reclamarAvisosDePrueba(AHORA);
    expect(prisma.account.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { status: 'ACTIVE', planVenceEl: { gt: AHORA }, plan: { contains: 'demo', mode: 'insensitive' } } }),
    );
  });

  it('C1 · una cuenta nueva se crea en plan Demo y vence a los 5 días', async () => {
    const create = vi.fn(async ({ data }: { data: object }) => ({ id: 'nueva', ...data }));
    const tx = { account: { create }, invitation: { create: vi.fn() }, membership: { create: vi.fn() }, user: { findUnique: vi.fn(), create: vi.fn() } };
    const prisma = { agency: { count: vi.fn() }, account: { count: vi.fn(async () => 0) }, $transaction: vi.fn(async (fn: (t: typeof tx) => unknown) => fn(tx)) };
    const service = new TenancyService(
      prisma as unknown as PrismaService,
      { randomToken: () => 't', sha256: () => 'h' } as never,
      {} as never,
      { logPlatform: vi.fn() } as never,
      { bootstrap: vi.fn() } as never,
      {} as never,
    );
    const antes = Date.now();
    await service.createAccount({ agencyId: 'ag', name: 'Nueva', slug: 'nueva', ownerEmail: 'a@b.co', ownerName: 'A' } as never, 'op1');
    const { plan, planVenceEl } = create.mock.calls[0]![0].data as { plan: string; planVenceEl: Date };
    expect(plan).toBe('Demo');
    const dias = (planVenceEl.getTime() - antes) / DIA;
    expect(dias).toBeGreaterThan(4.99);
    expect(dias).toBeLessThan(5.01);
  });
});
