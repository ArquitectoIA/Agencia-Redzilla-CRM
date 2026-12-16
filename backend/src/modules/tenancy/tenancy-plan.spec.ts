import { describe, expect, it, vi } from 'vitest';
import { updateAccountPlanDueSchema, updateAccountPlanPeriodSchema, updateAccountPlanSchema } from './tenancy.schemas.js';
import { TenancyService } from './tenancy.service.js';
import type { PrismaService } from '../../infrastructure/prisma/prisma.service.js';
import type { CryptoService } from '../../infrastructure/crypto/crypto.service.js';
import type { PasswordService } from '../auth/password.service.js';
import type { AuditService } from '../audit/audit.service.js';
import type { ChannelsService } from '../channels/channels.service.js';
import type { AccountBootstrapService } from './account-bootstrap.service.js';

describe('plan de suscripción de la cuenta', () => {
  it('acepta un nombre corto y le quita los espacios de los bordes', () => {
    expect(updateAccountPlanSchema.parse({ plan: '  Profesional ' })).toEqual({ plan: 'Profesional' });
  });

  it('rechaza el plan vacío o demasiado largo', () => {
    expect(updateAccountPlanSchema.safeParse({ plan: '   ' }).success).toBe(false);
    expect(updateAccountPlanSchema.safeParse({ plan: 'x'.repeat(41) }).success).toBe(false);
  });

  it('guarda el plan en la cuenta y lo deja en la auditoría', async () => {
    const update = vi.fn().mockResolvedValue({ id: 'acc1', plan: 'Empresarial' });
    const log = vi.fn().mockResolvedValue(undefined);
    const service = new TenancyService(
      { account: { update } } as unknown as PrismaService,
      {} as CryptoService,
      {} as PasswordService,
      { log } as unknown as AuditService,
      {} as AccountBootstrapService,
      {} as ChannelsService,
    );

    await service.setAccountPlan('acc1', 'Empresarial');

    expect(update).toHaveBeenCalledWith({ where: { id: 'acc1' }, data: { plan: 'Empresarial' } });
    expect(log).toHaveBeenCalledWith('account.plan_changed', 'Account', 'acc1', { plan: 'Empresarial' });
  });

  it('acepta la fecha de corte como AAAA-MM-DD o null, y rechaza otros formatos', () => {
    expect(updateAccountPlanDueSchema.parse({ vence: '2027-01-15' })).toEqual({ vence: '2027-01-15' });
    expect(updateAccountPlanDueSchema.parse({ vence: null })).toEqual({ vence: null });
    expect(updateAccountPlanDueSchema.safeParse({ vence: '15/01/2027' }).success).toBe(false);
  });

  it('guarda la fecha de corte al mediodía UTC y deja la auditoría; null la quita', async () => {
    const update = vi.fn().mockResolvedValue({ id: 'acc1' });
    const log = vi.fn().mockResolvedValue(undefined);
    const service = new TenancyService(
      { account: { update } } as unknown as PrismaService,
      {} as CryptoService,
      {} as PasswordService,
      { log } as unknown as AuditService,
      {} as AccountBootstrapService,
      {} as ChannelsService,
    );

    await service.setAccountPlanDue('acc1', '2027-01-15');
    expect(update).toHaveBeenCalledWith({ where: { id: 'acc1' }, data: { planVenceEl: new Date('2027-01-15T12:00:00.000Z'), pruebaAvisoDia: 0 } });
    expect(log).toHaveBeenCalledWith('account.plan_due_changed', 'Account', 'acc1', { vence: '2027-01-15' });

    await service.setAccountPlanDue('acc1', null);
    expect(update).toHaveBeenLastCalledWith({ where: { id: 'acc1' }, data: { planVenceEl: null, pruebaAvisoDia: 0 } });
  });

  it('el periodo de renovación solo admite mensual, trimestral, semestral o anual', () => {
    expect(updateAccountPlanPeriodSchema.parse({ periodo: 'TRIMESTRAL' })).toEqual({ periodo: 'TRIMESTRAL' });
    expect(updateAccountPlanPeriodSchema.safeParse({ periodo: 'SEMANAL' }).success).toBe(false);
  });
});
