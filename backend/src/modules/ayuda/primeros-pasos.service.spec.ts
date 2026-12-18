import { describe, expect, it, vi } from 'vitest';
import { TenantContext } from '../../common/context/tenant-context.js';
import { PrimerosPasosService } from './primeros-pasos.service.js';

type Cuenta = { primerosPasosActivos: boolean; iaRevisadaAt: Date | null; primerosPasosCompletadosAt?: Date | null };
type Datos = { cuenta?: Cuenta | null; miembro?: boolean; whatsapp?: boolean; equipo?: boolean; mensaje?: boolean };

function build(d: Datos = {}) {
  const cuenta = d.cuenta === undefined ? { primerosPasosActivos: true, iaRevisadaAt: null } : d.cuenta;
  const prisma = {
    membership: { findFirst: vi.fn(async () => ((d.miembro ?? true) ? { id: 'm1' } : null)) },
    account: {
      findUnique: vi.fn(async () => cuenta),
      updateMany: vi.fn(async () => ({ count: 1 })),
    },
  };
  const channels = { tieneWhatsappReal: vi.fn(async () => d.whatsapp ?? false) };
  const users = { hayEquipo: vi.fn(async () => d.equipo ?? false) };
  const inbox = { hayMensajeDePersona: vi.fn(async () => d.mensaje ?? false) };
  const service = new PrimerosPasosService(prisma as never, channels as never, users as never, inbox as never);
  const como = <T>(fn: () => T, role: 'OWNER' | 'ADMIN' | 'ADVISOR' | 'VIEWER' = 'OWNER', accountId = 'a1') =>
    TenantContext.run({ userId: 'u1', accountId, role, isPlatformAdmin: false }, fn);
  return { service, prisma, channels, users, inbox, como };
}

describe('PrimerosPasosService (C2)', () => {
  it('cuenta nueva sin nada hecho: muestra los cinco pasos pendientes', async () => {
    const { service, como } = build();
    const r = await como(() => service.estado());
    expect(r).toEqual({
      visible: true,
      hechos: 0,
      total: 5,
      pasos: [
        { id: 'whatsapp', hecho: false },
        { id: 'ia', hecho: false },
        { id: 'equipo', hecho: false },
        { id: 'mensaje', hecho: false },
        { id: 'redzy', hecho: false },
      ],
    });
  });

  it('cada paso se marca solo al cumplirse', async () => {
    const { service, como } = build({ whatsapp: true, equipo: true });
    const r = await como(() => service.estado());
    expect(r.hechos).toBe(2);
    expect(r.pasos.filter((p) => p.hecho).map((p) => p.id)).toEqual(['whatsapp', 'equipo']);
  });

  it('abrir la IA cumple «revisar la IA» y «conocer a Redzy»', async () => {
    const { service, como } = build({ cuenta: { primerosPasosActivos: true, iaRevisadaAt: new Date() } });
    const r = await como(() => service.estado());
    expect(r.pasos.filter((p) => p.hecho).map((p) => p.id)).toEqual(['ia', 'redzy']);
  });

  it('con todo cumplido la lista desaparece', async () => {
    const { service, como } = build({ cuenta: { primerosPasosActivos: true, iaRevisadaAt: new Date() }, whatsapp: true, equipo: true, mensaje: true });
    const r = await como(() => service.estado());
    expect(r.visible).toBe(false);
    expect(r.hechos).toBe(5);
  });

  it('al completar los cinco anota la fecha de completada, solo en esa cuenta y solo si no la tenía', async () => {
    const { service, como, prisma } = build({ cuenta: { primerosPasosActivos: true, iaRevisadaAt: new Date() }, whatsapp: true, equipo: true, mensaje: true });
    await como(() => service.estado(), 'OWNER', 'cuenta-x');
    expect(prisma.account.updateMany).toHaveBeenCalledWith({ where: { id: 'cuenta-x', primerosPasosCompletadosAt: null }, data: { primerosPasosCompletadosAt: expect.any(Date) } });
  });

  it('con pasos pendientes no anota ninguna fecha de completada', async () => {
    const { service, como, prisma } = build({ whatsapp: true });
    await como(() => service.estado());
    expect(prisma.account.updateMany).not.toHaveBeenCalled();
  });

  it('con cuatro de cinco no se oculta la lista ni se anota fecha', async () => {
    const { service, como, prisma } = build({ cuenta: { primerosPasosActivos: true, iaRevisadaAt: new Date() }, whatsapp: true, equipo: true, mensaje: false });
    const r = await como(() => service.estado());
    expect(r.hechos).toBe(4);
    expect(r.visible).toBe(true);
    expect(prisma.account.updateMany).not.toHaveBeenCalled();
  });

  it('una cuenta que ya completó la lista no la vuelve a ver aunque un paso deje de cumplirse, y no se consulta nada más', async () => {
    const { service, como, channels, users, inbox } = build({ cuenta: { primerosPasosActivos: true, iaRevisadaAt: new Date(), primerosPasosCompletadosAt: new Date() }, whatsapp: false });
    expect((await como(() => service.estado())).visible).toBe(false);
    expect(channels.tieneWhatsappReal).not.toHaveBeenCalled();
    expect(users.hayEquipo).not.toHaveBeenCalled();
    expect(inbox.hayMensajeDePersona).not.toHaveBeenCalled();
  });

  it('las cuentas que ya existían (interruptor apagado) no ven la lista y no se consulta nada más', async () => {
    const { service, como, channels, users, inbox } = build({ cuenta: { primerosPasosActivos: false, iaRevisadaAt: null } });
    expect((await como(() => service.estado())).visible).toBe(false);
    expect(channels.tieneWhatsappReal).not.toHaveBeenCalled();
    expect(users.hayEquipo).not.toHaveBeenCalled();
    expect(inbox.hayMensajeDePersona).not.toHaveBeenCalled();
  });

  it('una cuenta que no existe no ve la lista', async () => {
    const { service, como } = build({ cuenta: null });
    expect((await como(() => service.estado())).visible).toBe(false);
  });

  it('un asesor o un observador invitado (sin membresía de propietario o administrador) no ve pasos de configuración', async () => {
    const { service, como, prisma } = build({ miembro: false });
    expect((await como(() => service.estado(), 'ADVISOR')).visible).toBe(false);
    expect(prisma.account.findUnique).not.toHaveBeenCalled();
  });

  it('quien entra como dueño sin ser del equipo (operador o agencia) no ve la lista ni la cumple', async () => {
    const { service, como, prisma } = build({ miembro: false });
    expect((await como(() => service.estado(), 'OWNER')).visible).toBe(false);
    expect(await como(() => service.iaRevisada(), 'OWNER')).toEqual({ registrada: false });
    expect(prisma.account.updateMany).not.toHaveBeenCalled();
  });

  it('la membresía que se busca es de esa persona, en esa cuenta, activa y de propietario o administrador', async () => {
    const { service, como, prisma } = build();
    await como(() => service.estado(), 'OWNER', 'cuenta-x');
    expect(prisma.membership.findFirst).toHaveBeenCalledWith({ where: { accountId: 'cuenta-x', userId: 'u1', isActive: true, role: { in: ['OWNER', 'ADMIN'] } }, select: { id: true } });
  });

  it('el administrador también ve la lista', async () => {
    const { service, como } = build();
    expect((await como(() => service.estado(), 'ADMIN')).visible).toBe(true);
  });

  it('consulta los datos solo de la cuenta activa', async () => {
    const { service, como, channels, users, inbox, prisma } = build();
    await como(() => service.estado(), 'OWNER', 'cuenta-x');
    expect(prisma.account.findUnique).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'cuenta-x' } }));
    expect(channels.tieneWhatsappReal).toHaveBeenCalledWith('cuenta-x');
    expect(users.hayEquipo).toHaveBeenCalledWith('cuenta-x');
    expect(inbox.hayMensajeDePersona).toHaveBeenCalledWith('cuenta-x');
  });

  it('abrir la IA anota la fecha solo en la cuenta activa y solo la primera vez', async () => {
    const { service, como, prisma } = build();
    expect(await como(() => service.iaRevisada(), 'OWNER', 'cuenta-x')).toEqual({ registrada: true });
    expect(prisma.account.updateMany).toHaveBeenCalledWith({ where: { id: 'cuenta-x', iaRevisadaAt: null }, data: { iaRevisadaAt: expect.any(Date) } });
  });

  it('un asesor que abre la IA no cambia nada', async () => {
    const { service, como, prisma } = build({ miembro: false });
    expect(await como(() => service.iaRevisada(), 'ADVISOR')).toEqual({ registrada: false });
    expect(prisma.account.updateMany).not.toHaveBeenCalled();
  });
});
