import type { WhatsAppWebhook } from '../channels/adapters/whatsapp-cloud.adapter.js';
import { avisosDeMeta } from './avisos-de-meta.js';

const conocido = (id: string) => id === 'PN1';
const cambio = (value: Record<string, unknown>, field = 'messages'): WhatsAppWebhook => ({
  object: 'whatsapp_business_account',
  entry: [{ id: 'WABA1', changes: [{ field, value: { metadata: { phone_number_id: 'PN1' }, ...value } as never }] }],
});

describe('avisosDeMeta', () => {
  it('un mensaje normal no deja aviso', () => {
    const body = cambio({ messages: [{ id: 'm1', from: '573001112233', timestamp: '1', type: 'text', text: { body: 'hola' } }] });
    expect(avisosDeMeta(body, conocido)).toEqual([]);
  });

  it('un error de nivel superior (el que el lector ignoraba) deja aviso con código, título y detalle', () => {
    const body = cambio({ errors: [{ code: 131052, title: 'Media file too large', message: 'Unable to download the media sent by the user', error_data: { details: 'limit 100MB' } }] });
    const avisos = avisosDeMeta(body, conocido);
    expect(avisos).toHaveLength(1);
    expect(avisos[0]).toContain('131052');
    expect(avisos[0]).toContain('Media file too large');
    expect(avisos[0]).toContain('Unable to download the media sent by the user');
    expect(avisos[0]).toContain('limit 100MB');
  });

  it('un mensaje «no soportado» deja aviso con el código y el título de Meta', () => {
    const body = cambio({ messages: [{ id: 'm1', from: '573001112233', timestamp: '1', type: 'unsupported', errors: [{ code: 131051, title: 'Unsupported message type' }] }] });
    const avisos = avisosDeMeta(body, conocido);
    expect(avisos).toHaveLength(1);
    expect(avisos[0]).toContain('no soportado');
    expect(avisos[0]).toContain('131051');
  });

  it('un video, audio, imagen o documento que llega sin id de archivo deja aviso', () => {
    const body = cambio({ messages: [{ id: 'm1', from: '573001112233', timestamp: '1', type: 'video', video: { mime_type: 'video/mp4' } }] });
    const avisos = avisosDeMeta(body, conocido);
    expect(avisos).toHaveLength(1);
    expect(avisos[0]).toContain('video');
  });

  it('un cambio de un número que el CRM no conoce deja aviso (si no, se pierde en silencio)', () => {
    const body: WhatsAppWebhook = { entry: [{ id: 'W', changes: [{ field: 'messages', value: { metadata: { phone_number_id: 'OTRO' }, messages: [{ id: 'm', timestamp: '1', type: 'text', text: { body: 'x' } }] } }] }] };
    const avisos = avisosDeMeta(body, conocido);
    expect(avisos).toHaveLength(1);
    expect(avisos[0]).toMatch(/canal/i);
  });

  it('un cambio que no es de mensajes (otro «field») deja aviso con el nombre del campo', () => {
    const avisos = avisosDeMeta(cambio({}, 'message_template_status_update'), conocido);
    expect(avisos).toHaveLength(1);
    expect(avisos[0]).toContain('message_template_status_update');
  });

  it('nunca incluye teléfonos, ids de mensaje ni de número de WhatsApp', () => {
    const body = cambio({
      contacts: [{ wa_id: '573001112233', profile: { name: 'Ana' } }],
      messages: [{ id: 'wamid.SECRETO', from: '573001112233', timestamp: '1', type: 'unsupported', errors: [{ code: 1, title: 'x' }] }],
      errors: [{ code: 2, title: 'y' }],
    });
    const texto = avisosDeMeta(body, conocido).join('\n');
    expect(texto).not.toContain('573001112233');
    expect(texto).not.toContain('wamid.SECRETO');
    expect(texto).not.toContain('Ana');
    expect(texto).not.toContain('PN1');
  });

  it('un cuerpo con tipos inesperados no lanza (el webhook debe seguir respondiendo 200)', () => {
    const raros = [
      cambio({ errors: [{ code: 1, title: 123 }] }),
      cambio({ errors: [null] }),
      cambio({ errors: {} }),
      cambio({ messages: {} }),
      cambio({ messages: [null, { type: 5 }, { type: 'video', video: 'x' }] }),
      { entry: [{ id: 'x', changes: [{ field: 5, value: { metadata: { phone_number_id: 'PN1' } } }] }] },
      { entry: {} },
      { entry: [null] },
      null,
    ] as unknown as WhatsAppWebhook[];
    for (const body of raros) expect(() => avisosDeMeta(body, conocido)).not.toThrow();
  });

  it('un tipo como «constructor» no cuenta como archivo sin id', () => {
    const body = cambio({ messages: [{ id: 'm', timestamp: '1', type: 'constructor' }] });
    expect(avisosDeMeta(body, conocido)).toEqual([]);
  });

  it('tapa los números largos del texto de Meta (teléfonos o ids) y limita cuántos avisos salen por petición', () => {
    const body = cambio({ errors: [{ code: 4, title: 'No se pudo enviar a 5215512345678 ni wamid.HBgLNTIxNTUxMjM0NTY3OA' }] });
    const texto = avisosDeMeta(body, conocido).join('\n');
    expect(texto).not.toContain('5215512345678');
    expect(texto).not.toContain('HBgLNTIxNTUxMjM0NTY3OA');
    const muchos = cambio({ errors: Array.from({ length: 500 }, (_, i) => ({ code: i, title: 't' })) });
    expect(avisosDeMeta(muchos, conocido).length).toBeLessThanOrEqual(21);
  });

  it('recorta los textos largos y aguanta un cuerpo vacío o raro', () => {
    const largo = 'a'.repeat(5000);
    const avisos = avisosDeMeta(cambio({ errors: [{ code: 3, title: largo }] }), conocido);
    expect(avisos[0].length).toBeLessThan(700);
    expect(avisosDeMeta({} as WhatsAppWebhook, conocido)).toEqual([]);
    expect(avisosDeMeta({ entry: [{ id: 'x', changes: [{ field: 'messages' }] }] } as WhatsAppWebhook, conocido)).toEqual([]);
  });

  it('el campo de llamadas es conocido: no se anota como «otro tipo», pero un campo desconocido sí', () => {
    const llamada = cambio({ calls: [{ id: 'wacid.A', event: 'connect', direction: 'USER_INITIATED' }] }, 'calls');
    expect(avisosDeMeta(llamada, conocido)).toEqual([]);
    expect(avisosDeMeta(cambio({}, 'account_alerts'), conocido)).toEqual(['Aviso de Meta de otro tipo (campo account_alerts)']);
  });
});
