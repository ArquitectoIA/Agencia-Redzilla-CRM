import { describe, expect, it } from 'vitest';
import { WhatsAppCloudAdapter, type WhatsAppWebhook } from './whatsapp-cloud.adapter.js';

/** Avisos de llamada de Meta (campo `calls`): qué evento sale de cada cuerpo. */
const canal = (id: string) => (id === 'PN1' ? { accountId: 'acc-1', channelId: 'ch-1' } : undefined);

const conLlamada = (call: Record<string, unknown>, extra: Record<string, unknown> = {}): WhatsAppWebhook =>
  ({
    object: 'whatsapp_business_account',
    entry: [
      {
        id: 'WABA1',
        changes: [
          {
            field: 'calls',
            value: {
              messaging_product: 'whatsapp',
              metadata: { phone_number_id: 'PN1', display_phone_number: '15550001111' },
              contacts: [{ wa_id: '573001112233', profile: { name: 'Ana Gómez' } }],
              calls: [call],
              ...extra,
            },
          },
        ],
      },
    ],
  }) as unknown as WhatsAppWebhook;

const connect = {
  id: 'wacid.ABC123',
  to: '15550001111',
  from: '573001112233',
  event: 'connect',
  timestamp: '1700000000',
  direction: 'USER_INITIATED',
  session: { sdp_type: 'offer', sdp: 'v=0\r\no=- 1 1 IN IP4 0.0.0.0\r\n' },
};

describe('WhatsApp: llamadas que entran (parseCalls)', () => {
  it('un connect trae quién llama, el id de la llamada y la oferta de audio', () => {
    const [evento, ...resto] = WhatsAppCloudAdapter.parseCalls(conLlamada(connect), canal);
    expect(resto).toEqual([]);
    expect(evento).toEqual({
      tipo: 'connect',
      accountId: 'acc-1',
      channelId: 'ch-1',
      callId: 'wacid.ABC123',
      from: { identifiers: [{ type: 'PHONE', value: '573001112233' }], name: 'Ana Gómez' },
      timestamp: new Date(1700000000 * 1000).toISOString(),
      sdpOffer: 'v=0\r\no=- 1 1 IN IP4 0.0.0.0\r\n',
    });
  });

  it('si quien llama no muestra teléfono, se guarda su BSUID con el alcance de la cuenta de WhatsApp', () => {
    const body = conLlamada({ ...connect, from: undefined, from_user_id: 'CO.abc123' }, { contacts: [{ user_id: 'CO.abc123', profile: { name: 'Sin Teléfono', username: 'sintelefono' } }] });
    const [evento] = WhatsAppCloudAdapter.parseCalls(body, canal);
    expect(evento).toMatchObject({
      tipo: 'connect',
      from: { identifiers: [{ type: 'BSUID', value: 'CO.abc123', scope: 'WABA1' }], name: 'Sin Teléfono', username: 'sintelefono' },
    });
  });

  it('un terminate de una llamada contestada trae la duración', () => {
    const [evento] = WhatsAppCloudAdapter.parseCalls(
      conLlamada({ id: 'wacid.ABC123', event: 'terminate', direction: 'USER_INITIATED', timestamp: '1700000070', status: 'COMPLETED', start_time: '1700000010', end_time: '1700000070', duration: 60 }),
      canal,
    );
    expect(evento).toEqual({
      tipo: 'terminate',
      accountId: 'acc-1',
      channelId: 'ch-1',
      callId: 'wacid.ABC123',
      status: 'COMPLETED',
      durationSec: 60,
      startedAt: new Date(1700000010 * 1000).toISOString(),
      endedAt: new Date(1700000070 * 1000).toISOString(),
    });
  });

  it('un terminate sin duración es una llamada que nadie contestó', () => {
    const [evento] = WhatsAppCloudAdapter.parseCalls(conLlamada({ id: 'wacid.ABC123', event: 'terminate', direction: 'USER_INITIATED', timestamp: '1700000070', status: 'COMPLETED' }), canal);
    expect(evento).toMatchObject({ tipo: 'terminate', status: 'COMPLETED' });
    expect(evento).not.toHaveProperty('durationSec');
  });

  it('un terminate fallido deja el motivo sin datos personales', () => {
    const [evento] = WhatsAppCloudAdapter.parseCalls(
      conLlamada({ id: 'wacid.ABC123', event: 'terminate', direction: 'USER_INITIATED', timestamp: '1700000070', status: 'FAILED', errors: [{ code: 138012, message: 'Media negotiation failed' }] }),
      canal,
    );
    expect(evento).toMatchObject({ tipo: 'terminate', status: 'FAILED', errorMessage: 'Media negotiation failed' });
  });

  it('las llamadas que salen del negocio (fase 3) y los números sin canal se ignoran', () => {
    expect(WhatsAppCloudAdapter.parseCalls(conLlamada({ ...connect, direction: 'BUSINESS_INITIATED' }), canal)).toEqual([]);
    const ajeno = conLlamada(connect);
    ajeno.entry![0]!.changes![0]!.value!.metadata!.phone_number_id = 'OTRO';
    expect(WhatsAppCloudAdapter.parseCalls(ajeno, canal)).toEqual([]);
  });

  it('un connect sin oferta de audio o sin id no sirve y no lanza', () => {
    expect(WhatsAppCloudAdapter.parseCalls(conLlamada({ ...connect, session: undefined }), canal)).toEqual([]);
    expect(WhatsAppCloudAdapter.parseCalls(conLlamada({ ...connect, id: undefined }), canal)).toEqual([]);
  });

  it('un cuerpo raro no lanza y devuelve vacío', () => {
    expect(WhatsAppCloudAdapter.parseCalls({} as WhatsAppWebhook, canal)).toEqual([]);
    expect(WhatsAppCloudAdapter.parseCalls({ entry: [{ id: 'x', changes: [{ field: 'calls', value: { calls: 'no-es-lista' } }] }] } as unknown as WhatsAppWebhook, canal)).toEqual([]);
    expect(WhatsAppCloudAdapter.parseCalls({ entry: [{ id: 'x', changes: [{ field: 'messages', value: { metadata: { phone_number_id: 'PN1' }, messages: [] } }] }] } as WhatsAppWebhook, canal)).toEqual([]);
  });
});
