import { ForbiddenException, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { describe, expect, it, vi } from 'vitest';
import { TenantContext } from '../context/tenant-context.js';
import { AccountGuard } from './account.guard.js';

/** G3 · El operador que no es miembro de la cuenta solo entra si anotó el motivo; el servidor lo exige. */
function montar(opts: { esMiembro?: boolean; esOperador?: boolean; entradas?: number }) {
  const reflector = { getAllAndOverride: vi.fn(() => undefined) } as unknown as Reflector;
  const count = vi.fn(async () => (opts.esOperador === false ? 0 : 1));
  const prisma = {
    membership: { findUnique: vi.fn(async () => (opts.esMiembro ? { role: 'OWNER', isActive: true, account: { status: 'ACTIVE' } } : null)) },
    account: { count, findUnique: vi.fn(async () => ({ planVenceEl: null })) },
    auditLog: { count: vi.fn(async () => opts.entradas ?? 0) },
  };
  const req = { user: { id: 'op1', isPlatformAdmin: opts.esOperador ?? true }, headers: { 'x-account-id': 'a1' } };
  const ctx = { switchToHttp: () => ({ getRequest: () => req }), getHandler: () => 'h', getClass: () => 'c' } as unknown as ExecutionContext;
  return { guard: new AccountGuard(reflector, prisma as never), ctx, prisma };
}

describe('AccountGuard · entrar a una cuenta con motivo (G3)', () => {
  it('el operador sin motivo anotado se rechaza con ENTRADA_SIN_MOTIVO', async () => {
    const { guard, ctx } = montar({ entradas: 0 });
    const error = await TenantContext.open(() => guard.canActivate(ctx)).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ForbiddenException);
    expect((error as ForbiddenException).getResponse()).toMatchObject({ code: 'ENTRADA_SIN_MOTIVO' });
  });

  it('pregunta por ESE operador y ESA cuenta, no por otra entrada', async () => {
    const { guard, ctx, prisma } = montar({ entradas: 1 });
    await TenantContext.open(() => guard.canActivate(ctx));
    expect(prisma.auditLog.count).toHaveBeenCalledWith({ where: expect.objectContaining({ action: 'account.entered', actorId: 'op1', entity: 'Account', entityId: 'a1' }) });
  });

  it('una cuenta que no existe da «sin acceso», no pide motivo', async () => {
    const { guard, ctx, prisma } = montar({ entradas: 0 });
    prisma.account.count.mockResolvedValue(0);
    const error = await TenantContext.open(() => guard.canActivate(ctx)).catch((e: unknown) => e);
    expect((error as ForbiddenException).message).toMatch(/No tienes acceso/);
  });

  it('el operador con la entrada anotada pasa como propietario', async () => {
    const { guard, ctx } = montar({ entradas: 1 });
    await TenantContext.open(async () => {
      await expect(guard.canActivate(ctx)).resolves.toBe(true);
      expect(TenantContext.current().role).toBe('OWNER');
    });
  });

  it('el operador que es miembro de su propia cuenta pasa sin motivo', async () => {
    const { guard, ctx, prisma } = montar({ esMiembro: true, entradas: 0 });
    await TenantContext.open(async () => {
      await expect(guard.canActivate(ctx)).resolves.toBe(true);
      expect(prisma.auditLog.count).not.toHaveBeenCalled();
    });
  });

  it('quien no es operador ni miembro sigue sin entrar (otra cuenta no pasa)', async () => {
    const { guard, ctx } = montar({ esOperador: false, entradas: 5 });
    const error = await TenantContext.open(() => guard.canActivate(ctx)).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ForbiddenException);
    expect((error as ForbiddenException).message).toMatch(/No tienes acceso/);
  });
});
