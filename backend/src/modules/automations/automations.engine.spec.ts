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
