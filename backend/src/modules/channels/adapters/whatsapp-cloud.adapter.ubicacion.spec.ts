import { describe, expect, it } from 'vitest';
import { WhatsAppCloudAdapter } from './whatsapp-cloud.adapter.js';

/** Enviar una ubicación por WhatsApp: lo que se le pide a Meta. */
const para = '573001234567';

describe('WhatsApp: enviar una ubicación', () => {
  it('manda las coordenadas con el nombre y la dirección del lugar', () => {
    const payload = WhatsAppCloudAdapter.buildPayload(para, { type: 'LOCATION', location: { latitude: 4.6533, longitude: -74.0836, name: 'Oficina Redzilla', address: 'Calle 1 # 2-3, Bogotá' } });
    expect(payload).toEqual({
      messaging_product: 'whatsapp',
      to: para,
      type: 'location',
      location: { latitude: 4.6533, longitude: -74.0836, name: 'Oficina Redzilla', address: 'Calle 1 # 2-3, Bogotá' },
    });
  });

  it('sin nombre ni dirección manda solo las coordenadas', () => {
    const payload = WhatsAppCloudAdapter.buildPayload(para, { type: 'LOCATION', location: { latitude: 4.6, longitude: -74.1 } });
    expect(payload.location).toEqual({ latitude: 4.6, longitude: -74.1 });
  });

  it('un nombre o una dirección en blanco no se mandan', () => {
    const payload = WhatsAppCloudAdapter.buildPayload(para, { type: 'LOCATION', location: { latitude: 4.6, longitude: -74.1, name: '   ', address: '' } });
    expect(payload.location).toEqual({ latitude: 4.6, longitude: -74.1 });
  });

  it('el cero es una coordenada válida (el ecuador y el meridiano de Greenwich)', () => {
    const payload = WhatsAppCloudAdapter.buildPayload(para, { type: 'LOCATION', location: { latitude: 0, longitude: 0 } });
    expect(payload.location).toEqual({ latitude: 0, longitude: 0 });
  });

  it('puede citar un mensaje del cliente', () => {
    const payload = WhatsAppCloudAdapter.buildPayload(para, { type: 'LOCATION', location: { latitude: 4.6, longitude: -74.1 }, replyToExternalId: 'wamid.Z' });
    expect(payload).toMatchObject({ type: 'location', context: { message_id: 'wamid.Z' } });
  });
});
