import { nodeSchema } from './automation.types.js';

describe('nodo «Enviar plantilla»', () => {
  it('al guardar conserva el idioma elegido', () => {
    const data = { kind: 'action', action: 'send_template', templateName: 'aviso', templateLanguage: 'en_US' };
    expect(nodeSchema.parse({ id: 'n1', position: { x: 0, y: 0 }, data }).data).toEqual(data);
  });
});
