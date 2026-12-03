import { AutomationsEngine } from './automations.engine.js';

describe('AutomationsEngine.matchesTrigger', () => {
  const ctx = { accountId: 'a', messageText: 'Hola, ¿cuál es el PRECIO del plan?' };

  it('palabras clave sin importar mayúsculas', () => {
    expect(AutomationsEngine.matchesTrigger({ type: 'MESSAGE_RECEIVED', keywords: ['precio'] }, 'MESSAGE_RECEIVED', ctx)).toBe(true);
    expect(AutomationsEngine.matchesTrigger({ type: 'MESSAGE_RECEIVED', keywords: ['envío'] }, 'MESSAGE_RECEIVED', ctx)).toBe(false);
  });

  it('sin palabras clave aplica a cualquier mensaje', () => {
    expect(AutomationsEngine.matchesTrigger({ type: 'MESSAGE_RECEIVED' }, 'MESSAGE_RECEIVED', ctx)).toBe(true);
  });

  it('no mezcla tipos de disparador', () => {
    expect(AutomationsEngine.matchesTrigger({ type: 'TAG_ADDED' }, 'MESSAGE_RECEIVED', ctx)).toBe(false);
  });

  it('filtra por etiqueta y por etapa', () => {
    expect(AutomationsEngine.matchesTrigger({ type: 'TAG_ADDED', tagName: 'VIP' }, 'TAG_ADDED', { accountId: 'a', tagName: 'VIP' })).toBe(true);
    expect(AutomationsEngine.matchesTrigger({ type: 'STAGE_CHANGED', stageName: 'Ganado' }, 'STAGE_CHANGED', { accountId: 'a', stageName: 'Propuesta' })).toBe(false);
  });
});

describe('AutomationsEngine: acción «Enviar plantilla»', () => {
  function run(result: { sent: boolean; reason?: string }) {
    const sendTemplateForSystem = vi.fn().mockResolvedValue(result);
    const engine = Object.create(AutomationsEngine.prototype) as AutomationsEngine;
    Object.assign(engine, { inbox: { sendTemplateForSystem } });
    const node = { id: 'n1', data: { kind: 'action', action: 'send_template', templateName: 'aviso', templateLanguage: 'es' } };
    const out = (engine as unknown as { execute(n: unknown, c: unknown): Promise<string> }).execute(node, { accountId: 'a', conversationId: 'c1' });
    return { out, sendTemplateForSystem };
  }

  it('envía por la bandeja con el idioma elegido', async () => {
    const { out, sendTemplateForSystem } = run({ sent: true });
    expect(await out).toBe('plantilla enviada');
    expect(sendTemplateForSystem).toHaveBeenCalledWith('a', 'c1', 'aviso', 'es');
  });

  it('si no se envía deja el motivo en el historial', async () => {
    expect(await run({ sent: false, reason: 'varios datos' }).out).toBe('plantilla no enviada: varios datos');
  });
});
