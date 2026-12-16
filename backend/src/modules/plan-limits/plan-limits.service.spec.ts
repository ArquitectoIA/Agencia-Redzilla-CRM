import { ForbiddenException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { LIMITE_AL_80 } from './plan-limits.constants.js';
import { PlanLimitsService, mensajeDeTope } from './plan-limits.service.js';

/** Base falsa: cuántos hay de cada cosa y qué fila de topes tiene el plan. */
function montar(uso: { canales?: { settings: unknown }[]; miembros?: number; invitaciones?: number; contactos?: number }, topes: { maxChannels: number; maxUsers: number; maxActiveContacts: number } | null = null, alertaNueva = true) {
  const prisma = {
    account: { findUnique: vi.fn(async () => ({ plan: 'Básico' })) },
    planLimit: { findUnique: vi.fn(async () => topes) },
    channelConnection: { findMany: vi.fn(async () => uso.canales ?? []) },
    membership: { count: vi.fn(async () => uso.miembros ?? 0) },
    invitation: { count: vi.fn(async () => uso.invitaciones ?? 0) },
    person: { count: vi.fn(async () => uso.contactos ?? 0) },
    planLimitAlert: { createMany: vi.fn(async () => ({ count: alertaNueva ? 1 : 0 })), deleteMany: vi.fn(async () => ({ count: 0 })) },
  };
  const events = { emit: vi.fn() };
  return { service: new PlanLimitsService(prisma as never, events as never), prisma, events };
}

describe('PlanLimitsService · topes y conteo (A5)', () => {
  it('sin fila en la tabla usa los topes del Básico: 1 número, 3 personas, 5.000 contactos', async () => {
    const { service } = montar({});
    expect((await service.topes('a1')).max).toEqual({ channels: 1, users: 3, contacts: 5000 });
  });

  it('con fila usa la de la tabla (la que edita A6)', async () => {
    const { service } = montar({}, { maxChannels: 2, maxUsers: 10, maxActiveContacts: 20_000 });
    expect((await service.topes('a1')).max).toEqual({ channels: 2, users: 10, contacts: 20_000 });
  });

  it('los canales simulados y los que no son WhatsApp no cuentan como número', async () => {
    const { service, prisma } = montar({ canales: [{ settings: { simulated: true } }, { settings: {} }, { settings: null }] });
    expect(await service.contar('a1', 'channels')).toBe(2);
    expect(prisma.channelConnection.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { accountId: 'a1', type: 'WHATSAPP' } }));
  });

  it('personas = activas + invitaciones pendientes y vigentes, de la cuenta', async () => {
    const { service, prisma } = montar({ miembros: 2, invitaciones: 1 });
    expect(await service.contar('a1', 'users')).toBe(3);
    expect(prisma.membership.count).toHaveBeenCalledWith({ where: { accountId: 'a1', isActive: true } });
    const inv = (prisma.invitation.count.mock.calls[0] as unknown as [{ where: Record<string, unknown> }])[0].where;
    expect(inv).toMatchObject({ accountId: 'a1', acceptedAt: null });
    expect(inv.expiresAt).toBeDefined();
  });

  it('contacto activo: sin fusionar y con alta o conversación en los últimos 90 días', async () => {
    const { service, prisma } = montar({ contactos: 7 });
    expect(await service.contar('a1', 'contacts')).toBe(7);
    const where = (prisma.person.count.mock.calls[0] as unknown as [{ where: { accountId: string; mergedIntoId: null; OR: unknown[] } }])[0].where;
    expect(where.accountId).toBe('a1');
    expect(where.mergedIntoId).toBeNull();
    expect(where.OR).toHaveLength(2);
  });
});

describe('PlanLimitsService.asegurarCupo', () => {
  it('deja pasar mientras quepa', async () => {
    const { service } = montar({ miembros: 2 });
    await expect(service.asegurarCupo('a1', 'users')).resolves.toBeUndefined();
  });

  it('en el tope no deja agregar y dice qué se alcanzó y cómo seguir', async () => {
    const { service } = montar({ miembros: 2, invitaciones: 1 });
    const error = await service.asegurarCupo('a1', 'users').catch((e) => e);
    expect(error).toBeInstanceOf(ForbiddenException);
    const body = error.getResponse() as { code: string; limit: string; message: string };
    expect(body).toMatchObject({ code: 'PLAN_LIMIT', limit: 'users' });
    expect(body.message).toContain('3 personas del equipo');
    expect(body.message).toContain('invitaciones pendientes');
    expect(body.message).toContain('Ayuda');
  });

  it('una cuenta que ya pasó el tope no puede agregar, pero nada se le quita', async () => {
    const { service, prisma } = montar({ contactos: 6000 });
    await expect(service.asegurarCupo('a1', 'contacts')).rejects.toBeInstanceOf(ForbiddenException);
    expect(await service.disponibles('a1', 'contacts')).toBe(0);
  });

  it('una carga que no cabe se rechaza entera y dice cuántos caben', async () => {
    const { service } = montar({ contactos: 4900 });
    const error = (await service.asegurarCupo('a1', 'contacts', 300).catch((e) => e)) as ForbiddenException;
    expect((error.getResponse() as { message: string }).message).toContain('solo deja agregar 100 más');
    await expect(service.asegurarCupo('a1', 'contacts', 100)).resolves.toBeUndefined();
  });

  it('el número de WhatsApp: con 1 conectado no deja otro', async () => {
    const { service } = montar({ canales: [{ settings: {} }] });
    await expect(service.asegurarCupo('a1', 'channels')).rejects.toBeInstanceOf(ForbiddenException);
  });
});

describe('PlanLimitsService · aviso del 80 %', () => {
  it('al 80 % avisa una sola vez', async () => {
    const { service, events } = montar({ contactos: 4000 });
    await service.avisarSiToca('a1', 'contacts');
    expect(events.emit).toHaveBeenCalledWith(LIMITE_AL_80, { accountId: 'a1', key: 'contacts', used: 4000, max: 5000 });
  });

  it('bajo el 80 % no avisa ni anota nada', async () => {
    const { service, events, prisma } = montar({ contactos: 3999 });
    await service.avisarSiToca('a1', 'contacts');
    expect(events.emit).not.toHaveBeenCalled();
    expect(prisma.planLimitAlert.createMany).not.toHaveBeenCalled();
  });

  it('si el aviso ya salió (otro proceso lo reclamó) no se repite', async () => {
    const { service, events } = montar({ contactos: 4500 }, null, false);
    await service.avisarSiToca('a1', 'contacts');
    expect(events.emit).not.toHaveBeenCalled();
  });

  it('con 3 personas y tope de 3 también avisa (100 % ≥ 80 %)', async () => {
    const { service, events } = montar({ miembros: 3 });
    await service.avisarSiToca('a1', 'users');
    expect(events.emit).toHaveBeenCalledOnce();
  });

  it('un fallo al avisar nunca llega a quien agregó el contacto', async () => {
    const { service, prisma } = montar({ contactos: 4500 });
    prisma.planLimitAlert.createMany.mockRejectedValue(new Error('caída'));
    await expect(service.avisarSiToca('a1', 'contacts')).resolves.toBeUndefined();
  });

  it('al consultar el uso, lo que bajó del 80 % deja su aviso listo para volver a salir', async () => {
    const { service, prisma } = montar({ miembros: 1, contactos: 5000 });
    const uso = await service.uso('a1');
    expect(uso.limits.find((l) => l.key === 'contacts')).toMatchObject({ level: 'full', percent: 100 });
    expect(uso.limits.find((l) => l.key === 'users')).toMatchObject({ level: 'ok', used: 1, max: 3 });
    expect(prisma.planLimitAlert.deleteMany).toHaveBeenCalledWith({ where: { accountId: 'a1', limitKey: { in: ['channels', 'users'] } } });
  });
});

describe('mensajeDeTope', () => {
  it('habla en singular con un solo número', () => {
    expect(mensajeDeTope('channels', 'Básico', 1)).toBe('Tu plan Básico incluye 1 número de WhatsApp y ya lo tienes. Para seguir, escribe a asistencia desde Ayuda y ampliamos tu plan.');
  });
});
