import { available, broadcastDailyAllowance } from './quota.js';

describe('cupo disponible para difusiones', () => {
  it('con cupo 250 y nada enviado deja 225: el cupo menos la reserva del 10 %', () => {
    expect(available({ limit: 250, broadcastRecipients24h: 0, allTemplateRecipients24h: 0 })).toBe(225);
    expect(broadcastDailyAllowance(250)).toBe(225);
  });

  it('descuenta lo que las difusiones ya enviaron en 24 h', () => {
    expect(available({ limit: 250, broadcastRecipients24h: 100, allTemplateRecipients24h: 100 })).toBe(125);
    expect(available({ limit: 250, broadcastRecipients24h: 225, allTemplateRecipients24h: 225 })).toBe(0);
  });

  it('D45: con sus 225 gastados la difusión no toca los 25 de la reserva', () => {
    expect(available({ limit: 250, broadcastRecipients24h: 225, allTemplateRecipients24h: 230 })).toBe(0);
  });

  it('si el chat ya gastó la reserva y más, la difusión espera: nunca pasa del cupo total', () => {
    expect(available({ limit: 250, broadcastRecipients24h: 0, allTemplateRecipients24h: 40 })).toBe(210);
    expect(available({ limit: 250, broadcastRecipients24h: 200, allTemplateRecipients24h: 240 })).toBe(10);
    expect(available({ limit: 250, broadcastRecipients24h: 0, allTemplateRecipients24h: 250 })).toBe(0);
  });

  it('nunca da negativo', () => {
    expect(available({ limit: 250, broadcastRecipients24h: 300, allTemplateRecipients24h: 400 })).toBe(0);
    expect(available({ limit: 0, broadcastRecipients24h: 0, allTemplateRecipients24h: 0 })).toBe(0);
  });

  it('la reserva redondea a favor del chat', () => {
    expect(available({ limit: 1000, broadcastRecipients24h: 0, allTemplateRecipients24h: 0 })).toBe(900);
    expect(available({ limit: 255, broadcastRecipients24h: 0, allTemplateRecipients24h: 0 })).toBe(229);
    expect(available({ limit: 5, broadcastRecipients24h: 0, allTemplateRecipients24h: 0 })).toBe(4);
  });

  it('un dato que falta no abre cupo', () => {
    const missing = undefined as unknown as number;
    expect(available({ limit: missing, broadcastRecipients24h: 0, allTemplateRecipients24h: 0 })).toBe(0);
    expect(available({ limit: 250, broadcastRecipients24h: missing, allTemplateRecipients24h: 0 })).toBe(0);
    expect(available({ limit: 250, broadcastRecipients24h: 0, allTemplateRecipients24h: Number.NaN })).toBe(0);
    const empty = null as unknown as number;
    expect(available({ limit: 250, broadcastRecipients24h: empty, allTemplateRecipients24h: empty })).toBe(0);
    expect(available({ limit: empty, broadcastRecipients24h: 0, allTemplateRecipients24h: 0 })).toBe(0);
  });

  it('un cupo sin fin o con decimales no rompe la cuenta', () => {
    expect(available({ limit: Number.POSITIVE_INFINITY, broadcastRecipients24h: 0, allTemplateRecipients24h: 0 })).toBe(0);
    expect(available({ limit: 250.7, broadcastRecipients24h: 0, allTemplateRecipients24h: 0 })).toBe(225);
  });

  it('un contador negativo no regala cupo', () => {
    expect(available({ limit: 250, broadcastRecipients24h: -100, allTemplateRecipients24h: 0 })).toBe(0);
    expect(available({ limit: 250, broadcastRecipients24h: 0, allTemplateRecipients24h: -50 })).toBe(0);
  });
});
