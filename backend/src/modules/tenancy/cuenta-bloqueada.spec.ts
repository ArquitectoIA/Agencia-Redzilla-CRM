import { describe, expect, it } from 'vitest';
import { cuentaAlDia, cuentasBloqueadas, planVencido } from './cuenta-bloqueada.js';
import { TenancyService } from './tenancy.service.js';

const ahora = new Date('2026-12-16T15:00:00Z');

describe('cuenta bloqueada por fecha (A4)', () => {
  it('sin fecha nunca se bloquea', () => {
    expect(planVencido(null, ahora)).toBe(false);
    expect(planVencido(undefined, ahora)).toBe(false);
  });
  it('se bloquea el mismo día del vencimiento, sin días de gracia', () => {
    expect(planVencido(new Date('2026-12-16T15:00:00Z'), ahora)).toBe(true);
    expect(planVencido(new Date('2026-12-15T00:00:00Z'), ahora)).toBe(true);
  });
  it('con la fecha por llegar sigue al día; al pagar (fecha nueva) vuelve sola', () => {
    expect(planVencido(new Date('2026-12-16T15:00:01Z'), ahora)).toBe(false);
    expect(planVencido(new Date('2027-01-16T15:00:00Z'), ahora)).toBe(false);
  });
  it('el filtro de Prisma deja pasar sin fecha o con fecha futura', () => {
    expect(cuentaAlDia(ahora)).toEqual({ OR: [{ planVenceEl: null }, { planVenceEl: { gt: ahora } }] });
  });
});

describe('cuentasBloqueadas y la regla de las secuencias (A4)', () => {
  it('pregunta solo por las cuentas dadas y cuenta como vencida la que vence justo ahora (<=)', async () => {
    const findMany = vi.fn(async () => [{ id: 'a1' }]);
    await expect(cuentasBloqueadas({ account: { findMany } } as never, ['a1', 'a2'], ahora)).resolves.toEqual(['a1']);
    expect(findMany).toHaveBeenCalledWith({ where: { id: { in: ['a1', 'a2'] }, planVenceEl: { lte: ahora } }, select: { id: true } });
  });

  it('sin cuentas con algo pendiente no consulta nada', async () => {
    const findMany = vi.fn();
    await expect(cuentasBloqueadas({ account: { findMany } } as never, [], ahora)).resolves.toEqual([]);
    expect(findMany).not.toHaveBeenCalled();
  });

  it('canSendAutomatically: una cuenta activa con la fecha vencida no envía; al día o sin fecha, sí; suspendida, no', async () => {
    const con = (cuenta: object | null) => {
      const tenancy = Object.create(TenancyService.prototype) as TenancyService;
      Object.assign(tenancy, { prisma: { account: { findUnique: vi.fn(async () => cuenta) } } });
      return tenancy.canSendAutomatically('a1', ahora);
    };
    await expect(con({ status: 'ACTIVE', planVenceEl: new Date('2026-12-15T00:00:00Z') })).resolves.toBe(false);
    await expect(con({ status: 'ACTIVE', planVenceEl: ahora })).resolves.toBe(false);
    await expect(con({ status: 'ACTIVE', planVenceEl: new Date('2026-12-17T00:00:00Z') })).resolves.toBe(true);
    await expect(con({ status: 'ACTIVE', planVenceEl: null })).resolves.toBe(true);
    await expect(con({ status: 'SUSPENDED', planVenceEl: null })).resolves.toBe(false);
    await expect(con(null)).resolves.toBe(false);
  });
});

describe('al pagar una cuenta bloqueada, sus difusiones detenidas empiezan de nuevo su plazo (A4)', () => {
  const pagar = async (planVenceEl: Date | null) => {
    const prisma = {
      account: { findUniqueOrThrow: vi.fn(async () => ({ plan: 'Básico', planVenceEl })), update: vi.fn() },
      broadcast: { updateMany: vi.fn() },
    };
    const tenancy = Object.create(TenancyService.prototype) as TenancyService;
    Object.assign(tenancy, { prisma, audit: { logFor: vi.fn() } });
    await tenancy.extendSubscription('a1', 1, ahora);
    return prisma;
  };

  it('vencida: reinicia startedAt de las SENDING', async () => {
    const prisma = await pagar(new Date('2026-12-10T00:00:00Z'));
    expect(prisma.broadcast.updateMany).toHaveBeenCalledWith({ where: { accountId: 'a1', status: 'SENDING' }, data: { startedAt: ahora } });
  });

  it('al día: no toca las difusiones', async () => {
    const prisma = await pagar(new Date('2026-12-20T00:00:00Z'));
    expect(prisma.broadcast.updateMany).not.toHaveBeenCalled();
  });
});
