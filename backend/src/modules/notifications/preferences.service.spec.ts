import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { TenantContext } from '../../common/context/tenant-context.js';
import type { AccountRole } from '../../generated/prisma/client.js';
import { PreferencesService } from './preferences.service.js';

type Row = { accountId: string; userId: string; key: string; value: string };

function build(initial: Row[] = []) {
  const rows = [...initial];
  const prisma = {
    notificationPreference: {
      findMany: vi.fn(async ({ where }) => rows.filter((r) => r.accountId === where.accountId && r.userId === where.userId)),
      findUnique: vi.fn(async ({ where }) => {
        const k = where.accountId_userId_key;
        return rows.find((r) => r.accountId === k.accountId && r.userId === k.userId && r.key === k.key) ?? null;
      }),
      upsert: vi.fn(async ({ where, create, update }) => {
        const k = where.accountId_userId_key;
        const existing = rows.find((r) => r.accountId === k.accountId && r.userId === k.userId && r.key === k.key);
        if (existing) Object.assign(existing, update);
        else rows.push(create);
      }),
    },
  };
  const service = new PreferencesService(prisma as never);
  const as = <T>(role: AccountRole, fn: () => T, userId = 'u1', accountId = 'a1') => TenantContext.run({ userId, accountId, role, isPlatformAdmin: false }, fn);
  return { service, prisma, rows, as };
}

describe('PreferencesService.list (A1, A2, A5)', () => {
  it('sin nada guardado devuelve los valores por defecto del rol', async () => {
    const { service, as } = build();
    const { items } = await as('ADVISOR', () => service.list());
    expect(items.map((i) => [i.key, i.value])).toEqual([
      ['assigned', 'ON'],
      ['sla', 'ON'],
      ['message', 'MINE'],
      ['handoff', 'ON'],
    ]);
  });

  it('cada aviso trae su etiqueta, sus opciones y su valor por defecto', async () => {
    const { service, as } = build();
    const { items } = await as('MANAGER', () => service.list());
    const message = items.find((i) => i.key === 'message')!;
    expect(message).toMatchObject({ label: 'Mensajes nuevos', default: 'MINE', value: 'MINE' });
    expect(message.options.map((o) => o.value)).toEqual(['OFF', 'MINE', 'ALL']);
  });

  it('muestra lo guardado por esta persona y esta cuenta, no lo de otras', async () => {
    const { service, as } = build([
      { accountId: 'a1', userId: 'u1', key: 'sla', value: 'OFF' },
      { accountId: 'a1', userId: 'u2', key: 'assigned', value: 'OFF' },
      { accountId: 'a2', userId: 'u1', key: 'handoff', value: 'OFF' },
    ]);
    const { items } = await as('ADVISOR', () => service.list());
    expect(Object.fromEntries(items.map((i) => [i.key, i.value]))).toEqual({ assigned: 'ON', sla: 'OFF', message: 'MINE', handoff: 'ON' });
  });

  it('si bajaron a la persona a asesor, «todos los chats» se muestra como «solo mis chats»', async () => {
    const { service, as } = build([{ accountId: 'a1', userId: 'u1', key: 'message', value: 'ALL' }]);
    const { items } = await as('ADVISOR', () => service.list());
    expect(items.find((i) => i.key === 'message')!.value).toBe('MINE');
  });

  it('el observador no recibe ningún aviso', async () => {
    const { service, as } = build();
    expect((await as('VIEWER', () => service.list())).items).toEqual([]);
  });
});

describe('PreferencesService.set (A3, A4)', () => {
  it('guarda un valor válido en la persona y la cuenta activas', async () => {
    const { service, rows, as } = build();
    const item = await as('ADVISOR', () => service.set('sla', 'OFF'));
    expect(item).toMatchObject({ key: 'sla', value: 'OFF' });
    expect(rows).toEqual([{ accountId: 'a1', userId: 'u1', key: 'sla', value: 'OFF' }]);
  });

  it('cambiarlo otra vez actualiza la misma fila', async () => {
    const { service, rows, as } = build();
    await as('MANAGER', () => service.set('message', 'ALL'));
    await as('MANAGER', () => service.set('message', 'OFF'));
    expect(rows).toHaveLength(1);
    expect(rows[0]!.value).toBe('OFF');
  });

  it('no toca las preferencias de otra persona ni de otra cuenta', async () => {
    const { service, rows, as } = build([
      { accountId: 'a1', userId: 'u2', key: 'sla', value: 'ON' },
      { accountId: 'a2', userId: 'u1', key: 'sla', value: 'ON' },
    ]);
    await as('ADVISOR', () => service.set('sla', 'OFF'));
    expect(rows.find((r) => r.userId === 'u2')!.value).toBe('ON');
    expect(rows.find((r) => r.accountId === 'a2')!.value).toBe('ON');
  });

  it('clave desconocida o valor que el catálogo no ofrece: 400', async () => {
    const { service, rows, as } = build();
    await expect(as('OWNER', () => service.set('inventado', 'ON'))).rejects.toBeInstanceOf(BadRequestException);
    await expect(as('OWNER', () => service.set('assigned', 'ALL'))).rejects.toBeInstanceOf(BadRequestException);
    expect(rows).toEqual([]);
  });

  it('una opción que el rol no puede elegir: 403, y no guarda nada', async () => {
    const { service, rows, as } = build();
    await expect(as('ADVISOR', () => service.set('message', 'ALL'))).rejects.toBeInstanceOf(ForbiddenException);
    await expect(as('ADVISOR', () => service.set('contact', 'ON'))).rejects.toBeInstanceOf(ForbiddenException);
    await expect(as('VIEWER', () => service.set('assigned', 'OFF'))).rejects.toBeInstanceOf(ForbiddenException);
    expect(rows).toEqual([]);
  });
});

describe('PreferencesService.isEnabled (A6 para los avisos que ya existían)', () => {
  it('sin fila usa el valor por defecto', async () => {
    const { service } = build();
    expect(await service.isEnabled('a1', 'u1', 'assigned')).toBe(true);
    expect(await service.isEnabled('a1', 'u1', 'contact')).toBe(false);
  });

  it('respeta lo guardado', async () => {
    const { service } = build([{ accountId: 'a1', userId: 'u1', key: 'sla', value: 'OFF' }]);
    expect(await service.isEnabled('a1', 'u1', 'sla')).toBe(false);
  });

  it('consulta por cuenta y persona: lo guardado por otra persona o cuenta no cuenta', async () => {
    const { service } = build([
      { accountId: 'a1', userId: 'u2', key: 'sla', value: 'OFF' },
      { accountId: 'a2', userId: 'u1', key: 'sla', value: 'OFF' },
    ]);
    expect(await service.isEnabled('a1', 'u1', 'sla')).toBe(true);
  });
});
