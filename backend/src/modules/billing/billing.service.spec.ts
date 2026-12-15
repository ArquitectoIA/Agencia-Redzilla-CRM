import { describe, expect, it, vi } from 'vitest';
import { BillingService } from './billing.service.js';
import { PAGO_CONFIRMADO, PAGO_FALLIDO } from './billing.constants.js';
import type { BoldEvent } from './bold-event.js';

const periodo = { plan: 'Básico', desde: new Date('2027-03-10'), hasta: new Date('2027-04-10'), eraDemo: true };

function montar(row: Record<string, unknown> | null = { id: 'p1', accountId: 'acc1', status: 'PENDING', amountCop: 80_000, months: 1 }) {
  const prisma = {
    subscriptionPayment: {
      findUnique: vi.fn().mockResolvedValue(row),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      update: vi.fn().mockResolvedValue({}),
      count: vi.fn().mockResolvedValue(0),
    },
  };
  const tenancy = { extendSubscription: vi.fn().mockResolvedValue(periodo) };
  const events = { emit: vi.fn() };
  const sender = { sendReceipt: vi.fn().mockResolvedValue(undefined) };
  const service = new BillingService(prisma as never, tenancy as never, { crearLink: vi.fn() } as never, events as never, sender as never);
  return { service, prisma, tenancy, events, sender };
}
const aprobado = (o: Partial<BoldEvent> = {}, total = 80_000): BoldEvent => ({ id: 'evt-1', type: 'SALE_APPROVED', data: { payment_id: 'bp-1', amount: { total }, metadata: { reference: 'ref-1' } }, ...o });

describe('BillingService.procesarAviso', () => {
  it('un pago aprobado activa la cuenta un mes, lo anota y avisa por el punto único', async () => {
    const { service, prisma, tenancy, events, sender } = montar();
    await service.procesarAviso(aprobado());
    expect(prisma.subscriptionPayment.updateMany).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'p1', status: { in: ['PENDING', 'REJECTED'] } }, data: expect.objectContaining({ status: 'APPROVED', boldEventId: 'evt-1' }) }));
    expect(tenancy.extendSubscription).toHaveBeenCalledWith('acc1', 1);
    expect(events.emit).toHaveBeenCalledWith(PAGO_CONFIRMADO, expect.objectContaining({ accountId: 'acc1', paymentId: 'p1', primerPago: true, periodEnd: periodo.hasta }));
    expect(sender.sendReceipt).toHaveBeenCalled();
  });

  it('un aviso repetido no suma otro mes', async () => {
    const { service, prisma, tenancy, events } = montar();
    prisma.subscriptionPayment.updateMany.mockResolvedValue({ count: 0 });
    await service.procesarAviso(aprobado());
    expect(tenancy.extendSubscription).not.toHaveBeenCalled();
    expect(events.emit).not.toHaveBeenCalled();
  });

  it('un aviso con un identificador ya usado en otro pago (choque único) se ignora sin sumar', async () => {
    const { service, prisma, tenancy } = montar();
    prisma.subscriptionPayment.updateMany.mockRejectedValue(Object.assign(new Error('unique'), { code: 'P2002' }));
    await service.procesarAviso(aprobado());
    expect(tenancy.extendSubscription).not.toHaveBeenCalled();
  });

  it('una referencia desconocida no activa nada', async () => {
    const { service, tenancy } = montar(null);
    await service.procesarAviso(aprobado());
    expect(tenancy.extendSubscription).not.toHaveBeenCalled();
  });

  it('un aviso sin referencia no activa nada', async () => {
    const { service, prisma, tenancy } = montar();
    await service.procesarAviso({ id: 'e', type: 'SALE_APPROVED', data: { amount: { total: 80_000 } } });
    expect(prisma.subscriptionPayment.findUnique).not.toHaveBeenCalled();
    expect(tenancy.extendSubscription).not.toHaveBeenCalled();
  });

  it('si el monto no es el del pago, no activa y lo deja marcado para revisar', async () => {
    const { service, prisma, tenancy } = montar();
    await service.procesarAviso(aprobado({}, 1_000));
    expect(tenancy.extendSubscription).not.toHaveBeenCalled();
    expect(prisma.subscriptionPayment.update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ status: 'MISMATCH' }) }));
  });

  it('si la cuenta no se pudo actualizar, el pago vuelve a pendiente y el error sube para que Bold reintente', async () => {
    const { service, prisma, tenancy } = montar();
    tenancy.extendSubscription.mockRejectedValue(new Error('base caída'));
    await expect(service.procesarAviso(aprobado())).rejects.toThrow('base caída');
    expect(prisma.subscriptionPayment.update).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'p1' }, data: expect.objectContaining({ status: 'PENDING', boldEventId: null }) }));
  });

  it('un pago rechazado se anota y avisa; no activa nada', async () => {
    const { service, prisma, tenancy, events } = montar();
    await service.procesarAviso({ id: 'evt-2', type: 'SALE_REJECTED', data: { payment_id: 'bp-1', metadata: { reference: 'ref-1' } } });
    expect(prisma.subscriptionPayment.updateMany).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ status: 'REJECTED' }) }));
    expect(tenancy.extendSubscription).not.toHaveBeenCalled();
    expect(events.emit).toHaveBeenCalledWith(PAGO_FALLIDO, expect.objectContaining({ accountId: 'acc1' }));
  });

  it('un pago ya aprobado no se vuelve rechazado por un aviso tardío', async () => {
    const { service, prisma, events } = montar();
    prisma.subscriptionPayment.updateMany.mockResolvedValue({ count: 0 });
    await service.procesarAviso({ id: 'evt-3', type: 'SALE_REJECTED', data: { metadata: { reference: 'ref-1' } } });
    expect(prisma.subscriptionPayment.updateMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ status: 'PENDING' }) }));
    expect(events.emit).not.toHaveBeenCalled();
  });

  it('otros tipos de aviso se ignoran', async () => {
    const { service, prisma } = montar();
    await service.procesarAviso({ id: 'e', type: 'VOID_APPROVED', data: { metadata: { reference: 'ref-1' } } });
    expect(prisma.subscriptionPayment.findUnique).not.toHaveBeenCalled();
  });

  it('si falla el correo del recibo, el pago sigue confirmado', async () => {
    const { service, sender, events } = montar();
    sender.sendReceipt.mockRejectedValue(new Error('sin correo'));
    await expect(service.procesarAviso(aprobado())).resolves.toBeUndefined();
    expect(events.emit).toHaveBeenCalledWith(PAGO_CONFIRMADO, expect.anything());
  });
});
