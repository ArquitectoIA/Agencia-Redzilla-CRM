import type { WhatsAppWebhook } from '../channels/adapters/whatsapp-cloud.adapter.js';
import { resumenDelWebhook } from './resumen-del-webhook.js';

const conValue = (value: Record<string, unknown>): WhatsAppWebhook =>
  ({ entry: [{ id: 'W', changes: [{ field: 'messages', value: { metadata: { phone_number_id: 'PN1' }, ...value } }] }] }) as unknown as WhatsAppWebhook;

describe('resumenDelWebhook', () => {
  it('un video recibido deja una línea que dice «video»', () => {
    const r = resumenDelWebhook(conValue({ messages: [{ id: 'm1', from: '573001112233', timestamp: '1', type: 'video', video: { id: 'f' } }] }));
    expect(r).toContain('video');
    expect(r).toContain('1');
  });

  it('cuenta varios mensajes por tipo', () => {
    const r = resumenDelWebhook(conValue({ messages: [{ type: 'text' }, { type: 'text' }, { type: 'image' }] }));
    expect(r).toContain('text×2');
    expect(r).toContain('image×1');
  });

  it('un webhook solo de estados (entregado, leído) no deja línea: sería ruido', () => {
    expect(resumenDelWebhook(conValue({ statuses: [{ id: 's', status: 'read' }] }))).toBeNull();
  });

  it('un cuerpo vacío o raro devuelve null y no lanza', () => {
    for (const b of [{}, null, { entry: {} }, { entry: [null] }, conValue({ messages: {} }), conValue({ messages: [null, { type: 5 }] })]) {
      expect(() => resumenDelWebhook(b as unknown as WhatsAppWebhook)).not.toThrow();
      expect(resumenDelWebhook(b as unknown as WhatsAppWebhook)).toBeNull();
    }
    expect(resumenDelWebhook({} as WhatsAppWebhook)).toBeNull();
  });

  it('nunca incluye teléfonos, nombres ni ids', () => {
    const r = resumenDelWebhook(
      conValue({ contacts: [{ wa_id: '573001112233', profile: { name: 'Ana' } }], messages: [{ id: 'wamid.SECRETO', from: '573001112233', type: 'video' }] }),
    ) as string;
    for (const prohibido of ['573001112233', 'Ana', 'wamid.SECRETO', 'PN1']) expect(r).not.toContain(prohibido);
  });

  it('un tipo raro (largo, con símbolos) no se cuela tal cual en el registro', () => {
    const r = resumenDelWebhook(conValue({ messages: [{ type: 'x'.repeat(500) + '\n<script>' }] })) as string;
    expect(r).toBe('Meta mandó 1 mensaje(s): xxxxxxxxxxxxxxxxxxxx×1');
    expect(r.length).toBeLessThan(200);
    expect(r).not.toContain('\n');
    expect(r).not.toContain('<script>');
  });

  it('con más de 10 tipos lo dice en vez de cortar en silencio', () => {
    const tipos = Array.from({ length: 12 }, (_, i) => ({ type: 't' + String.fromCharCode(97 + i) }));
    const r = resumenDelWebhook(conValue({ messages: tipos })) as string;
    expect(r).toContain('12 mensaje(s)');
    expect(r).toContain('+2 tipos más');
  });

  it('un tipo con mayúsculas se normaliza en vez de perder letras', () => {
    expect(resumenDelWebhook(conValue({ messages: [{ type: 'Video' }] }))).toContain('video×1');
  });
});
