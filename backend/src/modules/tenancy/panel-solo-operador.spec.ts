import { ForbiddenException, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { describe, expect, it, vi } from 'vitest';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import { PlatformAdminController } from './tenancy.controller.js';
import { BillingAdminController } from '../billing/billing.controller.js';
import { PlanCatalogAdminController } from '../plan-limits/plan-catalog.controller.js';
import { AdminAuditController } from '../admin-audit/admin-audit.controller.js';

vi.mock('../../config/env.js', () => ({ env: () => ({ JWT_ACCESS_SECRET: 'x'.repeat(32) }) }));

/** Todas las rutas (con su método HTTP) de un controlador, para probarlas una por una. */
function rutas(controlador: { prototype: object }) {
  const proto = controlador.prototype as Record<string, unknown>;
  return Object.getOwnPropertyNames(proto)
    .filter((n) => n !== 'constructor' && typeof proto[n] === 'function' && Reflect.getMetadata('method', proto[n] as object) !== undefined)
    .map((n) => ({ nombre: n, handler: proto[n] as () => unknown }));
}

function guardia(esOperador: boolean) {
  const jwt = { verifyAsync: vi.fn().mockResolvedValue({ sub: 'u1' }) };
  const prisma = { user: { findUnique: vi.fn().mockResolvedValue({ id: 'u1', email: 'a@b.co', name: 'A', isPlatformAdmin: esOperador, lockedUntil: null }) } };
  return new JwtAuthGuard(new Reflector(), jwt as never, prisma as never);
}

function contexto(controlador: { prototype: object }, handler: () => unknown): ExecutionContext {
  const req = { headers: { authorization: 'Bearer t' } as Record<string, string> };
  return { getHandler: () => handler, getClass: () => controlador, switchToHttp: () => ({ getRequest: () => req }) } as unknown as ExecutionContext;
}

describe.each([
  ['PlatformAdminController (empresas)', PlatformAdminController],
  ['BillingAdminController (pagos por empresa)', BillingAdminController],
  ['PlanCatalogAdminController (precio y topes de cada plan)', PlanCatalogAdminController],
  ['AdminAuditController (auditoría del equipo)', AdminAuditController],
])('%s: solo el operador de la plataforma', (_nombre, Controlador) => {
  const todas = rutas(Controlador);

  it('tiene rutas que probar', () => {
    expect(todas.length).toBeGreaterThan(0);
  });

  it.each(todas.map((r) => [r.nombre, r.handler] as const))('%s rechaza a quien no es operador con 403', async (_n, handler) => {
    await expect(guardia(false).canActivate(contexto(Controlador, handler))).rejects.toBeInstanceOf(ForbiddenException);
  });

  it.each(todas.map((r) => [r.nombre, r.handler] as const))('%s deja pasar al operador', async (_n, handler) => {
    await expect(guardia(true).canActivate(contexto(Controlador, handler))).resolves.toBe(true);
  });
});
