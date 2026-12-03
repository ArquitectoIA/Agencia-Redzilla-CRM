import { describe, expect, it } from 'vitest';
import { WhatsAppCloudAdapter } from './whatsapp-cloud.adapter.js';

/** Lo que se le manda a WhatsApp: texto normal, texto citando un mensaje, reacción y quitar la reacción. */
describe('WhatsApp: paquete de salida', () => {
  it('texto simple, como siempre', () => {
    expect(WhatsAppCloudAdapter.buildPayload('57300', { type: 'TEXT', body: 'Hola' })).toEqual({
      messaging_product: 'whatsapp',
      to: '57300',
      type: 'text',
      text: { body: 'Hola', preview_url: true },
    });
  });

  it('texto que cita un mensaje lleva el contexto con el id de WhatsApp de ese mensaje', () => {
    const p = WhatsAppCloudAdapter.buildPayload('57300', { type: 'TEXT', body: 'Sí', replyToExternalId: 'wamid.CITA' });
    expect(p).toMatchObject({ type: 'text', context: { message_id: 'wamid.CITA' } });
  });

  it('reacción: emoji sobre el mensaje', () => {
    expect(WhatsAppCloudAdapter.buildPayload('57300', { type: 'REACTION', reaction: { targetExternalId: 'wamid.OBJ', emoji: '👍' } })).toEqual({
      messaging_product: 'whatsapp',
      to: '57300',
      type: 'reaction',
      reaction: { message_id: 'wamid.OBJ', emoji: '👍' },
    });
  });

  it('quitar la reacción manda el emoji vacío', () => {
    const p = WhatsAppCloudAdapter.buildPayload('57300', { type: 'REACTION', reaction: { targetExternalId: 'wamid.OBJ', emoji: null } });
    expect(p).toMatchObject({ type: 'reaction', reaction: { message_id: 'wamid.OBJ', emoji: '' } });
  });
});
