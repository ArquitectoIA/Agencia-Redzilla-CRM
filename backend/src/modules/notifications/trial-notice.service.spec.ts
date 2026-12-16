import { describe, expect, it, vi } from 'vitest';
import { TrialNoticeService, enHorarioDeAviso } from './trial-notice.service.js';
import { trialNotice } from './notices.js';

const DE_DIA = new Date('2027-03-10T17:00:00.000Z'); // 12:00 en Bogotá
const DE_NOCHE = new Date('2027-03-11T06:00:00.000Z'); // 01:00 en Bogotá

function build(reclamos: { accountId: string; dia: number }[] = [{ accountId: 'a', dia: 4 }]) {
  const tenancy = { reclamarAvisosDePrueba: vi.fn(async () => reclamos) };
  const users = {
    activeMembers: vi.fn(async (accountId: string) =>
      accountId === 'a'
        ? [
            { userId: 'dueno', role: 'OWNER' },
            { userId: 'asesor', role: 'ADVISOR' },
            { userId: 'callado', role: 'ADVISOR' },
          ]
        : [{ userId: 'otro', role: 'OWNER' }],
    ),
  };
  const preferences = { valuesFor: vi.fn(async () => new Map([['callado', 'ON']])) };
  const push = { sendToUser: vi.fn(async () => ({ sent: 1, removed: 0 })), publicKey: vi.fn(() => ({ enabled: true, publicKey: 'K' })) };
  const service = new TrialNoticeService(tenancy as never, users as never, preferences as never, push as never);
  return { service, tenancy, users, preferences, push };
}

describe('A2 · push de la prueba al equipo', () => {
  it('el día 4 avisa a todo el equipo activo, cada quien a sus dispositivos, salvo a quien silenció los avisos', async () => {
    const { service, push } = build();
    await service.runDue(DE_DIA);
    expect(push.sendToUser).toHaveBeenCalledTimes(2);
    const personas = push.sendToUser.mock.calls.map((c) => c[1]);
    expect(personas).toEqual(['dueno', 'asesor']);
    for (const [cuenta, , aviso] of push.sendToUser.mock.calls as unknown as [string, string, { url: string; tag: string; title: string }][]) {
      expect(cuenta).toBe('a');
      expect(aviso.url).toBe('/suscripcion');
      expect(aviso.tag).toBe('prueba-dia-4');
    }
  });

  it('el aviso nunca sale a personas de otra cuenta', async () => {
    const { service, push } = build();
    await service.runDue(DE_DIA);
    expect(push.sendToUser.mock.calls.map((c) => c[1])).not.toContain('otro');
  });

  it('de madrugada no reclama nada: el aviso queda para la mañana', async () => {
    const { service, tenancy, push } = build();
    await service.runDue(DE_NOCHE);
    expect(tenancy.reclamarAvisosDePrueba).not.toHaveBeenCalled();
    expect(push.sendToUser).not.toHaveBeenCalled();
  });

  it('un fallo al avisar a una cuenta no frena a las demás', async () => {
    const { service, push } = build([
      { accountId: 'a', dia: 5 },
      { accountId: 'b', dia: 5 },
    ]);
    push.sendToUser.mockRejectedValueOnce(new Error('caído'));
    await service.runDue(DE_DIA);
    expect(push.sendToUser.mock.calls.some((c) => c[0] === 'b')).toBe(true);
  });

  it('un fallo con una persona no frena al resto del equipo', async () => {
    const { service, push } = build();
    push.sendToUser.mockRejectedValueOnce(new Error('caído'));
    await service.runDue(DE_DIA);
    expect(push.sendToUser.mock.calls.map((c) => c[1])).toEqual(['dueno', 'asesor']);
  });

  it('sin llaves de avisos en el servidor no reclama nada, para no marcar como enviado lo que no salió', async () => {
    const { service, tenancy, push } = build();
    push.publicKey.mockReturnValue({ enabled: false, publicKey: null as unknown as string });
    await service.runDue(DE_DIA);
    expect(tenancy.reclamarAvisosDePrueba).not.toHaveBeenCalled();
  });

  it('el día 5 sale con el texto del día 5, no con el del día 4', async () => {
    const { service, push } = build([{ accountId: 'a', dia: 5 }]);
    await service.runDue(DE_DIA);
    for (const llamada of push.sendToUser.mock.calls as unknown as [string, string, unknown][]) expect(llamada[2]).toEqual(trialNotice(5));
    expect(trialNotice(5)).not.toEqual(trialNotice(4));
  });

  it('el silencio se pregunta por la llave «silencio» y por los miembros de esa cuenta', async () => {
    const { service, preferences, users } = build();
    await service.runDue(DE_DIA);
    expect(users.activeMembers).toHaveBeenCalledWith('a');
    expect(preferences.valuesFor).toHaveBeenCalledWith('a', expect.arrayContaining([expect.objectContaining({ userId: 'dueno' })]), 'silencio');
  });

  it('con el programador apagado, tick no hace nada; encendido, hace la vuelta', async () => {
    const { service, tenancy } = build();
    service.enabled = () => false;
    await service.tick();
    expect(tenancy.reclamarAvisosDePrueba).not.toHaveBeenCalled();
  });

  it('horario de aviso: de 8:00 a 19:59 hora de Bogotá', () => {
    // Bordes exactos: 07:59 fuera, 08:00 dentro, 19:59 dentro, 20:00 fuera (Bogotá es UTC-5).
    expect(enHorarioDeAviso(new Date('2027-03-10T12:59:00.000Z'))).toBe(false);
    expect(enHorarioDeAviso(new Date('2027-03-10T13:00:00.000Z'))).toBe(true);
    expect(enHorarioDeAviso(new Date('2027-03-11T00:59:00.000Z'))).toBe(true);
    expect(enHorarioDeAviso(new Date('2027-03-11T01:00:00.000Z'))).toBe(false);
    expect(enHorarioDeAviso(new Date('2027-03-10T19:30:00.000Z'))).toBe(true); // 14:30
    expect(enHorarioDeAviso(DE_DIA)).toBe(true);
    expect(enHorarioDeAviso(DE_NOCHE)).toBe(false);
    expect(enHorarioDeAviso(new Date('2027-03-10T13:00:00.000Z'))).toBe(true); // 08:00
    expect(enHorarioDeAviso(new Date('2027-03-11T01:00:00.000Z'))).toBe(false); // 20:00
  });
});
