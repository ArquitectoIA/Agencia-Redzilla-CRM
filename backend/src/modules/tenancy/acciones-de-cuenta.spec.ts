import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { activarCuentaSchema, extenderPruebaSchema, suspenderCuentaSchema } from './tenancy.schemas.js';
import { TenancyService } from './tenancy.service.js';
import type { PrismaService } from '../../infrastructure/prisma/prisma.service.js';
import type { CryptoService } from '../../infrastructure/crypto/crypto.service.js';
import type { PasswordService } from '../auth/password.service.js';
import type { AuditService } from '../audit/audit.service.js';
import type { ChannelsService } from '../channels/channels.service.js';
import type { AccountBootstrapService } from './account-bootstrap.service.js';

const ahora = new Date('2027-01-10T15:00:00.000Z');
const en = (dias: number) => new Date(ahora.getTime() + dias * 86_400_000);

type Cuenta = { id: string; status: string; plan: string; planVenceEl: Date | null };

function build(cuenta: Cuenta | null) {
  const update = vi.fn(async ({ data }: { data: Record<string, unknown> }) => ({ ...cuenta, ...data }));
  const updateMany = vi.fn(async () => ({ count: 0 }));
  const logPlatform = vi.fn(async () => undefined);
  const service = new TenancyService(
    { account: { findUnique: vi.fn(async () => cuenta), update }, broadcast: { updateMany } } as unknown as PrismaService,
    {} as CryptoService,
    {} as PasswordService,
    { logPlatform } as unknown as AuditService,
    {} as AccountBootstrapService,
    {} as ChannelsService,
  );
  return { service, update, updateMany, logPlatform };
}

describe('esquemas de las acciones del equipo (A6)', () => {
  it('piden un motivo de verdad: sin motivo o con uno de relleno se rechaza', () => {
    expect(suspenderCuentaSchema.safeParse({}).success).toBe(false);
    expect(suspenderCuentaSchema.safeParse({ motivo: '   ' }).success).toBe(false);
    expect(suspenderCuentaSchema.safeParse({ motivo: 'ok' }).success).toBe(false);
    // El borde: 4 letras no alcanzan, 5 sí.
    expect(suspenderCuentaSchema.safeParse({ motivo: 'abcd' }).success).toBe(false);
    expect(suspenderCuentaSchema.safeParse({ motivo: 'abcde' }).success).toBe(true);
    expect(suspenderCuentaSchema.safeParse({ motivo: 'a'.repeat(301) }).success).toBe(false);
    expect(suspenderCuentaSchema.parse({ motivo: '  Contracargo del pago  ' })).toEqual({ motivo: 'Contracargo del pago' });
  });

  it('extender la prueba acepta de 1 a 30 días enteros', () => {
    const motivo = 'Pidió más tiempo para probar';
    expect(extenderPruebaSchema.safeParse({ dias: 0, motivo }).success).toBe(false);
    expect(extenderPruebaSchema.safeParse({ dias: 31, motivo }).success).toBe(false);
    expect(extenderPruebaSchema.safeParse({ dias: 2.5, motivo }).success).toBe(false);
    expect(extenderPruebaSchema.parse({ dias: 7, motivo })).toEqual({ dias: 7, motivo });
    // Los dos bordes válidos.
    expect(extenderPruebaSchema.safeParse({ dias: 1, motivo }).success).toBe(true);
    expect(extenderPruebaSchema.safeParse({ dias: 30, motivo }).success).toBe(true);
  });

  it('activar pide una fecha AAAA-MM-DD', () => {
    const motivo = 'Pagó por transferencia';
    expect(activarCuentaSchema.safeParse({ hasta: '10/02/2027', motivo }).success).toBe(false);
    expect(activarCuentaSchema.safeParse({ motivo }).success).toBe(false);
    expect(activarCuentaSchema.parse({ hasta: '2027-02-10', motivo })).toEqual({ hasta: '2027-02-10', motivo });
  });
});

describe('extender la prueba', () => {
  it('suma los días a la fecha de corte que le queda y deja autor, cuenta y motivo en la auditoría', async () => {
    const { service, update, logPlatform } = build({ id: 'a1', status: 'ACTIVE', plan: 'Demo', planVenceEl: en(2) });
    await service.extenderPrueba('a1', 3, 'Pidió más tiempo', 'op1', ahora);
    expect(update).toHaveBeenCalledWith({ where: { id: 'a1' }, data: { planVenceEl: en(5), pruebaAvisoDia: 0 } });
    expect(logPlatform).toHaveBeenCalledWith('op1', 'account.trial_extended', 'Account', 'a1', 'a1', { motivo: 'Pidió más tiempo', dias: 3, hasta: en(5).toISOString() });
  });

  it('si la prueba ya venció cuenta desde hoy: no se regalan los días que pasaron', async () => {
    const { service, update } = build({ id: 'a1', status: 'ACTIVE', plan: 'Demo', planVenceEl: en(-4) });
    await service.extenderPrueba('a1', 5, 'Segunda oportunidad', 'op1', ahora);
    expect(update).toHaveBeenCalledWith({ where: { id: 'a1' }, data: { planVenceEl: en(5), pruebaAvisoDia: 0 } });
  });

  it('solo una cuenta Demo y no suspendida; una que no existe da 404 y no se escribe nada', async () => {
    const pago = build({ id: 'a1', status: 'ACTIVE', plan: 'Básico', planVenceEl: en(9) });
    await expect(pago.service.extenderPrueba('a1', 3, 'motivo largo', 'op1', ahora)).rejects.toBeInstanceOf(BadRequestException);
    const suspendida = build({ id: 'a1', status: 'SUSPENDED', plan: 'Demo', planVenceEl: en(1) });
    await expect(suspendida.service.extenderPrueba('a1', 3, 'motivo largo', 'op1', ahora)).rejects.toBeInstanceOf(BadRequestException);
    const nada = build(null);
    await expect(nada.service.extenderPrueba('zz', 3, 'motivo largo', 'op1', ahora)).rejects.toBeInstanceOf(NotFoundException);
    for (const t of [pago, suspendida, nada]) {
      expect(t.update).not.toHaveBeenCalled();
      expect(t.logPlatform).not.toHaveBeenCalled();
    }
  });
});

describe('activar hasta una fecha', () => {
  it('deja la cuenta activa hasta esa fecha (mediodía UTC) y una Demo pasa a Básico', async () => {
    const { service, update, logPlatform } = build({ id: 'a1', status: 'ACTIVE', plan: 'Demo', planVenceEl: en(1) });
    await service.activarCuenta('a1', '2027-03-01', 'Pagó por transferencia', 'op1', ahora);
    expect(update).toHaveBeenCalledWith({ where: { id: 'a1' }, data: { status: 'ACTIVE', plan: 'Básico', planVenceEl: new Date('2027-03-01T12:00:00.000Z'), pruebaAvisoDia: 0 } });
    expect(logPlatform).toHaveBeenCalledWith('op1', 'account.activated', 'Account', 'a1', 'a1', { motivo: 'Pagó por transferencia', hasta: '2027-03-01', plan: 'Básico', estadoAntes: 'EN_PRUEBA', venciaAntes: en(1).toISOString() });
  });

  it('un plan de pago conserva su plan, y una suspendida vuelve a estar activa', async () => {
    const { service, update } = build({ id: 'a1', status: 'SUSPENDED', plan: 'Profesional', planVenceEl: en(-3) });
    await service.activarCuenta('a1', '2027-02-10', 'Se resolvió el contracargo', 'op1', ahora);
    expect(update).toHaveBeenCalledWith({ where: { id: 'a1' }, data: { status: 'ACTIVE', plan: 'Profesional', planVenceEl: new Date('2027-02-10T12:00:00.000Z'), pruebaAvisoDia: 0 } });
  });

  it('una cuenta que estaba vencida reinicia el plazo de sus difusiones detenidas, igual que un pago', async () => {
    const { service, updateMany } = build({ id: 'a1', status: 'ACTIVE', plan: 'Básico', planVenceEl: en(-3) });
    await service.activarCuenta('a1', '2027-02-10', 'Pagó por transferencia', 'op1', ahora);
    expect(updateMany).toHaveBeenCalledWith({ where: { accountId: 'a1', status: 'SENDING' }, data: { startedAt: ahora } });
  });

  it('una cuenta que NO estaba vencida no toca sus difusiones', async () => {
    const { service, updateMany } = build({ id: 'a1', status: 'ACTIVE', plan: 'Básico', planVenceEl: en(5) });
    await service.activarCuenta('a1', '2027-03-01', 'Pagó por transferencia', 'op1', ahora);
    expect(updateMany).not.toHaveBeenCalled();
  });

  it('acepta la fecha más lejana permitida (3 años) y deja en la auditoría la fecha que tenía antes', async () => {
    const { service, update, logPlatform } = build({ id: 'a1', status: 'ACTIVE', plan: 'Profesional', planVenceEl: new Date('2027-08-30T12:00:00.000Z') });
    await service.activarCuenta('a1', '2030-01-10', 'Contrato a tres años', 'op1', ahora);
    expect(update).toHaveBeenCalled();
    expect(logPlatform).toHaveBeenCalledWith('op1', 'account.activated', 'Account', 'a1', 'a1', expect.objectContaining({ venciaAntes: '2027-08-30T12:00:00.000Z' }));
  });

  it('rechaza una fecha que ya pasó, la de hoy o una a más de 3 años', async () => {
    for (const hasta of ['2027-01-09', '2027-01-10', '2030-01-11']) {
      const { service, update } = build({ id: 'a1', status: 'ACTIVE', plan: 'Básico', planVenceEl: en(5) });
      await expect(service.activarCuenta('a1', hasta, 'motivo largo', 'op1', ahora)).rejects.toBeInstanceOf(BadRequestException);
      expect(update).not.toHaveBeenCalled();
    }
  });

  it('una cuenta que no existe da 404', async () => {
    await expect(build(null).service.activarCuenta('zz', '2027-02-10', 'motivo largo', 'op1', ahora)).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe('suspender', () => {
  it('suspende y deja autor, cuenta y motivo en la auditoría', async () => {
    const { service, update, logPlatform } = build({ id: 'a1', status: 'ACTIVE', plan: 'Básico', planVenceEl: en(9) });
    await service.suspenderCuenta('a1', 'Contracargo del pago', 'op1');
    expect(update).toHaveBeenCalledWith({ where: { id: 'a1' }, data: { status: 'SUSPENDED' } });
    expect(logPlatform).toHaveBeenCalledWith('op1', 'account.suspended', 'Account', 'a1', 'a1', { motivo: 'Contracargo del pago' });
  });

  it('una cuenta ya suspendida da conflicto y no se audita dos veces', async () => {
    const { service, logPlatform } = build({ id: 'a1', status: 'SUSPENDED', plan: 'Básico', planVenceEl: null });
    await expect(service.suspenderCuenta('a1', 'Contracargo del pago', 'op1')).rejects.toBeInstanceOf(ConflictException);
    expect(logPlatform).not.toHaveBeenCalled();
  });
});
