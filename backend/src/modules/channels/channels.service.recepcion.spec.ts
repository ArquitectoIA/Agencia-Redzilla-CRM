import { BadRequestException, NotFoundException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { TenantContext } from '../../common/context/tenant-context.js';
import { ChannelsService } from './channels.service.js';
import { LIMITE_DE_PRUEBA_SEG } from './recepcion.js';

/** B3 · Comprobar recepción: el botón «Probar mi número», el enlace de chat y la confirmación del «hola». */
const ctx = (accountId = 'a1') => ({ userId: 'u1', accountId, role: 'OWNER' as const, isPlatformAdmin: false });

function montar(canal: Record<string, unknown> | null) {
  const guardado = { ajustes: undefined as Record<string, unknown> | undefined };
  const prisma = {
    channelConnection: {
      findFirst: vi.fn(async ({ where }: { where: { id?: string; accountId: string } }) => (canal && where.accountId === canal.accountId && (!where.id || where.id === canal.id) ? canal : null)),
      update: vi.fn(async ({ data }: { data: { settings: Record<string, unknown> } }) => {
        guardado.ajustes = data.settings;
        return { ...canal, settings: data.settings };
      }),
    },
  };
  const service = new ChannelsService(prisma as never, {} as never, { log: vi.fn() } as never, [] as never);
  return { service, prisma, guardado };
}
const whatsapp = (extra: Record<string, unknown> = {}) => ({ id: 'c1', accountId: 'a1', type: 'WHATSAPP', status: 'CONNECTED', displayIdentifier: '+57 300 123 4567', settings: {}, ...extra });
const run = <T>(fn: () => Promise<T>, accountId = 'a1') => TenantContext.run(ctx(accountId), fn);

describe('datosParaCompartir', () => {
  it('da el número limpio y el enlace de chat', async () => {
    const { service } = montar(whatsapp());
    expect(await run(() => service.datosParaCompartir('c1'))).toEqual({ numero: '573001234567', enlace: 'https://wa.me/573001234567' });
  });

  it('sin número usable no hay enlace: lo dice con un motivo', async () => {
    for (const displayIdentifier of [null, '', '   ', 'abc']) {
      const { service } = montar(whatsapp({ displayIdentifier }));
      expect(await run(() => service.datosParaCompartir('c1'))).toEqual({ numero: null, enlace: null });
    }
  });

  it('otra cuenta no ve el canal', async () => {
    const { service } = montar(whatsapp());
    await expect(run(() => service.datosParaCompartir('c1'), 'a2')).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe('iniciarPruebaDeRecepcion', () => {
  it('guarda un código nuevo en el canal y devuelve el texto y el enlace con ese texto', async () => {
    const { service, guardado } = montar(whatsapp({ settings: { simulated: true } }));
    const r = await run(() => service.iniciarPruebaDeRecepcion('c1'));
    expect(r.texto).toMatch(/^hola \d{4}$/);
    expect(r.enlace).toBe(`https://wa.me/573001234567?text=${encodeURIComponent(r.texto)}`);
    expect(r.limiteSegundos).toBe(LIMITE_DE_PRUEBA_SEG);
    expect(guardado.ajustes).toMatchObject({ simulated: true, pruebaRecepcion: { codigo: r.texto.slice(5), recibidaEn: null } });
  });

  it('exige un canal de WhatsApp conectado con un número que sirva', async () => {
    for (const canal of [whatsapp({ type: 'TELEGRAM' }), whatsapp({ status: 'DISCONNECTED' }), whatsapp({ displayIdentifier: '' })]) {
      const { service, prisma } = montar(canal);
      await expect(run(() => service.iniciarPruebaDeRecepcion('c1'))).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.channelConnection.update).not.toHaveBeenCalled();
    }
  });

  it('otra cuenta no puede iniciar la prueba de este canal', async () => {
    const { service, prisma } = montar(whatsapp());
    await expect(run(() => service.iniciarPruebaDeRecepcion('c1'), 'a2')).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.channelConnection.update).not.toHaveBeenCalled();
  });
});

describe('estadoDeLaPrueba', () => {
  const desde = (segAtras: number) => new Date(Date.now() - segAtras * 1000).toISOString();
  const con = (p: unknown) => montar(whatsapp({ settings: p ? { pruebaRecepcion: p } : {} }));

  it('sin prueba en curso', async () => {
    expect(await run(() => con(null).service.estadoDeLaPrueba('c1'))).toEqual({ estado: 'sin_prueba' });
  });
  it('esperando mientras no vence', async () => {
    const r = await run(() => con({ codigo: '4821', desde: desde(10), recibidaEn: null }).service.estadoDeLaPrueba('c1'));
    expect(r.estado).toBe('esperando');
  });
  it('vencida pasado el tiempo límite', async () => {
    const r = await run(() => con({ codigo: '4821', desde: desde(LIMITE_DE_PRUEBA_SEG + 5), recibidaEn: null }).service.estadoDeLaPrueba('c1'));
    expect(r.estado).toBe('vencida');
  });
  it('recibida cuando llegó el mensaje', async () => {
    const r = await run(() => con({ codigo: '4821', desde: desde(30), recibidaEn: desde(20) }).service.estadoDeLaPrueba('c1'));
    expect(r.estado).toBe('recibida');
  });
  it('otra cuenta no consulta la prueba', async () => {
    await expect(run(() => con({ codigo: '4821', desde: desde(1), recibidaEn: null }).service.estadoDeLaPrueba('c1'), 'a2')).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe('confirmarMensajeDePrueba', () => {
  const ahora = new Date();
  const prueba = (extra = {}) => ({ codigo: '4821', desde: new Date(ahora.getTime() - 5000).toISOString(), recibidaEn: null, ...extra });
  const mensaje = (body: string, extra: Record<string, unknown> = {}) => ({ accountId: 'a1', channelId: 'c1', type: 'TEXT', body, timestamp: ahora.toISOString(), from: { identifiers: [] }, ...extra }) as never;

  it('un «hola» con el código de la prueba en curso la confirma y se descarta (devuelve true)', async () => {
    const { service, guardado } = montar(whatsapp({ settings: { pruebaRecepcion: prueba() } }));
    expect(await service.confirmarMensajeDePrueba(mensaje('hola 4821'))).toBe(true);
    expect((guardado.ajustes as { pruebaRecepcion: { recibidaEn: string } }).pruebaRecepcion.recibidaEn).toEqual(expect.any(String));
  });

  it('un mensaje común ni consulta la base', async () => {
    const { service, prisma } = montar(whatsapp({ settings: { pruebaRecepcion: prueba() } }));
    expect(await service.confirmarMensajeDePrueba(mensaje('hola, quiero precios'))).toBe(false);
    expect(prisma.channelConnection.findFirst).not.toHaveBeenCalled();
  });

  it('un reenvío del mismo aviso se descarta también, sin volver a guardar', async () => {
    const { service, prisma } = montar(whatsapp({ settings: { pruebaRecepcion: prueba({ recibidaEn: ahora.toISOString() }) } }));
    expect(await service.confirmarMensajeDePrueba(mensaje('hola 4821'))).toBe(true);
    expect(prisma.channelConnection.update).not.toHaveBeenCalled();
  });

  it('un «hola 4821» sin prueba en curso, con otro código o ya vencida es un mensaje normal', async () => {
    const vieja = prueba({ desde: new Date(ahora.getTime() - (LIMITE_DE_PRUEBA_SEG + 60) * 1000).toISOString() });
    for (const settings of [{}, { pruebaRecepcion: prueba({ codigo: '9999' }) }, { pruebaRecepcion: vieja }]) {
      const { service, prisma } = montar(whatsapp({ settings }));
      expect(await service.confirmarMensajeDePrueba(mensaje('hola 4821'))).toBe(false);
      expect(prisma.channelConnection.update).not.toHaveBeenCalled();
    }
  });

  it('solo cuenta si llegó por ese canal y de esa cuenta', async () => {
    const { service, prisma } = montar(whatsapp({ settings: { pruebaRecepcion: prueba() } }));
    expect(await service.confirmarMensajeDePrueba(mensaje('hola 4821', { accountId: 'a2' }))).toBe(false);
    expect(await service.confirmarMensajeDePrueba(mensaje('hola 4821', { channelId: 'otro' }))).toBe(false);
    expect(prisma.channelConnection.update).not.toHaveBeenCalled();
  });

  it('un mensaje que no es de texto no cuenta', async () => {
    const { service } = montar(whatsapp({ settings: { pruebaRecepcion: prueba() } }));
    expect(await service.confirmarMensajeDePrueba(mensaje('hola 4821', { type: 'IMAGE' }))).toBe(false);
  });
});
