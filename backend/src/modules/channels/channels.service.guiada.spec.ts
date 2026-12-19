import { BadRequestException, ConflictException, ForbiddenException, ServiceUnavailableException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { TenantContext } from '../../common/context/tenant-context.js';

const meta = vi.hoisted(() => ({ conectar: vi.fn(), historial: vi.fn(async () => ({ ok: true as const })) }));
const ajustes = vi.hoisted(() => ({ valor: { META_APP_ID: '123456', META_APP_SECRET: 'secreto-de-la-app', META_GRAPH_VERSION: 'v23.0', META_EMBEDDED_CONFIG_ID: 'cfg-1' } as Record<string, string> }));
vi.mock('../../config/env.js', () => ({ env: () => ajustes.valor }));
vi.mock('./whatsapp-embedded.js', async (original) => ({ ...(await original<typeof import('./whatsapp-embedded.js')>()), conectarConMeta: meta.conectar, pedirHistorial: meta.historial }));

import { ChannelsService } from './channels.service.js';
import { MetaConexionError } from './whatsapp-embedded.js';

/** B1 · Conexión guiada: guardar lo que Meta devolvió, por cuenta, sin que el token salga y sin pisar números ajenos. */
const conexion = (extra: Record<string, unknown> = {}) => ({
  accessToken: 'TOKEN-DEL-CLIENTE',
  wabaId: '555',
  phoneNumberId: '111',
  numero: '573001234567',
  nombre: 'Mi Negocio',
  coexistencia: false,
  pin: '123456',
  ...extra,
});
const ctx = (accountId: string) => ({ userId: 'u1', accountId, role: 'OWNER' as const, isPlatformAdmin: false });
const sellar = (s: string) => `enc:${s}`;

function montar(existente: Record<string, unknown> | null = null, hayCupo = true) {
  const prisma = {
    channelConnection: {
      findFirst: vi.fn(async () => existente),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => ({ id: 'nuevo', status: 'CONNECTED', ...data })),
      update: vi.fn(async ({ data }: { data: Record<string, unknown> }) => ({ ...existente, ...data })),
    },
  };
  const limits = {
    asegurarCupo: vi.fn(async () => {
      if (!hayCupo) throw new ForbiddenException({ code: 'PLAN_LIMIT' });
    }),
    avisarSiToca: vi.fn(async () => undefined),
  };
  const audit = { log: vi.fn(async () => undefined) };
  const crypto = { encrypt: sellar, decrypt: (s: string) => s.slice(4) };
  const service = new ChannelsService(prisma as never, crypto as never, audit as never, [] as never, limits as never);
  return { service, prisma, limits, audit };
}
const guiada = { code: 'CODIGO-LARGO-DE-META', wabaId: '555' };

describe('ChannelsService.conectarWhatsappGuiado', () => {
  it('crea el canal con el número limpio, el nombre de Meta y el token cifrado', async () => {
    meta.conectar.mockResolvedValue(conexion());
    const { service, prisma, limits } = montar();
    const canal = await TenantContext.run(ctx('a1'), () => service.conectarWhatsappGuiado(guiada));
    const datos = prisma.channelConnection.create.mock.calls[0]![0].data as Record<string, unknown>;
    expect(datos).toMatchObject({ accountId: 'a1', type: 'WHATSAPP', name: 'Mi Negocio', externalId: '111', displayIdentifier: '573001234567' });
    expect(datos.settings).toEqual({ simulated: false, mode: 'API' });
    expect(JSON.parse((datos.credentials as string).slice(4))).toEqual({ accessToken: 'TOKEN-DEL-CLIENTE', wabaId: '555', pin: '123456' });
    expect(limits.asegurarCupo).toHaveBeenCalledWith('a1', 'channels');
    expect(limits.avisarSiToca).toHaveBeenCalledWith('a1', 'channels');
    // Lo que vuelve al navegador nunca trae el token, el PIN ni los identificadores técnicos de Meta.
    expect(JSON.stringify(canal)).not.toContain('TOKEN-DEL-CLIENTE');
    expect(JSON.stringify(canal)).not.toContain('123456"');
    expect(canal).toMatchObject({ name: 'Mi Negocio', displayIdentifier: '573001234567', status: 'CONNECTED' });
  });

  it('marca la coexistencia para que B2, B3 y E4 la encuentren', async () => {
    meta.conectar.mockResolvedValue(conexion({ coexistencia: true, pin: undefined }));
    const { service, prisma } = montar();
    await TenantContext.run(ctx('a1'), () => service.conectarWhatsappGuiado(guiada));
    const datos = prisma.channelConnection.create.mock.calls[0]![0].data as { settings: unknown; credentials: string };
    expect(datos.settings).toEqual({ simulated: false, mode: 'COEXISTENCE' });
    expect(JSON.parse(datos.credentials.slice(4))).not.toHaveProperty('pin');
  });

  it('al reconectar actualiza la misma fila, no pide cupo y conserva el nombre que le puso el cliente', async () => {
    meta.conectar.mockResolvedValue(conexion());
    const propio = { id: 'c1', accountId: 'a1', type: 'WHATSAPP', name: 'Ventas', status: 'DISCONNECTED', settings: { simulated: false, mode: 'API', otro: 1 }, credentials: null };
    const { service, prisma, limits } = montar(propio);
    await TenantContext.run(ctx('a1'), () => service.conectarWhatsappGuiado(guiada));
    expect(prisma.channelConnection.create).not.toHaveBeenCalled();
    expect(limits.asegurarCupo).not.toHaveBeenCalled();
    const { where, data } = prisma.channelConnection.update.mock.calls[0]![0] as { where: { id: string }; data: Record<string, unknown> };
    expect(where.id).toBe('c1');
    expect(data).toMatchObject({ status: 'CONNECTED', displayIdentifier: '573001234567' });
    expect(data).not.toHaveProperty('name');
    expect(data.settings).toEqual({ simulated: false, mode: 'API', otro: 1 });
  });

  it('un número de otra cuenta da un error claro y no dice de cuál ni toca esa fila', async () => {
    meta.conectar.mockResolvedValue(conexion());
    const ajeno = { id: 'cX', accountId: 'OTRA-CUENTA-SECRETA', type: 'WHATSAPP', name: 'Ajeno', credentials: null };
    const { service, prisma } = montar(ajeno);
    const error = await TenantContext.run(ctx('a1'), () => service.conectarWhatsappGuiado(guiada)).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ConflictException);
    expect(JSON.stringify((error as ConflictException).getResponse())).not.toContain('OTRA-CUENTA-SECRETA');
    expect(JSON.stringify((error as ConflictException).getResponse())).not.toContain('Ajeno');
    expect(prisma.channelConnection.update).not.toHaveBeenCalled();
    expect(prisma.channelConnection.create).not.toHaveBeenCalled();
  });

  it('dos conexiones a la vez del mismo número: la que pierde recibe el mismo error claro', async () => {
    meta.conectar.mockResolvedValue(conexion());
    const { service, prisma } = montar();
    prisma.channelConnection.create.mockRejectedValueOnce(Object.assign(new Error('unique'), { code: 'P2002' }));
    await expect(TenantContext.run(ctx('a1'), () => service.conectarWhatsappGuiado(guiada))).rejects.toBeInstanceOf(ConflictException);
  });

  it('en el tope del plan no crea nada', async () => {
    meta.conectar.mockResolvedValue(conexion());
    const { service, prisma } = montar(null, false);
    await expect(TenantContext.run(ctx('a1'), () => service.conectarWhatsappGuiado(guiada))).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.channelConnection.create).not.toHaveBeenCalled();
  });

  it('un rechazo de Meta llega como error de petición con su código y no guarda nada', async () => {
    meta.conectar.mockRejectedValue(new MetaConexionError('ACTIVAR', 'Meta no pudo activar tu número.'));
    const { service, prisma } = montar();
    const error = await TenantContext.run(ctx('a1'), () => service.conectarWhatsappGuiado(guiada)).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(BadRequestException);
    expect((error as BadRequestException).getResponse()).toMatchObject({ code: 'META_ACTIVAR', message: 'Meta no pudo activar tu número.' });
    expect(prisma.channelConnection.create).not.toHaveBeenCalled();
  });

  it('si el servidor no tiene el App ID y el secreto de Meta, avisa en vez de intentarlo', async () => {
    ajustes.valor = { ...ajustes.valor, META_APP_ID: '' };
    const { service } = montar();
    await expect(TenantContext.run(ctx('a1'), () => service.conectarWhatsappGuiado(guiada))).rejects.toBeInstanceOf(ServiceUnavailableException);
    ajustes.valor = { ...ajustes.valor, META_APP_ID: '123456' };
  });
});

describe('ChannelsService.configGuiada', () => {
  it('entrega solo lo público: App ID, configuración y versión; nunca el secreto', () => {
    const { service } = montar();
    const config = service.configGuiada();
    expect(config).toEqual({ disponible: true, appId: '123456', configId: 'cfg-1', graphVersion: 'v23.0' });
    expect(JSON.stringify(config)).not.toContain('secreto-de-la-app');
  });

  it('sin la configuración del asistente no está disponible y no manda datos a medias', () => {
    ajustes.valor = { ...ajustes.valor, META_EMBEDDED_CONFIG_ID: '' };
    const config = montar().service.configGuiada();
    ajustes.valor = { ...ajustes.valor, META_EMBEDDED_CONFIG_ID: 'cfg-1' };
    expect(config).toEqual({ disponible: false });
  });
});

describe('ChannelsService.conectarWhatsappGuiado · orden y datos que viajan a Meta', () => {
  it('a Meta le pasa el código y la cuenta del navegador y el App ID, el secreto y la versión del servidor', async () => {
    meta.conectar.mockClear();
    meta.conectar.mockResolvedValue(conexion());
    const { service } = montar();
    await TenantContext.run(ctx('a1'), () => service.conectarWhatsappGuiado({ ...guiada, phoneNumberId: '111' }));
    expect(meta.conectar).toHaveBeenCalledWith({ code: 'CODIGO-LARGO-DE-META', wabaId: '555', phoneNumberId: '111', pin: undefined }, { appId: '123456', appSecret: 'secreto-de-la-app', version: 'v23.0' });
  });

  it('busca el número solo entre los de WhatsApp con ese identificador', async () => {
    meta.conectar.mockResolvedValue(conexion());
    const { service, prisma } = montar();
    await TenantContext.run(ctx('a1'), () => service.conectarWhatsappGuiado({ ...guiada, phoneNumberId: '111' }));
    expect(prisma.channelConnection.findFirst).toHaveBeenCalledWith({ where: { type: 'WHATSAPP', externalId: '111' } });
  });

  it('si el número ya es de otra cuenta, lo dice antes de tocar Meta: no se registra ni se suscribe nada', async () => {
    meta.conectar.mockClear();
    const ajeno = { id: 'cX', accountId: 'OTRA', type: 'WHATSAPP', credentials: null };
    const { service } = montar(ajeno);
    await expect(TenantContext.run(ctx('a1'), () => service.conectarWhatsappGuiado({ ...guiada, phoneNumberId: '111' }))).rejects.toBeInstanceOf(ConflictException);
    expect(meta.conectar).not.toHaveBeenCalled();
  });

  it('sin cupo en el plan, lo dice antes de tocar Meta cuando ya conoce el número', async () => {
    meta.conectar.mockClear();
    const { service } = montar(null, false);
    await expect(TenantContext.run(ctx('a1'), () => service.conectarWhatsappGuiado({ ...guiada, phoneNumberId: '111' }))).rejects.toBeInstanceOf(ForbiddenException);
    expect(meta.conectar).not.toHaveBeenCalled();
  });

  it('al reconectar le pasa a Meta el PIN guardado, y lo conserva al guardar', async () => {
    meta.conectar.mockClear();
    meta.conectar.mockResolvedValue(conexion({ pin: '654321' }));
    const propio = { id: 'c1', accountId: 'a1', type: 'WHATSAPP', name: 'Ventas', status: 'DISCONNECTED', settings: {}, credentials: sellar(JSON.stringify({ accessToken: 'viejo', wabaId: '555', pin: '654321' })) };
    const { service, prisma } = montar(propio);
    await TenantContext.run(ctx('a1'), () => service.conectarWhatsappGuiado({ ...guiada, phoneNumberId: '111' }));
    expect(meta.conectar).toHaveBeenCalledWith(expect.objectContaining({ pin: '654321' }), expect.anything());
    const guardado = (prisma.channelConnection.update.mock.calls[0]![0] as { data: { credentials: string } }).data.credentials;
    expect(JSON.parse(guardado.slice(4))).toEqual({ accessToken: 'TOKEN-DEL-CLIENTE', wabaId: '555', pin: '654321' });
  });

  it('en coexistencia, sin saber el número de antemano, lo vuelve a mirar cuando Meta lo da y rechaza uno ajeno', async () => {
    meta.conectar.mockResolvedValue(conexion({ coexistencia: true, pin: undefined }));
    const ajeno = { id: 'cX', accountId: 'OTRA', type: 'WHATSAPP', credentials: null };
    const { service, prisma } = montar(ajeno);
    await expect(TenantContext.run(ctx('a1'), () => service.conectarWhatsappGuiado(guiada))).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.channelConnection.findFirst).toHaveBeenCalledWith({ where: { type: 'WHATSAPP', externalId: '111' } });
  });

  it('sin el secreto de la app tampoco hay conexión guiada ni se intenta', async () => {
    meta.conectar.mockClear();
    ajustes.valor = { ...ajustes.valor, META_APP_SECRET: '' };
    const { service } = montar();
    const disponible = service.configGuiada();
    await expect(TenantContext.run(ctx('a1'), () => service.conectarWhatsappGuiado(guiada))).rejects.toBeInstanceOf(ServiceUnavailableException);
    ajustes.valor = { ...ajustes.valor, META_APP_SECRET: 'secreto-de-la-app' };
    expect(disponible).toEqual({ disponible: false });
    expect(meta.conectar).not.toHaveBeenCalled();
  });

  it('editar el token o la cuenta por «update» no borra el PIN guardado', async () => {
    const propio = { id: 'c1', accountId: 'a1', type: 'WHATSAPP', credentials: sellar(JSON.stringify({ accessToken: 'viejo', wabaId: '555', pin: '654321' })) };
    const { service, prisma } = montar(propio);
    await TenantContext.run(ctx('a1'), () => service.update('c1', { accessToken: 'nuevo' }));
    const guardado = (prisma.channelConnection.update.mock.calls[0]![0] as { data: { credentials: string } }).data.credentials;
    expect(JSON.parse(guardado.slice(4))).toEqual({ accessToken: 'nuevo', wabaId: '555', pin: '654321' });
  });
});
