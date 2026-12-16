import { ForbiddenException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { IdentityService } from './identity.service.js';

/** A5 · El tope de contactos frena el alta a mano, la API y la importación, pero nunca un mensaje que llega. */
function montar(hayCupo: boolean, existe = false) {
  const prisma = {
    personIdentifier: { findMany: vi.fn(async () => (existe ? [{ personId: 'p0' }] : [])), createMany: vi.fn(async () => ({ count: 0 })), create: vi.fn(), findFirst: vi.fn(async () => null) },
    person: { create: vi.fn(async () => ({ id: 'p1' })), updateMany: vi.fn(async () => ({ count: 0 })), findMany: vi.fn(async () => []) },
    tag: { findMany: vi.fn(async () => [{ id: 't1' }]) },
  };
  const limits = {
    asegurarCupo: vi.fn(async () => {
      if (!hayCupo) throw new ForbiddenException({ code: 'PLAN_LIMIT', message: 'tope' });
    }),
    avisarSiToca: vi.fn(async () => undefined),
  };
  const service = new IdentityService(prisma as never, { publish: vi.fn(), publishMany: vi.fn() } as never, { emit: vi.fn() } as never, {} as never, limits as never);
  return { service, prisma, limits };
}
const tel = [{ type: 'PHONE' as const, value: '573001112233' }];

describe('IdentityService · tope de contactos (A5)', () => {
  it('un mensaje que llega crea su contacto aunque la cuenta esté en el tope', async () => {
    const { service, prisma, limits } = montar(false);
    const r = await service.resolvePerson('a1', tel);
    expect(r).toEqual({ personId: 'p1', created: true });
    expect(prisma.person.create).toHaveBeenCalledOnce();
    expect(limits.asegurarCupo).not.toHaveBeenCalled();
    expect(limits.avisarSiToca).toHaveBeenCalledWith('a1', 'contacts');
  });

  it('un alta a mano o por API en el tope se rechaza y no crea nada', async () => {
    const { service, prisma } = montar(false);
    await expect(service.resolvePerson('a1', tel, { conTope: true })).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.person.create).not.toHaveBeenCalled();
  });

  it('si el contacto ya existe, el alta no cuenta como uno nuevo y no se frena', async () => {
    const { service, limits } = montar(false, true);
    const r = await service.resolvePerson('a1', tel, { conTope: true });
    expect(r.created).toBe(false);
    expect(limits.asegurarCupo).not.toHaveBeenCalled();
  });

  it('con cupo el alta a mano o por API crea y revisa el 80 %', async () => {
    const { service, limits } = montar(true);
    expect(await service.resolvePerson('a1', tel, { conTope: true })).toEqual({ personId: 'p1', created: true });
    expect(limits.asegurarCupo).toHaveBeenCalledWith('a1', 'contacts');
  });

  it('una importación donde casi todo ya existe pide cupo solo por los nuevos', async () => {
    const { service, limits, prisma } = montar(true);
    // 3 teléfonos: 2 ya son contactos de la cuenta y 1 es nuevo.
    prisma.personIdentifier.findMany.mockResolvedValue([
      { value: '573001112233', person: { id: 'p0', ownerId: null, mergedIntoId: null } },
      { value: '573001112244', person: { id: 'p9', ownerId: null, mergedIntoId: null } },
    ] as never);
    await service.importContacts('a1', [{ phone: '3001112233' }, { phone: '3001112244' }, { phone: '3001112255' }], { ownerId: null, tagId: 't1' }).catch(() => undefined);
    expect(limits.asegurarCupo).toHaveBeenCalledWith('a1', 'contacts', 1);
  });

  it('una importación que no cabe se rechaza entera, con los nuevos como cantidad pedida', async () => {
    const { service, prisma, limits } = montar(false);
    await expect(service.importContacts('a1', [{ phone: '3001112233' }, { phone: '3001112244' }], { ownerId: null, tagId: 't1' })).rejects.toBeInstanceOf(ForbiddenException);
    expect(limits.asegurarCupo).toHaveBeenCalledWith('a1', 'contacts', 2);
    expect(prisma.person.create).not.toHaveBeenCalled();
  });
});
