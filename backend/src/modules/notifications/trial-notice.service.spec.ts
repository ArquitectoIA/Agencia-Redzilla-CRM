import { describe, expect, it, vi } from 'vitest';
import { TrialNoticeService, enHorarioDeAviso } from './trial-notice.service.js';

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
  const push = { sendToUser: vi.fn(async () => ({ sent: 1, removed: 0 })) };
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

  it('horario de aviso: de 8:00 a 19:59 hora de Bogotá', () => {
    expect(enHorarioDeAviso(DE_DIA)).toBe(true);
    expect(enHorarioDeAviso(DE_NOCHE)).toBe(false);
    expect(enHorarioDeAviso(new Date('2027-03-10T13:00:00.000Z'))).toBe(true); // 08:00
    expect(enHorarioDeAviso(new Date('2027-03-11T01:00:00.000Z'))).toBe(false); // 20:00
  });
});
