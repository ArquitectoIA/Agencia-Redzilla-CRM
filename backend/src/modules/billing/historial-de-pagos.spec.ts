import { NotFoundException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { BillingService } from './billing.service.js';

function montar(existe = true) {
  const filas = [{ id: 'p2', status: 'APPROVED', amountCop: 80_000 }];
  const prisma = { subscriptionPayment: { findMany: vi.fn().mockResolvedValue(filas) } };
  const tenancy = { existe: vi.fn().mockResolvedValue(existe) };
  const service = new BillingService(prisma as never, tenancy as never, {} as never, {} as never);
  return { service, prisma, tenancy, filas };
}

describe('historial de pagos de una cuenta (A6)', () => {
  it('lista solo los pagos de esa cuenta, el más reciente primero', async () => {
    const { service, prisma, filas } = montar();
    const r = await service.historialDePagos('acc1');
    expect(r).toEqual({ items: filas });
    expect(prisma.subscriptionPayment.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { accountId: 'acc1' }, orderBy: { createdAt: 'desc' } }));
  });

  it('trae lo que el equipo necesita para revisar un pago: referencia, id de Bold, estado y periodo, pero no el enlace de pago', async () => {
    const { service, prisma } = montar();
    await service.historialDePagos('acc1');
    const { select } = prisma.subscriptionPayment.findMany.mock.calls[0]![0] as { select: Record<string, boolean> };
    expect(select).toMatchObject({ reference: true, boldPaymentId: true, status: true, amountCop: true, months: true, periodStart: true, periodEnd: true, paidAt: true, failureReason: true });
    expect(select).not.toHaveProperty('checkoutUrl');
  });

  it('una cuenta que no existe da 404 y no consulta pagos', async () => {
    const { service, prisma } = montar(false);
    await expect(service.historialDePagos('zz')).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.subscriptionPayment.findMany).not.toHaveBeenCalled();
  });
});
