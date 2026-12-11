import { BadRequestException, NotFoundException } from '@nestjs/common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TenantContext } from '../../common/context/tenant-context.js';
import { ContactsBillingService, createPlanSchema, payPlanSchema, updatePlanSchema } from './contacts-billing.service.js';

const plan = (over: Partial<Record<string, unknown>> = {}) => ({ id: 'pl1', accountId: 'a1', personId: 'p1', name: 'Mensualidad', amount: 100_000, currency: 'COP', everyMonths: 1, dueDay: 15, nextDueAt: new Date('2026-12-15T00:00:00Z'), active: true, notes: null, createdAt: new Date('2026-01-01'), ...over });

function setup(rows: { plan?: object | null; ultimo?: object | null; payment?: object | null } = {}) {
  const prisma = {
    personPlan: {
      findMany: vi.fn(async () => [plan()]),
      findFirst: vi.fn(async ({ where }: { where: { accountId: string } }) => (where.accountId === 'a1' ? (rows.plan === undefined ? plan() : rows.plan) : null)),
      create: vi.fn(async ({ data }: { data: object }) => plan(data)),
      update: vi.fn(async ({ data }: { data: object }) => plan(data)),
      delete: vi.fn(async () => ({})),
    },
    personPayment: {
      findMany: vi.fn(async () => []),
      findFirst: vi.fn(async (args: { where: { id?: string; planId?: string } }) => (args.where.id ? (rows.payment === undefined ? null : rows.payment) : rows.ultimo === undefined ? null : rows.ultimo)),
      create: vi.fn(async ({ data }: { data: object }) => ({ id: 'pay1', ...data })),
      delete: vi.fn(async () => ({})),
    },
    $transaction: vi.fn(async (ops: Promise<unknown>[]) => Promise.all(ops)),
  };
  const audit = { log: vi.fn() };
  const service = new ContactsBillingService(prisma as never, audit as never);
  const as = <T>(fn: () => Promise<T>, accountId = 'a1') => TenantContext.run({ userId: 'u1', accountId, role: 'MANAGER', isPlatformAdmin: false }, fn);
  return { prisma, audit, service, as };
}

describe('ContactsBillingService', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-20T15:00:00Z')); // 10:00 en Bogotá
  });
  afterEach(() => vi.useRealTimers());

  it('el resumen dice cuánto se debe hoy por cobro y en total por moneda', async () => {
    const { service, prisma } = setup();
    prisma.personPlan.findMany.mockResolvedValueOnce([plan({ nextDueAt: new Date('2026-10-15T00:00:00Z') }), plan({ id: 'pl2', amount: 50, currency: 'USD', nextDueAt: new Date('2026-12-18T00:00:00Z') })] as never);
    const r = await service.overview('a1', 'p1');
    expect(r.plans[0]).toMatchObject({ state: 'OVERDUE', overdueCycles: 3, pending: 300_000 });
    expect(r.pending).toEqual({ COP: 300_000, USD: 50 });
    expect(prisma.personPlan.findMany.mock.calls[0][0].where).toMatchObject({ accountId: 'a1', personId: 'p1' });
  });

  it('crear un cobro guarda el día de corte de la fecha elegida y lo deja anotado', async () => {
    const { service, prisma, audit, as } = setup();
    await as(() => service.createPlan('p1', createPlanSchema.parse({ name: 'Plan Pro', amount: 80_000, nextDue: '2027-01-31' })));
    expect(prisma.personPlan.create.mock.calls[0][0].data).toMatchObject({ accountId: 'a1', personId: 'p1', dueDay: 31, everyMonths: 1, currency: 'COP', createdById: 'u1' });
    expect(audit.log).toHaveBeenCalledWith('person.plan.created', 'Person', 'p1', expect.objectContaining({ name: 'Plan Pro' }));
  });

  it('pagar un periodo corre la fecha de corte un mes y anota el pago', async () => {
    const { service, prisma, audit, as } = setup();
    await as(() => service.pay('p1', 'pl1', payPlanSchema.parse({})));
    expect(prisma.personPayment.create.mock.calls[0][0].data).toMatchObject({ accountId: 'a1', personId: 'p1', planId: 'pl1', amount: 100_000, cycles: 1, recordedById: 'u1' });
    expect((prisma.personPlan.update.mock.calls[0][0].data as { nextDueAt: Date }).nextDueAt.toISOString().slice(0, 10)).toBe('2027-01-15');
    expect(audit.log).toHaveBeenCalledWith('person.payment.recorded', 'Person', 'p1', expect.objectContaining({ nextDue: '2027-01-15' }));
  });

  it('pagar varios periodos suma el valor y corre el corte esos meses', async () => {
    const { service, prisma, as } = setup();
    await as(() => service.pay('p1', 'pl1', payPlanSchema.parse({ cycles: 3 })));
    expect(prisma.personPayment.create.mock.calls[0][0].data).toMatchObject({ amount: 300_000, cycles: 3 });
    expect((prisma.personPlan.update.mock.calls[0][0].data as { nextDueAt: Date }).nextDueAt.toISOString().slice(0, 10)).toBe('2027-03-15');
  });

  it('un pago no puede tener fecha futura', async () => {
    const { service, as } = setup();
    await expect(as(() => service.pay('p1', 'pl1', payPlanSchema.parse({ paidAt: '2026-12-25' })))).rejects.toBeInstanceOf(BadRequestException);
  });

  it('deshacer el último pago devuelve el corte al periodo anterior', async () => {
    const { service, prisma, audit, as } = setup({ plan: plan({ nextDueAt: new Date('2027-01-15T00:00:00Z') }), payment: { id: 'pay1', planId: 'pl1', cycles: 1, amount: 100_000, currency: 'COP' }, ultimo: { id: 'pay1' } });
    await as(() => service.undoPayment('p1', 'pay1'));
    expect(prisma.personPayment.delete).toHaveBeenCalled();
    expect((prisma.personPlan.update.mock.calls[0][0].data as { nextDueAt: Date }).nextDueAt.toISOString().slice(0, 10)).toBe('2026-12-15');
    expect(audit.log).toHaveBeenCalledWith('person.payment.undone', 'Person', 'p1', expect.anything());
  });

  it('solo se deshace el último pago de cada cobro', async () => {
    const { service, as } = setup({ payment: { id: 'viejo', planId: 'pl1', cycles: 1, amount: 1, currency: 'COP' }, ultimo: { id: 'nuevo' } });
    await expect(as(() => service.undoPayment('p1', 'viejo'))).rejects.toBeInstanceOf(BadRequestException);
  });

  it('aislamiento: un cobro de otra cuenta no se ve, no se cambia, no se borra y no se paga', async () => {
    const { service, prisma, as } = setup();
    await expect(as(() => service.updatePlan('p1', 'pl1', { name: 'X' }), 'otra')).rejects.toBeInstanceOf(NotFoundException);
    await expect(as(() => service.removePlan('p1', 'pl1'), 'otra')).rejects.toBeInstanceOf(NotFoundException);
    await expect(as(() => service.pay('p1', 'pl1', payPlanSchema.parse({})), 'otra')).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.personPlan.update).not.toHaveBeenCalled();
    expect(prisma.personPlan.delete).not.toHaveBeenCalled();
    expect(prisma.personPayment.create).not.toHaveBeenCalled();
    // y un pago de otra cuenta no se encuentra para deshacerlo
    const otro = setup({ payment: null });
    await expect(otro.as(() => otro.service.undoPayment('p1', 'pay1'), 'otra')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('el formato rechaza valores en cero, fechas inventadas y periodicidades raras', () => {
    expect(createPlanSchema.safeParse({ name: 'A', amount: 0, nextDue: '2027-01-01' }).success).toBe(false);
    expect(createPlanSchema.safeParse({ name: 'A', amount: 10, nextDue: '2027-02-31' }).success).toBe(false);
    expect(createPlanSchema.safeParse({ name: 'A', amount: 10, nextDue: '2027-01-01', everyMonths: 5 }).success).toBe(false);
    expect(createPlanSchema.safeParse({ name: 'A', amount: 10, nextDue: '2027-01-01', everyMonths: 3 }).success).toBe(true);
    expect(updatePlanSchema.safeParse({ active: false }).success).toBe(true);
  });
});
