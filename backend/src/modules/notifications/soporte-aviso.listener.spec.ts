import { describe, expect, it, vi } from 'vitest';
import type { SoporteService } from '../soporte/soporte.service.js';
import type { UsersService } from '../users/users.service.js';
import { SoporteAvisoListener } from './soporte-aviso.listener.js';
import type { PushService } from './push.service.js';

function build(nuevo = true) {
  const soporte = { registrarPrimerPago: vi.fn(async () => ({ nuevo, cuenta: 'Sonrisa' })) };
  const users = { platformAdminIds: vi.fn(async () => ['p1', 'p2']) };
  const push = { sendToUserEverywhere: vi.fn(async () => ({ sent: 1, removed: 0 })) };
  const listener = new SoporteAvisoListener(soporte as unknown as SoporteService, users as unknown as UsersService, push as unknown as PushService);
  return { listener, soporte, users, push };
}
const pago = (primerPago: boolean) => ({ accountId: 'a1', paymentId: 'p', amountCop: 80000, months: 1, periodEnd: new Date(), primerPago });

describe('el primer pago avisa al equipo de la plataforma (A7)', () => {
  it('crea el pendiente y avisa a cada administrador de plataforma, sin filtrar por cuenta', async () => {
    const { listener, soporte, users, push } = build();
    await listener.onPago(pago(true));
    expect(soporte.registrarPrimerPago).toHaveBeenCalledWith('a1');
    expect(users.platformAdminIds).toHaveBeenCalledTimes(1);
    expect(push.sendToUserEverywhere.mock.calls.map((c: unknown[]) => c[0])).toEqual(['p1', 'p2']);
    expect(push.sendToUserEverywhere).toHaveBeenCalledWith('p1', expect.objectContaining({ url: '/admin/soporte', title: 'Crear grupo de soporte', body: expect.stringContaining('Sonrisa') }));
  });

  it('un pago que no es el primero no hace nada', async () => {
    const { listener, soporte, push } = build();
    await listener.onPago(pago(false));
    expect(soporte.registrarPrimerPago).not.toHaveBeenCalled();
    expect(push.sendToUserEverywhere).not.toHaveBeenCalled();
  });

  it('si el pendiente ya existía (aviso repetido) no vuelve a avisar', async () => {
    const { listener, push } = build(false);
    await listener.onPago(pago(true));
    expect(push.sendToUserEverywhere).not.toHaveBeenCalled();
  });

  it('un fallo al avisar a una persona no frena a las demás ni sube a quien publicó el pago', async () => {
    const { listener, push } = build();
    push.sendToUserEverywhere.mockRejectedValueOnce(new Error('sin red'));
    await expect(listener.onPago(pago(true))).resolves.toBeUndefined();
    expect(push.sendToUserEverywhere).toHaveBeenCalledTimes(2);
  });
});
