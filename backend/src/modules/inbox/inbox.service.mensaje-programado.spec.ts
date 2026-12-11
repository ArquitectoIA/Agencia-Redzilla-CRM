import { UnprocessableEntityException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { InboxService } from './inbox.service.js';
import { esClientIdReservado } from './inbox.types.js';
import { TenantContext } from '../../common/context/tenant-context.js';

/**
 * El siguiente mensaje programado sale como lo haría la persona que lo programó: mismas reglas de ventana, canal y
 * efectos que una respuesta a mano, pero revisando justo antes que el cliente no haya escrito mientras tanto.
 */
const programado = new Date('2026-12-11T10:00:00Z');

function setup(f: { membership?: { role: string } | null; lastInboundAt?: Date | null; conversation?: boolean } = {}) {
  const prisma = {
    membership: { findFirst: vi.fn(async () => (f.membership === undefined ? { role: 'ADVISOR' } : f.membership)) },
    conversation: { findFirst: vi.fn(async () => (f.conversation === false ? null : { lastInboundAt: f.lastInboundAt ?? null })) },
  };
  const service = new InboxService(prisma as never, { toAccount: vi.fn(), toUser: vi.fn() } as never, {} as never, {} as never, {} as never, {} as never);
  const scopes: unknown[] = [];
  const sendFromUser = vi.spyOn(service, 'sendFromUser').mockImplementation(async () => {
    scopes.push(TenantContext.current());
    return { id: 'm1', status: 'SENT' } as never;
  });
  return { service, prisma, sendFromUser, scopes };
}

describe('Enviar el siguiente mensaje programado', () => {
  it('lo envía como texto, a nombre de quien lo programó y con un identificador propio que evita duplicados', async () => {
    const { service, sendFromUser, scopes } = setup();
    const res = await service.sendScheduledText('acc-1', 'u7', 'c1', 'Hola, ¿pudo revisar la propuesta?', 'r1', programado);
    expect(res).toEqual({ sent: true });
    expect(sendFromUser).toHaveBeenCalledWith('c1', { type: 'TEXT', body: 'Hola, ¿pudo revisar la propuesta?', clientId: 'sm:r1' });
    expect(scopes[0]).toEqual({ userId: 'u7', accountId: 'acc-1', role: 'ADVISOR', isPlatformAdmin: false });
  });

  it('si el cliente escribió después de programarlo, no lo envía y lo dice', async () => {
    const { service, sendFromUser } = setup({ lastInboundAt: new Date('2026-12-11T10:05:00Z') });
    const res = await service.sendScheduledText('acc-1', 'u7', 'c1', 'Hola', 'r1', programado);
    expect(res).toMatchObject({ sent: false, clienteRespondio: true });
    expect(sendFromUser).not.toHaveBeenCalled();
  });

  it('si el cliente escribió antes de programarlo, sí se envía', async () => {
    const { service } = setup({ lastInboundAt: new Date('2026-12-11T09:00:00Z') });
    expect(await service.sendScheduledText('acc-1', 'u7', 'c1', 'Hola', 'r1', programado)).toEqual({ sent: true });
  });

  it('si quien lo programó ya no está activo en la cuenta, no sale', async () => {
    const { service, sendFromUser } = setup({ membership: null });
    const res = await service.sendScheduledText('acc-1', 'u7', 'c1', 'Hola', 'r1', programado);
    expect(res).toMatchObject({ sent: false });
    expect((res as { reason: string }).reason).toMatch(/ya no puede enviar/);
    expect(sendFromUser).not.toHaveBeenCalled();
  });

  it('si la conversación ya no existe, no sale', async () => {
    const { service, sendFromUser } = setup({ conversation: false });
    expect(await service.sendScheduledText('acc-1', 'u7', 'c1', 'Hola', 'r1', programado)).toEqual({ sent: false, reason: 'La conversación no existe' });
    expect(sendFromUser).not.toHaveBeenCalled();
  });

  it('con la ventana de 24 h cerrada no se manda texto libre y se devuelve el motivo', async () => {
    const { service, sendFromUser } = setup();
    sendFromUser.mockRejectedValue(new UnprocessableEntityException({ message: 'No se envió porque la ventana de 24 h cerró. Envía una plantilla.', code: 'WINDOW_CLOSED' }));
    expect(await service.sendScheduledText('acc-1', 'u7', 'c1', 'Hola', 'r1', programado)).toEqual({ sent: false, reason: 'No se envió porque la ventana de 24 h cerró. Envía una plantilla.' });
  });

  it('si el canal rechaza el mensaje, devuelve el motivo del canal', async () => {
    const { service, sendFromUser } = setup();
    sendFromUser.mockResolvedValue({ id: 'm1', status: 'FAILED', error: 'Número no válido' } as never);
    expect(await service.sendScheduledText('acc-1', 'u7', 'c1', 'Hola', 'r1', programado)).toEqual({ sent: false, reason: 'No se pudo entregar: Número no válido' });
  });
});

describe('Identificadores de envío reservados', () => {
  it('el prefijo del mensaje programado no lo puede usar ninguna persona ni la API', () => {
    expect(esClientIdReservado('sm:abc123')).toBe(true);
    expect(esClientIdReservado('bc:abc123')).toBe(true);
    expect(esClientIdReservado('cli-12345678')).toBe(false);
  });
});
