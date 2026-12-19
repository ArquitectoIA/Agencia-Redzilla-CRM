import { describe, expect, it, vi } from 'vitest';
import { entrarCuentaSchema } from './tenancy.schemas.js';
import { TenancyService } from './tenancy.service.js';
import type { PrismaService } from '../../infrastructure/prisma/prisma.service.js';
import type { AuditService } from '../audit/audit.service.js';
import type { AccountBootstrapService } from './account-bootstrap.service.js';

/** G3 · Toda acción del equipo sobre una cuenta deja quién la hizo (las rutas /admin no traen cuenta ni autor en el contexto). */
function build() {
  const logPlatform = vi.fn(async () => undefined);
  const prisma = {
    account: { update: vi.fn(async () => ({ id: 'a1' })), findUnique: vi.fn(async () => ({ id: 'a1', status: 'ACTIVE', plan: 'Básico', planVenceEl: null })), count: vi.fn(async () => 0) },
    agency: { create: vi.fn(async () => ({ id: 'ag1' })), update: vi.fn(async () => ({ id: 'ag1' })), count: vi.fn(async () => 0) },
    invitation: { create: vi.fn() },
    $transaction: vi.fn(async (fn: (tx: unknown) => unknown) => fn({ account: { create: vi.fn(async () => ({ id: 'a1' })) }, invitation: { create: vi.fn() } })),
  };
  const service = new TenancyService(prisma as unknown as PrismaService, { randomToken: () => 't', sha256: () => 'h' } as never, {} as never, { logPlatform } as unknown as AuditService, { bootstrap: vi.fn() } as unknown as AccountBootstrapService, {} as never);
  return { service, logPlatform, prisma };
}

describe('acciones del equipo con autor (G3)', () => {
  it('crear empresa anota quién la creó', async () => {
    const { service, logPlatform } = build();
    await service.createAccount({ agencyId: 'ag', name: 'Nueva', slug: 'nueva', ownerEmail: 'a@b.co', ownerName: 'A' } as never, 'op1');
    expect(logPlatform).toHaveBeenCalledWith('op1', 'account.created', 'Account', 'a1', undefined, { name: 'Nueva' });
  });

  it('plan, fecha y periodo anotan quién los cambió', async () => {
    const { service, logPlatform } = build();
    await service.setAccountPlan('a1', 'Pro', 'op1');
    await service.setAccountPlanDue('a1', '2027-02-01', 'op2');
    await service.setAccountPlanPeriod('a1', 'ANUAL', 'op3');
    expect(logPlatform).toHaveBeenCalledWith('op1', 'account.plan_changed', 'Account', 'a1', undefined, { plan: 'Pro' });
    expect(logPlatform).toHaveBeenCalledWith('op2', 'account.plan_due_changed', 'Account', 'a1', undefined, { vence: '2027-02-01' });
    expect(logPlatform).toHaveBeenCalledWith('op3', 'account.plan_period_changed', 'Account', 'a1', undefined, { periodo: 'ANUAL' });
  });

  it('crear agencia y cambiar su estado también se anotan (antes el estado no dejaba nada)', async () => {
    const { service, logPlatform } = build();
    await service.createAgency({ name: 'Ag', slug: 'ag', branding: {} } as never, 'op1');
    await service.setAgencyStatus('ag1', 'SUSPENDED', 'op1');
    expect(logPlatform).toHaveBeenCalledWith('op1', 'agency.created', 'Agency', 'ag1', undefined, { name: 'Ag' });
    expect(logPlatform).toHaveBeenCalledWith('op1', 'agency.status_changed', 'Agency', 'ag1', undefined, { status: 'SUSPENDED' });
  });

  it('entrar a una cuenta anota el motivo y quién entró', async () => {
    const { service, logPlatform } = build();
    await service.entrarACuenta('a1', 'Revisar la conexión de WhatsApp', 'op1');
    expect(logPlatform).toHaveBeenCalledWith('op1', 'account.entered', 'Account', 'a1', undefined, { motivo: 'Revisar la conexión de WhatsApp' });
  });

  it('entrar a una cuenta que no existe no anota nada', async () => {
    const { service, logPlatform, prisma } = build();
    prisma.account.findUnique.mockResolvedValueOnce(null as never);
    await expect(service.entrarACuenta('nada', 'Motivo válido', 'op1')).rejects.toThrow('No encontramos esa empresa');
    expect(logPlatform).not.toHaveBeenCalled();
  });

  it('entrar pide el motivo de verdad (5 letras o más)', () => {
    expect(entrarCuentaSchema.safeParse({}).success).toBe(false);
    expect(entrarCuentaSchema.safeParse({ motivo: 'abcd' }).success).toBe(false);
    expect(entrarCuentaSchema.safeParse({ motivo: '  abcde ' }).success).toBe(true);
  });
});
