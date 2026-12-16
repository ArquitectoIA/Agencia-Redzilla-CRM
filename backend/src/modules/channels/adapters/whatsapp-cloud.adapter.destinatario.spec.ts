import { afterEach, describe, expect, it, vi } from 'vitest';
import { WhatsAppCloudAdapter } from './whatsapp-cloud.adapter.js';

describe('WhatsAppCloudAdapter: a quién va el mensaje', () => {
  it('con teléfono se manda en `to`', () => {
    const p = WhatsAppCloudAdapter.buildPayload('573001234567', { type: 'TEXT', body: 'hola' }, 'PHONE');
    expect(p).toMatchObject({ to: '573001234567' });
    expect(p).not.toHaveProperty('recipient');
  });

  it('sin tipo se entiende que es teléfono (compatibilidad)', () => {
    expect(WhatsAppCloudAdapter.buildPayload('573001234567', { type: 'TEXT', body: 'hola' })).toMatchObject({ to: '573001234567' });
  });

  it('con usuario de WhatsApp (BSUID) se manda en `recipient` y no en `to`', () => {
    const p = WhatsAppCloudAdapter.buildPayload('CO.1459999414', { type: 'TEXT', body: 'hola' }, 'BSUID');
    expect(p).toMatchObject({ recipient: 'CO.1459999414', type: 'text' });
    expect(p).not.toHaveProperty('to');
  });

  it('también en reacciones, archivos y plantillas', () => {
    const r = WhatsAppCloudAdapter.buildPayload('CO.1', { type: 'REACTION', reaction: { targetExternalId: 'w', emoji: '👍' } }, 'BSUID');
    const i = WhatsAppCloudAdapter.buildPayload('CO.1', { type: 'IMAGE', media: { providerMediaId: 'M' } }, 'BSUID');
    const t = WhatsAppCloudAdapter.buildPayload('CO.1', { type: 'TEMPLATE', templateName: 'x' }, 'BSUID');
    for (const p of [r, i, t]) {
      expect(p).toMatchObject({ recipient: 'CO.1' });
      expect(p).not.toHaveProperty('to');
    }
  });
});

describe('WhatsAppCloudAdapter.send con tipo de destinatario', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('lo que sale hacia Meta lleva `recipient` cuando el target es un BSUID', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ messages: [{ id: 'wamid.1' }] }) });
    vi.stubGlobal('fetch', fetchMock);
    const crypto = { decrypt: () => JSON.stringify({ accessToken: 'tok' }) };
    const adapter = new WhatsAppCloudAdapter(crypto as never);
    await adapter.send({ externalId: 'PN1', credentials: 'x' } as never, { recipient: 'CO.1459999414', recipientType: 'BSUID' }, { type: 'TEXT', body: 'hola' });
    const enviado = JSON.parse(fetchMock.mock.calls[0][1].body as string);
    expect(enviado.recipient).toBe('CO.1459999414');
    expect(enviado.to).toBeUndefined();
  });
});

describe('Mensaje con botones de respuesta (E2)', () => {
  it('sale como interactive/button con el texto y cada botón con su id y título', () => {
    const p = WhatsAppCloudAdapter.buildPayload('573001234567', { type: 'INTERACTIVE', body: '¿Qué te interesa?', buttons: [{ id: 'rz:q:r1:q:b1', title: 'Casas' }, { id: 'rz:q:r1:q:b2', title: 'Apartamentos' }] });
    expect(p).toEqual({
      messaging_product: 'whatsapp',
      to: '573001234567',
      type: 'interactive',
      interactive: {
        type: 'button',
        body: { text: '¿Qué te interesa?' },
        action: { buttons: [{ type: 'reply', reply: { id: 'rz:q:r1:q:b1', title: 'Casas' } }, { type: 'reply', reply: { id: 'rz:q:r1:q:b2', title: 'Apartamentos' } }] },
      },
    });
  });
});
