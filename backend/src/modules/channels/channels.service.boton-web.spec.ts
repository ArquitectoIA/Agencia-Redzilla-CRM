import { NotFoundException } from '@nestjs/common';
import { afterEach, describe, expect, it, vi } from 'vitest';

const entorno = vi.hoisted(() => ({ NODE_ENV: 'development' }));
vi.mock('../../config/env.js', () => ({ env: () => entorno }));

import { TenantContext } from '../../common/context/tenant-context.js';
import { ChannelsService } from './channels.service.js';

/** E4 · Botón de WhatsApp para la web: qué números se ofrecen y el código de cada uno. */
const ctx = (accountId = 'a1') => ({ userId: 'u1', accountId, role: 'OWNER' as const, isPlatformAdmin: false });
const run = <T>(fn: () => Promise<T>, accountId = 'a1') => TenantContext.run(ctx(accountId), fn);
const whatsapp = (id: string, extra: Record<string, unknown> = {}) => ({ id, accountId: 'a1', name: `Canal ${id}`, type: 'WHATSAPP', status: 'CONNECTED', displayIdentifier: '+57 300 123 4567', settings: {}, createdAt: new Date(), ...extra });

function montar(canales: Record<string, unknown>[]) {
  const prisma = {
    channelConnection: {
      findMany: vi.fn(async ({ where }: { where: Record<string, unknown> }) => canales.filter((c) => c.accountId === where.accountId && (!where.type || c.type === where.type) && (!where.status || c.status === where.status))),
      findFirst: vi.fn(async ({ where }: { where: { id?: string; accountId: string } }) => canales.find((c) => c.accountId === where.accountId && (!where.id || c.id === where.id)) ?? null),
    },
  };
  return { service: new ChannelsService(prisma as never, {} as never, { log: vi.fn() } as never, [] as never), prisma };
}

afterEach(() => {
  entorno.NODE_ENV = 'development';
});

describe('numerosParaBotonWeb', () => {
  it('ofrece solo WhatsApp conectado con número que sirva, y nada interno', async () => {
    const { service } = montar([
      whatsapp('c1'),
      whatsapp('c2', { status: 'DISCONNECTED' }),
      whatsapp('c3', { type: 'TELEGRAM' }),
      whatsapp('c4', { displayIdentifier: null }),
      whatsapp('c5', { displayIdentifier: 'abc' }),
      whatsapp('c6', { accountId: 'a2' }),
    ]);
    const r = await run(() => service.numerosParaBotonWeb());
    expect(r).toEqual([{ id: 'c1', nombre: 'Canal c1', numero: '573001234567' }]);
    expect(JSON.stringify(r)).not.toMatch(/settings|credentials|token/i);
  });

  it('en producción no ofrece canales de prueba; fuera de producción sí', async () => {
    const canales = [whatsapp('c1', { settings: { simulated: true } }), whatsapp('c2')];
    entorno.NODE_ENV = 'production';
    expect((await run(() => montar(canales).service.numerosParaBotonWeb())).map((n) => n.id)).toEqual(['c2']);
    entorno.NODE_ENV = 'development';
    expect((await run(() => montar(canales).service.numerosParaBotonWeb())).map((n) => n.id)).toEqual(['c1', 'c2']);
  });

  it('una cuenta sin números recibe una lista vacía', async () => {
    const { service } = montar([whatsapp('c6', { accountId: 'a2' })]);
    expect(await run(() => service.numerosParaBotonWeb())).toEqual([]);
  });
});

describe('botonWeb', () => {
  it('arma el enlace y el código con el número del canal y el mensaje', async () => {
    const { service } = montar([whatsapp('c1')]);
    const r = await run(() => service.botonWeb('c1', 'Hola, quiero info'));
    expect(r.numero).toBe('573001234567');
    expect(r.enlace).toBe(`https://wa.me/573001234567?text=${encodeURIComponent('Hola, quiero info')}`);
    expect(r.html).toContain('<a ');
  });

  it('otra cuenta no encuentra el canal', async () => {
    const { service } = montar([whatsapp('c1')]);
    await expect(run(() => service.botonWeb('c1', 'Hola'), 'a2')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('rechaza un canal apagado, de otro tipo, sin número o de prueba en producción', async () => {
    for (const extra of [{ status: 'DISCONNECTED' }, { type: 'TELEGRAM' }, { displayIdentifier: '' }]) {
      await expect(run(() => montar([whatsapp('c1', extra)]).service.botonWeb('c1', ''))).rejects.toBeInstanceOf(NotFoundException);
    }
    entorno.NODE_ENV = 'production';
    await expect(run(() => montar([whatsapp('c1', { settings: { simulated: true } })]).service.botonWeb('c1', ''))).rejects.toBeInstanceOf(NotFoundException);
  });
});
