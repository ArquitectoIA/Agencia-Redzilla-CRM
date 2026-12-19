import { describe, expect, it, vi } from 'vitest';
import { TenantContext } from '../../common/context/tenant-context.js';

const meta = vi.hoisted(() => ({ conectar: vi.fn(), historial: vi.fn() }));
vi.mock('../../config/env.js', () => ({ env: () => ({ META_APP_ID: '123456', META_APP_SECRET: 'secreto-de-la-app', META_GRAPH_VERSION: 'v23.0', META_EMBEDDED_CONFIG_ID: 'cfg-1' }) }));
vi.mock('./whatsapp-embedded.js', async (original) => ({ ...(await original<typeof import('./whatsapp-embedded.js')>()), conectarConMeta: meta.conectar, pedirHistorial: meta.historial }));

import { ChannelsService } from './channels.service.js';

/** B2 · El historial se pide una sola vez al conectar en coexistencia, y su estado queda en los ajustes del canal. */
const conexion = (extra: Record<string, unknown> = {}) => ({ accessToken: 'TOKEN-DEL-CLIENTE', wabaId: '555', phoneNumberId: '111', numero: '573001234567', nombre: 'Mi Negocio', coexistencia: true, ...extra });
const ctx = { userId: 'u1', accountId: 'a1', role: 'OWNER' as const, isPlatformAdmin: false };
const guiada = { code: 'CODIGO-LARGO-DE-META', wabaId: '555' };

function montar(existente: Record<string, unknown> | null = null) {
  const filas = new Map<string, Record<string, unknown>>();
  const prisma: Record<string, unknown> = {
    channelConnection: {
      findFirst: vi.fn(async ({ where }: { where: Record<string, unknown> }) => (where.id ? ((f) => (f && (!where.accountId || f.accountId === where.accountId) ? f : null))(filas.get(where.id as string)) : existente)),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const fila = { id: 'nuevo', status: 'CONNECTED', ...data };
        filas.set('nuevo', fila);
        return fila;
      }),
      update: vi.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const fila = { ...(filas.get(where.id) ?? existente), ...data };
        filas.set(where.id, fila);
        return fila;
      }),
    },
    $executeRaw: vi.fn().mockResolvedValue(1),
  };
  prisma.$transaction = (fn: (tx: unknown) => unknown) => fn(prisma);
  const limits = { asegurarCupo: vi.fn(), avisarSiToca: vi.fn() };
  const audit = { log: vi.fn() };
  const crypto = { encrypt: (s: string) => `enc:${s}`, decrypt: (s: string) => s.slice(4) };
  const service = new ChannelsService(prisma as never, crypto as never, audit as never, [] as never, limits as never);
  return { service, prisma, filas };
}
const ajustesGuardados = (prisma: ReturnType<typeof montar>['prisma']) => {
  const llamadas = (prisma.channelConnection as { update: { mock: { calls: { 0: { data: { settings?: Record<string, any> } } }[] } } }).update.mock.calls;
  return llamadas.map((c) => c[0].data.settings).filter(Boolean).at(-1) as Record<string, any>;
};

describe('conectarWhatsappGuiado · historial del teléfono', () => {
  it('en coexistencia pide el historial una vez, con el token del cliente, y deja el estado «pedido»', async () => {
    meta.conectar.mockResolvedValue(conexion());
    meta.historial.mockResolvedValue({ ok: true, requestId: 'req-1' });
    const { service, prisma } = montar();
    const canal = await TenantContext.run(ctx, () => service.conectarWhatsappGuiado(guiada));
    expect(meta.historial).toHaveBeenCalledTimes(1);
    expect(meta.historial).toHaveBeenCalledWith({ phoneNumberId: '111', accessToken: 'TOKEN-DEL-CLIENTE', version: 'v23.0' });
    expect(ajustesGuardados(prisma).history).toMatchObject({ estado: 'PEDIDO', progreso: 0, omitidas: 0 });
    expect(JSON.stringify(canal)).not.toContain('TOKEN-DEL-CLIENTE');
  });

  it('si Meta no acepta la petición, la conexión sigue y queda el estado «error» (nada se rompe)', async () => {
    meta.conectar.mockResolvedValue(conexion());
    meta.historial.mockResolvedValue({ ok: false, motivo: 'no' });
    const { service, prisma } = montar();
    const canal = await TenantContext.run(ctx, () => service.conectarWhatsappGuiado(guiada));
    expect(canal).toMatchObject({ status: 'CONNECTED' });
    expect(ajustesGuardados(prisma).history).toMatchObject({ estado: 'ERROR' });
  });

  it('un número que se conecta por API (sin app en el teléfono) no pide historial', async () => {
    meta.historial.mockClear();
    meta.conectar.mockResolvedValue(conexion({ coexistencia: false, pin: '123456' }));
    const { service } = montar();
    await TenantContext.run(ctx, () => service.conectarWhatsappGuiado(guiada));
    expect(meta.historial).not.toHaveBeenCalled();
  });

  it('al reconectar un número que ya pidió su historial no lo vuelve a pedir (Meta solo lo entrega una vez)', async () => {
    meta.historial.mockClear();
    meta.conectar.mockResolvedValue(conexion());
    const { service } = montar({ id: 'viejo', accountId: 'a1', type: 'WHATSAPP', name: 'X', externalId: '111', credentials: 'enc:{}', settings: { mode: 'COEXISTENCE', history: { estado: 'LISTO', progreso: 100, omitidas: 0 } } });
    await TenantContext.run(ctx, () => service.conectarWhatsappGuiado(guiada));
    expect(meta.historial).not.toHaveBeenCalled();
  });
});

describe('ChannelsService.anotarHistorial', () => {
  const base = { accountId: 'a1', channelId: 'ch1' };
  const conCanal = (history?: Record<string, unknown>) => {
    const m = montar();
    m.filas.set('ch1', { id: 'ch1', accountId: 'a1', settings: { simulated: false, mode: 'COEXISTENCE', ...(history ? { history } : {}) } });
    return m;
  };
  const estado = (m: ReturnType<typeof montar>) => (m.filas.get('ch1')!.settings as { history: Record<string, unknown> }).history;

  it('un avance sube el porcentaje y el estado queda «en curso»; al llegar a 100 queda «listo»', async () => {
    const m = conCanal({ estado: 'PEDIDO', progreso: 0, omitidas: 0 });
    await m.service.anotarHistorial({ ...base, tipo: 'avance', progreso: 40 });
    expect(estado(m)).toMatchObject({ estado: 'EN_CURSO', progreso: 40 });
    await m.service.anotarHistorial({ ...base, tipo: 'avance', progreso: 100 });
    expect(estado(m)).toMatchObject({ estado: 'LISTO', progreso: 100 });
  });

  it('los lotes llegan sin orden: un avance menor no retrocede el porcentaje ni reabre uno ya listo', async () => {
    const m = conCanal({ estado: 'LISTO', progreso: 100, omitidas: 0 });
    await m.service.anotarHistorial({ ...base, tipo: 'avance', progreso: 30 });
    expect(estado(m)).toMatchObject({ estado: 'LISTO', progreso: 100 });
  });

  it('un aviso «no compartido» rezagado no desmiente un historial que ya empezó o terminó, y un avance no reabre uno no compartido', async () => {
    const listo = conCanal({ estado: 'LISTO', progreso: 100, omitidas: 0 });
    await listo.service.anotarHistorial({ ...base, tipo: 'no_compartido' });
    expect(estado(listo)).toMatchObject({ estado: 'LISTO' });
    const no = conCanal({ estado: 'NO_COMPARTIDO', progreso: 0, omitidas: 0 });
    await no.service.anotarHistorial({ ...base, tipo: 'avance', progreso: 50 });
    expect(estado(no)).toMatchObject({ estado: 'NO_COMPARTIDO' });
  });

  it('si el negocio no comparte el historial queda «no compartido»', async () => {
    const m = conCanal({ estado: 'PEDIDO', progreso: 0, omitidas: 0 });
    await m.service.anotarHistorial({ ...base, tipo: 'no_compartido' });
    expect(estado(m)).toMatchObject({ estado: 'NO_COMPARTIDO' });
  });

  it('cada persona que el tope del plan dejó fuera se cuenta', async () => {
    const m = conCanal({ estado: 'EN_CURSO', progreso: 10, omitidas: 2 });
    await m.service.anotarHistorial({ ...base, tipo: 'omitida' });
    expect(estado(m)).toMatchObject({ omitidas: 3 });
  });

  it('conserva el resto de los ajustes del canal (modo, llamadas…)', async () => {
    const m = conCanal({ estado: 'PEDIDO', progreso: 0, omitidas: 0 });
    await m.service.anotarHistorial({ ...base, tipo: 'avance', progreso: 5 });
    expect(m.filas.get('ch1')!.settings).toMatchObject({ simulated: false, mode: 'COEXISTENCE' });
  });

  it('un canal que no es de esa cuenta no se toca', async () => {
    const m = conCanal({ estado: 'PEDIDO', progreso: 0, omitidas: 0 });
    await m.service.anotarHistorial({ accountId: 'otra', channelId: 'ch1', tipo: 'avance', progreso: 90 });
    expect(estado(m)).toMatchObject({ estado: 'PEDIDO', progreso: 0 });
  });
});
