import { parseCoexistence } from './whatsapp-coexistencia.js';
import type { WhatsAppWebhook } from './whatsapp-cloud.adapter.js';

const canal = { accountId: 'acc1', channelId: 'ch1' };
const resolver = (id: string) => (id === 'PN1' ? canal : undefined);

const aviso = (field: string, value: Record<string, unknown>): WhatsAppWebhook =>
  ({ object: 'whatsapp_business_account', entry: [{ id: 'waba-1', changes: [{ field, value: { messaging_product: 'whatsapp', metadata: { phone_number_id: 'PN1', display_phone_number: '573000000000' }, ...value } }] }] }) as WhatsAppWebhook;

describe('parseCoexistence · eco de lo enviado desde el teléfono (smb_message_echoes)', () => {
  const eco = (echo: Record<string, unknown>, contacts: unknown[] = [{ wa_id: '573001234567', user_id: 'CO.123', profile: { username: 'ana' } }]) =>
    aviso('smb_message_echoes', { contacts, message_echoes: [{ from: '573000000000', to: '573001234567', to_user_id: 'CO.123', id: 'wamid.eco1', timestamp: '1764600000', type: 'text', text: { body: 'Hola desde el cel' }, ...echo }] });

  it('es saliente: el contacto es el DESTINATARIO (to), no quien envía (from)', () => {
    const { messages } = parseCoexistence(eco({}), resolver);
    expect(messages).toHaveLength(1);
    const m = messages[0]!;
    expect(m).toMatchObject({ accountId: 'acc1', channelId: 'ch1', externalMessageId: 'wamid.eco1', direction: 'OUTBOUND', type: 'TEXT', body: 'Hola desde el cel', imported: false });
    expect(m.contact.identifiers).toEqual([
      { type: 'PHONE', value: '573001234567' },
      { type: 'BSUID', value: 'CO.123', scope: 'waba-1' },
    ]);
    expect(m.contact.username).toBe('ana');
    expect(m.timestamp).toBe(new Date(1764600000 * 1000).toISOString());
  });

  it('nunca usa el número del negocio (from) como identificador del contacto', () => {
    const { messages } = parseCoexistence(eco({}), resolver);
    expect(messages[0]!.contact.identifiers.some((i) => i.value === '573000000000')).toBe(false);
  });

  it('sin teléfono (usuario con @usuario) se queda con el BSUID', () => {
    const { messages } = parseCoexistence(eco({ to: undefined }, [{ user_id: 'CO.123', profile: { username: 'ana' } }]), resolver);
    expect(messages[0]!.contact.identifiers).toEqual([{ type: 'BSUID', value: 'CO.123', scope: 'waba-1' }]);
  });

  it('guarda el archivo (imagen con pie) y su pie de foto', () => {
    const { messages } = parseCoexistence(eco({ type: 'image', text: undefined, image: { id: 'MEDIA1', mime_type: 'image/jpeg', caption: 'mira' } }), resolver);
    expect(messages[0]).toMatchObject({ type: 'IMAGE', body: 'mira', media: { kind: 'IMAGE', providerMediaId: 'MEDIA1', mimeType: 'image/jpeg' } });
  });

  it('un tipo desconocido se guarda como no soportado, sin perderlo', () => {
    const { messages } = parseCoexistence(eco({ type: 'contacts', text: undefined }), resolver);
    expect(messages[0]).toMatchObject({ type: 'UNSUPPORTED', payload: { kind: 'unsupported', originalType: 'contacts' } });
  });

  it('una edición cambia el texto del mensaje original, no crea otro', () => {
    const { messages } = parseCoexistence(eco({ id: 'wamid.edit', type: 'edit', text: undefined, edit: { original_message_id: 'wamid.eco1', message: { type: 'text', text: { body: 'corregido' } } } }), resolver);
    expect(messages).toHaveLength(1);
    expect(messages[0]).toMatchObject({ externalMessageId: 'wamid.edit', edit: { originalExternalId: 'wamid.eco1', body: 'corregido' } });
  });

  it('un borrado apunta al mensaje original', () => {
    const { messages } = parseCoexistence(eco({ id: 'wamid.rev', type: 'revoke', text: undefined, revoke: { original_message_id: 'wamid.eco1' } }), resolver);
    expect(messages[0]).toMatchObject({ externalMessageId: 'wamid.rev', revoke: { originalExternalId: 'wamid.eco1' } });
  });

  it('un número que no es de ninguna cuenta se ignora', () => {
    const otro = eco({});
    otro.entry![0]!.changes![0]!.value!.metadata!.phone_number_id = 'OTRO';
    expect(parseCoexistence(otro, resolver).messages).toEqual([]);
  });

  it('un eco sin ningún identificador del destinatario no se puede ubicar y se ignora', () => {
    expect(parseCoexistence(eco({ to: undefined, to_user_id: undefined }, []), resolver).messages).toEqual([]);
  });

  it('un aviso de mensajes normales no produce nada aquí', () => {
    const normal = aviso('messages', { messages: [{ id: 'wamid.x', from: '573001234567', timestamp: '1764600000', type: 'text', text: { body: 'hola' } }] });
    expect(parseCoexistence(normal, resolver)).toEqual({ messages: [], historia: [] });
  });
});

describe('parseCoexistence · historial (history)', () => {
  const hist = (threads: unknown[], metadata: Record<string, unknown> = { phase: 1, chunk_order: 2, progress: 40 }) => aviso('history', { history: [{ metadata, threads }] });
  const hilo = (messages: unknown[], context: Record<string, unknown> = { wa_id: '573001234567', user_id: 'CO.123' }) => ({ id: '573001234567', context, messages });

  it('un mensaje del negocio es saliente y uno del cliente es entrante, ambos marcados como importados', () => {
    const { messages } = parseCoexistence(
      hist([
        hilo([
          { from: '573000000000', id: 'wamid.h1', timestamp: '1760000000', type: 'text', text: { body: 'Buenas' }, history_context: { status: 'READ' } },
          { from: '573001234567', id: 'wamid.h2', timestamp: '1760000100', type: 'text', text: { body: 'Hola' }, history_context: { status: 'DELIVERED' } },
        ]),
      ]),
      resolver,
    );
    expect(messages.map((m) => [m.externalMessageId, m.direction, m.imported, m.status])).toEqual([
      ['wamid.h1', 'OUTBOUND', true, 'READ'],
      ['wamid.h2', 'INBOUND', true, undefined],
    ]);
    expect(messages[0]!.contact.identifiers).toEqual([
      { type: 'PHONE', value: '573001234567' },
      { type: 'BSUID', value: 'CO.123', scope: 'waba-1' },
    ]);
  });

  it('reconoce al cliente por BSUID cuando el mensaje no trae teléfono', () => {
    const { messages } = parseCoexistence(hist([hilo([{ from_user_id: 'CO.123', id: 'wamid.h3', timestamp: '1760000200', type: 'text', text: { body: 'x' } }], { user_id: 'CO.123' })]), resolver);
    expect(messages[0]!.direction).toBe('INBOUND');
  });

  it('un archivo viejo llega como marcador y se guarda como «no disponible», sin contenido', () => {
    const { messages } = parseCoexistence(hist([hilo([{ from: '573001234567', id: 'wamid.h4', timestamp: '1760000300', type: 'media_placeholder' }])]), resolver);
    expect(messages[0]).toMatchObject({ type: 'UNSUPPORTED', payload: { kind: 'unsupported', originalType: 'media_placeholder' }, imported: true });
    expect(messages[0]!.media).toBeUndefined();
  });

  it('el avance queda anotado por canal, aunque el lote no traiga mensajes', () => {
    expect(parseCoexistence(hist([], { phase: 0, chunk_order: 1, progress: 100 }), resolver).historia).toEqual([{ ...canal, tipo: 'avance', progreso: 100 }]);
  });

  it('si el negocio no comparte el historial (2593109) queda anotado, sin mensajes', () => {
    const rechazo = aviso('history', { history: [{ errors: [{ code: 2593109, title: 'History sync is turned off' }] }] });
    expect(parseCoexistence(rechazo, resolver)).toEqual({ messages: [], historia: [{ ...canal, tipo: 'no_compartido' }] });
  });

  it('un hilo sin forma de saber quién es el cliente se salta, sin tumbar el resto', () => {
    const { messages } = parseCoexistence(hist([{ context: {}, messages: [{ from: '573001234567', id: 'wamid.sin', timestamp: '1760000400', type: 'text', text: { body: 'x' } }] }, hilo([{ from: '573001234567', id: 'wamid.ok', timestamp: '1760000500', type: 'text', text: { body: 'y' } }])]), resolver);
    expect(messages.map((m) => m.externalMessageId)).toEqual(['wamid.ok']);
  });
});
