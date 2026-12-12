import { afterEach, describe, expect, it, vi } from 'vitest';
import { WhatsAppCloudAdapter } from './whatsapp-cloud.adapter.js';

/** Leer y guardar el horario de llamadas del número en Meta (plan llamadas-fase-1-entrantes, T017 y T018; AC13 y AC14). */
const crypto = { decrypt: () => JSON.stringify({ accessToken: 'TOKEN-SECRETO' }) };
const canal = { externalId: '1234', credentials: 'x' } as never;
const adapter = () => new WhatsAppCloudAdapter(crypto as never);

function responder(status: number, json: unknown) {
  const fetchMock = vi.fn(async (..._args: unknown[]) => new Response(JSON.stringify(json), { status }));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}
afterEach(() => vi.unstubAllGlobals());

const ajustes = {
  activo: true,
  zonaHoraria: 'America/Bogota',
  dias: [
    { dia: 'MONDAY' as const, abre: '0800', cierra: '1800' },
    { dia: 'TUESDAY' as const, abre: '0800', cierra: '1800' },
  ],
};

describe('WhatsApp: ajustes de llamada del número', () => {
  it('guardar manda calling.status y call_hours a /settings con el token del canal', async () => {
    const f = responder(200, { success: true });
    await adapter().guardarAjustesLlamada(canal, ajustes);
    const [url, init] = f.mock.calls[0] as [string, RequestInit];
    expect(url).toContain('/1234/settings');
    expect(init.method).toBe('POST');
    expect((init.headers as Record<string, string>).authorization).toBe('Bearer TOKEN-SECRETO');
    expect(JSON.parse(init.body as string)).toEqual({
      calling: {
        status: 'ENABLED',
        call_hours: {
          status: 'ENABLED',
          timezone_id: 'America/Bogota',
          weekly_operating_hours: [
            { day_of_week: 'MONDAY', open_time: '0800', close_time: '1800' },
            { day_of_week: 'TUESDAY', open_time: '0800', close_time: '1800' },
          ],
        },
      },
    });
  });

  it('apagar las llamadas manda DISABLED', async () => {
    const f = responder(200, { success: true });
    await adapter().guardarAjustesLlamada(canal, { ...ajustes, activo: false });
    expect(JSON.parse((f.mock.calls[0] as [string, RequestInit])[1].body as string).calling.status).toBe('DISABLED');
  });

  it('leer devuelve lo mismo que se guardó, con las horas en HHMM', async () => {
    const f = responder(200, {
      calling: {
        status: 'ENABLED',
        call_hours: { status: 'ENABLED', timezone_id: 'America/Bogota', weekly_operating_hours: [{ day_of_week: 'MONDAY', open_time: '0800', close_time: '1800' }] },
      },
    });
    const r = await adapter().leerAjustesLlamada(canal);
    expect(String((f.mock.calls[0] as [string])[0])).toContain('/1234/settings');
    expect(r).toEqual({ activo: true, zonaHoraria: 'America/Bogota', dias: [{ dia: 'MONDAY', abre: '0800', cierra: '1800' }] });
  });

  it('si Meta no tiene horario guardado, leer devuelve apagado y sin días', async () => {
    responder(200, {});
    expect(await adapter().leerAjustesLlamada(canal)).toEqual({ activo: false, zonaHoraria: 'America/Bogota', dias: [] });
  });

  it('los errores salen en español y sin el token', async () => {
    responder(400, { error: { message: 'Bad TOKEN-SECRETO thing', code: 100 } });
    const e = await adapter().guardarAjustesLlamada(canal, ajustes).catch((x: Error) => x);
    expect((e as Error).message).not.toContain('TOKEN-SECRETO');
    expect((e as Error).message).toMatch(/WhatsApp/);
  });

  it('sin token en el canal no llama a Meta', async () => {
    const f = responder(200, {});
    await expect(adapter().leerAjustesLlamada({ externalId: '1', credentials: null } as never)).rejects.toThrow(/token/i);
    expect(f).not.toHaveBeenCalled();
  });
});
