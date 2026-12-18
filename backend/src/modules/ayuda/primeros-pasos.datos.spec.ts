import { describe, expect, it, vi } from 'vitest';
import { ChannelsService } from '../channels/channels.service.js';
import { InboxService } from '../inbox/inbox.service.js';
import { UsersService } from '../users/users.service.js';

/** C2 · Las tres consultas que alimentan «Primeros pasos». Se llaman sobre el prototipo con una base de mentira. */
describe('Consultas de Primeros pasos (C2)', () => {
  describe('WhatsApp real', () => {
    const con = (canales: { settings: unknown }[]) => {
      const prisma = { channelConnection: { findMany: vi.fn(async () => canales) } };
      return { prisma, tiene: () => ChannelsService.prototype.tieneWhatsappReal.call({ prisma }, 'a1') as Promise<boolean> };
    };
    it('un número de práctica (simulado) no cuenta', async () => {
      expect(await con([{ settings: { simulated: true } }]).tiene()).toBe(false);
    });
    it('un número conectado de verdad cuenta', async () => {
      expect(await con([{ settings: { simulated: false, mode: 'api' } }]).tiene()).toBe(true);
    });
    it('sin canales no cuenta; práctica más real sí', async () => {
      expect(await con([]).tiene()).toBe(false);
      expect(await con([{ settings: { simulated: true } }, { settings: {} }]).tiene()).toBe(true);
    });
    it('pide solo canales de WhatsApp conectados de esa cuenta', async () => {
      const c = con([]);
      await c.tiene();
      expect(c.prisma.channelConnection.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { accountId: 'a1', type: 'WHATSAPP', status: 'CONNECTED' } }));
    });
  });

  describe('equipo', () => {
    const con = (personas: number, invitaciones: number) => {
      const prisma = { membership: { count: vi.fn(async () => personas) }, invitation: { count: vi.fn(async () => invitaciones) } };
      return { prisma, hay: () => UsersService.prototype.hayEquipo.call({ prisma }, 'a1') as Promise<boolean> };
    };
    it('solo el dueño y sin invitaciones: no hay equipo', async () => {
      expect(await con(1, 0).hay()).toBe(false);
    });
    it('otra persona activa: hay equipo', async () => {
      expect(await con(2, 0).hay()).toBe(true);
    });
    it('una invitación vigente cuenta', async () => {
      expect(await con(1, 1).hay()).toBe(true);
    });
    it('cuenta solo las personas activas de esa cuenta', async () => {
      const c = con(1, 0);
      await c.hay();
      expect(c.prisma.membership.count).toHaveBeenCalledWith({ where: { accountId: 'a1', isActive: true } });
    });
    it('la invitación que se mira es de esa cuenta, sin aceptar, vigente y no del propietario', async () => {
      const c = con(1, 0);
      await c.hay();
      expect(c.prisma.invitation.count).toHaveBeenCalledWith({ where: { accountId: 'a1', role: { not: 'OWNER' }, acceptedAt: null, expiresAt: { gt: expect.any(Date) } } });
    });
  });

  describe('primer mensaje', () => {
    const con = (hay: boolean) => {
      const prisma = { message: { findFirst: vi.fn(async () => (hay ? { id: 'm1' } : null)) } };
      return { prisma, hay: () => InboxService.prototype.hayMensajeDePersona.call({ prisma }, 'a1') as Promise<boolean> };
    };
    it('con un mensaje de una persona, cuenta', async () => {
      expect(await con(true).hay()).toBe(true);
    });
    it('sin mensajes, no cuenta', async () => {
      expect(await con(false).hay()).toBe(false);
    });
    it('solo mira mensajes de una persona (USER), de esa cuenta y sin notas', async () => {
      const c = con(false);
      await c.hay();
      expect(c.prisma.message.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { accountId: 'a1', senderType: 'USER', type: { not: 'NOTE' } } }));
    });
  });
});
