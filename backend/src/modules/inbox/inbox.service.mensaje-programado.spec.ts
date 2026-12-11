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

function setup(f: { sent?: boolean; membership?: { role: string } | null; lastInboundAt?: Date | null; conversation?: boolean } = {}) {
  const prisma = {
    membership: { findFirst: vi.fn(async () => (f.membership === undefined ? { role: 'ADVISOR' } : f.membership)), count: vi.fn(async () => (f.membership === null ? 0 : 1)) },
    message: { findFirst: vi.fn(async () => (f.sent ? { id: 'm1' } : null)) },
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

  it('solo cuenta una membresía activa de esa cuenta y de esa persona', async () => {
    const { service, prisma } = setup();
    await service.sendScheduledText('acc-1', 'u7', 'c1', 'Hola', 'r1', programado);
    expect(prisma.membership.findFirst).toHaveBeenCalledWith({ where: { accountId: 'acc-1', userId: 'u7', isActive: true }, select: { role: true } });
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

  it('un error interno no se cuenta al equipo: solo los motivos de negocio llegan a la nota del chat', async () => {
    const { service, sendFromUser } = setup();
    sendFromUser.mockRejectedValue(new Error('connect ECONNREFUSED 127.0.0.1:5432 — select * from "Message" where body = \'secreto\''));
    expect(await service.sendScheduledText('acc-1', 'u7', 'c1', 'Hola', 'r1', programado)).toEqual({ sent: false, reason: 'Error interno al enviar el mensaje' });
  });

  it('si el canal rechaza el mensaje, devuelve el motivo del canal', async () => {
    const { service, sendFromUser } = setup();
    sendFromUser.mockResolvedValue({ id: 'm1', status: 'FAILED', error: 'Número no válido' } as never);
    expect(await service.sendScheduledText('acc-1', 'u7', 'c1', 'Hola', 'r1', programado)).toEqual({ sent: false, reason: 'No se pudo entregar: Número no válido' });
  });
});

describe('Datos de apoyo del mensaje programado', () => {
  it('es miembro activo solo si hay una membresía activa de esa persona en esa cuenta', async () => {
    const dentro = setup();
    expect(await dentro.service.hasActiveMembership('acc-1', 'u7')).toBe(true);
    expect(dentro.prisma.membership.count).toHaveBeenCalledWith({ where: { accountId: 'acc-1', userId: 'u7', isActive: true } });
    expect(await setup({ membership: null }).service.hasActiveMembership('acc-1', 'u7')).toBe(false);
  });

  it('el mensaje ya salió si existe uno con su identificador y no falló', async () => {
    const yaSalio = setup({ sent: true });
    expect(await yaSalio.service.scheduledTextWasSent('acc-1', 'c1', 'r1')).toBe(true);
    expect(yaSalio.prisma.message.findFirst).toHaveBeenCalledWith({ where: { accountId: 'acc-1', conversationId: 'c1', clientId: 'sm:r1', status: { not: 'FAILED' } }, select: { id: true } });
    expect(await setup().service.scheduledTextWasSent('acc-1', 'c1', 'r1')).toBe(false);
  });
});

describe('Identificadores de envío reservados', () => {
  it('el prefijo del mensaje programado no lo puede usar ninguna persona ni la API', () => {
    expect(esClientIdReservado('sm:abc123')).toBe(true);
    expect(esClientIdReservado('bc:abc123')).toBe(true);
    expect(esClientIdReservado('cli-12345678')).toBe(false);
  });
});
