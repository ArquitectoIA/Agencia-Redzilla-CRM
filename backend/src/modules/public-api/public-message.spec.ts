import { toPublicMessage } from './public-message.js';

const base = {
  id: 'm1',
  accountId: 'acc-1',
  conversationId: 'c1',
  direction: 'INBOUND',
  senderType: 'CONTACT',
  senderUserId: null as string | null,
  type: 'TEXT',
  body: 'Hola, quiero cotizar un implante',
  mediaUrl: 'https://cdn.interno.co/privado/archivo.jpg?firma=abc',
  payload: { lat: 4.6, lng: -74.1, address: 'Calle 1 # 2-3' },
  templateName: 'bienvenida_v2',
  externalId: 'wamid.HBgM123',
  status: 'RECEIVED',
  error: 'token expirado de la cuenta',
  aiModel: 'claude-modelo-interno',
  createdAt: new Date('2026-12-02T10:00:00Z'),
};

describe('Mensaje público (E16)', () => {
  it('incluye solo los campos acordados', () => {
    const out = toPublicMessage(base);
    expect(Object.keys(out).sort()).toEqual(['body', 'createdAt', 'direction', 'id', 'senderType', 'senderUserId', 'status', 'type']);
    expect(out).toMatchObject({ id: 'm1', direction: 'INBOUND', senderType: 'CONTACT', senderUserId: null, type: 'TEXT', body: 'Hola, quiero cotizar un implante', status: 'RECEIVED' });
  });

  it('no filtra enlaces de archivos, ubicación, plantilla, id del canal, error ni modelo de IA', () => {
    const json = JSON.stringify(toPublicMessage(base));
    for (const internal of ['mediaUrl', 'cdn.interno', 'firma=abc', 'payload', 'lat', 'Calle 1', 'templateName', 'bienvenida_v2', 'externalId', 'wamid', 'error', 'token expirado', 'aiModel', 'claude-modelo', 'accountId', 'acc-1', 'conversationId']) {
      expect(json).not.toContain(internal);
    }
  });

  it('Q2: un mensaje del equipo lleva el id de quien lo escribió', () => {
    const out = toPublicMessage({ ...base, direction: 'OUTBOUND', senderType: 'USER', senderUserId: 'user-7', status: 'READ' });
    expect(out).toMatchObject({ direction: 'OUTBOUND', senderType: 'USER', senderUserId: 'user-7', status: 'READ' });
  });

  it('un mensaje sin texto (archivo, ubicación) devuelve body null, no omite el campo', () => {
    expect(toPublicMessage({ ...base, type: 'IMAGE', body: null })).toHaveProperty('body', null);
  });

  it('conserva el tipo tal cual, sin dar el contenido de lo que no es texto', () => {
    for (const type of ['TEXT', 'IMAGE', 'AUDIO', 'VIDEO', 'DOCUMENT', 'TEMPLATE', 'LOCATION', 'INTERACTIVE', 'UNSUPPORTED']) {
      const out = toPublicMessage({ ...base, type });
      expect(out.type).toBe(type);
      expect(JSON.stringify(out)).not.toContain('cdn.interno');
    }
  });
});
