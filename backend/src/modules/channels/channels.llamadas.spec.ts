import { NotFoundException, BadRequestException } from '@nestjs/common';
import { TenantContext } from '../../common/context/tenant-context.js';
import { ChannelsService } from './channels.service.js';
import { ajustesDeLlamadaSchema, AJUSTES_DE_LLAMADA_INICIALES } from './llamadas-ajustes.js';

/** Horario de llamadas por cuenta (plan llamadas-fase-1-entrantes, T019; AC13 y AC14). */
type Fila = Record<string, any>;
function montar(canales: Fila[]) {
  const prisma = {
    channelConnection: {
      findFirst: vi.fn(async ({ where }: Fila) => canales.find((c) => c.id === where.id && c.accountId === where.accountId) ?? null),
      update: vi.fn(async ({ where, data }: Fila) => {
        const c = canales.find((x) => x.id === where.id)!;
        Object.assign(c, data);
        return c;
      }),
    },
  };
  const adapter = {
    type: 'WHATSAPP',
    leerAjustesLlamada: vi.fn(async () => ({ activo: true, zonaHoraria: 'America/Bogota', dias: [{ dia: 'MONDAY', abre: '0900', cierra: '1700' }] })),
    guardarAjustesLlamada: vi.fn(async () => undefined),
  };
  const audit = { log: vi.fn(async () => undefined) };
  const service = new ChannelsService(prisma as never, {} as never, audit as never, [adapter as never]);
  const como = <T>(accountId: string, fn: () => Promise<T>) => TenantContext.run({ userId: 'u', accountId, role: 'MANAGER', isPlatformAdmin: false }, fn);
  return { service, adapter, prisma, audit, como };
}
const wa = (id: string, accountId: string, settings: Fila = {}) => ({ id, accountId, type: 'WHATSAPP', externalId: `n${id}`, credentials: 'x', settings });
const ajustes = { activo: true, zonaHoraria: 'America/Bogota', dias: [{ dia: 'FRIDAY' as const, abre: '0700', cierra: '1500' }] };

describe('ChannelsService: horario de llamadas', () => {
  it('leer un número real pregunta a Meta, que es donde vive el horario', async () => {
    const r = montar([wa('c1', 'A')]);
    const res = await r.como('A', () => r.service.ajustesDeLlamada('c1'));
    expect(r.adapter.leerAjustesLlamada).toHaveBeenCalledOnce();
    expect(res.dias).toEqual([{ dia: 'MONDAY', abre: '0900', cierra: '1700' }]);
  });

  it('si Meta no tiene días, se ofrece el horario inicial (lunes a viernes 8:00 a 18:00, Bogotá) apagado', async () => {
    const r = montar([wa('c1', 'A')]);
    r.adapter.leerAjustesLlamada.mockResolvedValueOnce({ activo: false, zonaHoraria: 'America/Bogota', dias: [] });
    const res = await r.como('A', () => r.service.ajustesDeLlamada('c1'));
    expect(res).toEqual({ ...AJUSTES_DE_LLAMADA_INICIALES, activo: false });
    expect(res.dias.map((d) => d.dia)).toEqual(['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY']);
    expect(res.dias.every((d) => d.abre === '0800' && d.cierra === '1800')).toBe(true);
    expect(res.zonaHoraria).toBe('America/Bogota');
  });

  it('guardar manda el horario a Meta y volver a leer devuelve lo mismo', async () => {
    const r = montar([wa('c1', 'A')]);
    r.adapter.leerAjustesLlamada.mockImplementation(async () => (r.adapter.guardarAjustesLlamada.mock.calls.at(-1) as unknown[])[1] as never);
    await r.como('A', () => r.service.guardarAjustesDeLlamada('c1', ajustes));
    expect(r.adapter.guardarAjustesLlamada).toHaveBeenCalledWith(expect.objectContaining({ id: 'c1' }), ajustes);
    expect(await r.como('A', () => r.service.ajustesDeLlamada('c1'))).toEqual(ajustes);
    expect(r.audit.log).toHaveBeenCalledWith('channel.calls_settings_updated', 'ChannelConnection', 'c1', expect.anything());
  });

  it('cambiar la cuenta A no manda nada a Meta para el número de la B (AC14)', async () => {
    const r = montar([wa('c1', 'A'), wa('c2', 'B')]);
    await r.como('A', () => r.service.guardarAjustesDeLlamada('c1', ajustes));
    expect(r.adapter.guardarAjustesLlamada).toHaveBeenCalledTimes(1);
    expect(r.adapter.guardarAjustesLlamada.mock.calls[0]![0]).toMatchObject({ id: 'c1', accountId: 'A' });
  });

  it('el número de otra cuenta no existe: ni se lee ni se guarda', async () => {
    const r = montar([wa('c2', 'B')]);
    await expect(r.como('A', () => r.service.ajustesDeLlamada('c2'))).rejects.toBeInstanceOf(NotFoundException);
    await expect(r.como('A', () => r.service.guardarAjustesDeLlamada('c2', ajustes))).rejects.toBeInstanceOf(NotFoundException);
    expect(r.adapter.leerAjustesLlamada).not.toHaveBeenCalled();
    expect(r.adapter.guardarAjustesLlamada).not.toHaveBeenCalled();
  });

  it('solo los números de WhatsApp tienen llamadas', async () => {
    const r = montar([{ ...wa('c1', 'A'), type: 'TELEGRAM' }]);
    await expect(r.como('A', () => r.service.ajustesDeLlamada('c1'))).rejects.toBeInstanceOf(BadRequestException);
  });

  it('un canal de pruebas guarda el horario en el propio CRM y no llama a Meta', async () => {
    const r = montar([wa('c1', 'A', { simulated: true })]);
    await r.como('A', () => r.service.guardarAjustesDeLlamada('c1', ajustes));
    expect(r.adapter.guardarAjustesLlamada).not.toHaveBeenCalled();
    expect(await r.como('A', () => r.service.ajustesDeLlamada('c1'))).toEqual(ajustes);
    expect(r.adapter.leerAjustesLlamada).not.toHaveBeenCalled();
  });

  it('si Meta falla al guardar, el error sube y no se deja constancia de un cambio que no ocurrió', async () => {
    const r = montar([wa('c1', 'A')]);
    r.adapter.guardarAjustesLlamada.mockRejectedValueOnce(new Error('WhatsApp no pudo guardar el horario de llamadas.'));
    await expect(r.como('A', () => r.service.guardarAjustesDeLlamada('c1', ajustes))).rejects.toThrow(/WhatsApp/);
    expect(r.audit.log).not.toHaveBeenCalled();
  });
});

describe('ajustesDeLlamadaSchema', () => {
  const ok = (v: unknown) => ajustesDeLlamadaSchema.safeParse(v).success;
  it('acepta el horario inicial', () => expect(ok(AJUSTES_DE_LLAMADA_INICIALES)).toBe(true));
  it('rechaza horas mal escritas, abrir después de cerrar y días repetidos', () => {
    const d = (abre: string, cierra: string) => ({ ...ajustes, dias: [{ dia: 'MONDAY', abre, cierra }] });
    expect(ok(d('8:00', '18:00'))).toBe(false);
    expect(ok(d('2500', '2600'))).toBe(false);
    expect(ok(d('1800', '0800'))).toBe(false);
    expect(ok(d('0800', '0800'))).toBe(false);
    expect(ok({ ...ajustes, dias: [d('0800', '1200').dias[0], d('1300', '1800').dias[0]] })).toBe(false);
  });
  it('rechaza un día inexistente, una zona vacía y campos de más', () => {
    expect(ok({ ...ajustes, dias: [{ dia: 'FUNDAY', abre: '0800', cierra: '1800' }] })).toBe(false);
    expect(ok({ ...ajustes, zonaHoraria: '' })).toBe(false);
    expect(ok({ ...ajustes, accountId: 'otra' })).toBe(false);
  });
  it('rechaza una zona horaria que no existe', () => expect(ok({ ...ajustes, zonaHoraria: 'Marte/Olimpo' })).toBe(false));
});
