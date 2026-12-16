import { ForbiddenException, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { describe, expect, it, vi } from 'vitest';
import { PERMITIDO_BLOQUEADA, ROLES } from '../decorators/auth.decorators.js';
import { TenantContext } from '../context/tenant-context.js';
import { AccountGuard } from './account.guard.js';

const AYER = new Date(Date.now() - 86_400_000);
const MANANA = new Date(Date.now() + 86_400_000);

function montar(opts: { vence: Date | null; permitida?: boolean; admin?: boolean }) {
  const reflector = {
    getAllAndOverride: vi.fn((key: string) => (key === PERMITIDO_BLOQUEADA ? !!opts.permitida : key === ROLES ? [] : undefined)),
  } as unknown as Reflector;
  const prisma = {
    membership: { findUnique: vi.fn(async () => ({ role: 'OWNER', isActive: true, account: { status: 'ACTIVE' } })) },
    account: { findUnique: vi.fn(async () => ({ planVenceEl: opts.vence })) },
  };
  const req = { user: { id: 'u1', isPlatformAdmin: !!opts.admin }, headers: { 'x-account-id': 'a1' } };
  const ctx = { switchToHttp: () => ({ getRequest: () => req }), getHandler: () => 'h', getClass: () => 'c' } as unknown as ExecutionContext;
  const guard = new AccountGuard(reflector, prisma as never);
  return { guard, ctx };
}

describe('AccountGuard · cuenta bloqueada por falta de pago (A4)', () => {
  it('vencida: rechaza con el código CUENTA_BLOQUEADA lo que no está permitido', async () => {
    const { guard, ctx } = montar({ vence: AYER });
    const error = await TenantContext.open(() => guard.canActivate(ctx)).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ForbiddenException);
    expect((error as ForbiddenException).getResponse()).toMatchObject({ code: 'CUENTA_BLOQUEADA' });
  });

  it('vencida: deja pasar lo marcado (ver cuenta, pagar, desconectar) y lo anota en el contexto', async () => {
    const { guard, ctx } = montar({ vence: AYER, permitida: true });
    await TenantContext.open(async () => {
      await expect(guard.canActivate(ctx)).resolves.toBe(true);
      expect(TenantContext.current().bloqueada).toBe(true);
    });
  });

  it('al día o sin fecha: todo pasa y no queda bloqueada', async () => {
    for (const vence of [MANANA, null]) {
      const { guard, ctx } = montar({ vence });
      await TenantContext.open(async () => {
        await expect(guard.canActivate(ctx)).resolves.toBe(true);
        expect(TenantContext.current().bloqueada).toBe(false);
      });
    }
  });

  it('el administrador de la plataforma nunca queda bloqueado', async () => {
    const { guard, ctx } = montar({ vence: AYER, admin: true });
    await TenantContext.open(async () => {
      await expect(guard.canActivate(ctx)).resolves.toBe(true);
      expect(TenantContext.current().bloqueada).toBe(false);
    });
  });
});
