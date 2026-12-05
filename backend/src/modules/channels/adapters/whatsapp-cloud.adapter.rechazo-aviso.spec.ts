import { describe, expect, it } from 'vitest';
import { WhatsAppCloudAdapter } from './whatsapp-cloud.adapter.js';

/**
 * WhatsApp puede aceptar un envío y avisar del fallo después, por el webhook de estados. Ese aviso trae título, código, explicación y detalle:
 * todo eso queda en el mensaje fallido, no solo el título («Media upload error»).
 */
describe('WhatsApp: motivo completo en el aviso de que un mensaje falló', () => {
  const channel = { accountId: 'acc1', channelId: 'ch1' };
  const avisar = (errors?: object[]) =>
    WhatsAppCloudAdapter.parseWebhook(
      { entry: [{ id: 'w', changes: [{ field: 'messages', value: { metadata: { phone_number_id: 'PN1' }, statuses: [{ id: 'wamid.1', status: 'failed', ...(errors ? { errors } : {}) }] } }] }] } as never,
      () => channel,
    ).statuses[0]?.error;

  it('trae el título, la explicación, el detalle y el código', () => {
    expect(avisar([{ code: 131053, title: 'Media upload error', message: 'Media upload error', error_data: { details: 'Unsupported audio codec' } }])).toBe('Media upload error · Unsupported audio codec (código 131053)');
  });

  it('une título y mensaje cuando son distintos', () => {
    expect(avisar([{ code: 131026, title: 'Message undeliverable', message: 'Message undeliverable: receiver is incapable' }])).toBe('Message undeliverable · Message undeliverable: receiver is incapable (código 131026)');
  });

  it('con solo el título sigue funcionando', () => {
    expect(avisar([{ title: 'Media upload error' }])).toBe('Media upload error');
  });

  it('un aviso fallido sin errores no inventa un motivo', () => {
    expect(avisar()).toBeUndefined();
  });

  it('acota el texto para que quepa en el mensaje fallido', () => {
    expect((avisar([{ code: 1, title: 'x'.repeat(2000) }]) ?? '').length).toBeLessThanOrEqual(500);
  });
});
