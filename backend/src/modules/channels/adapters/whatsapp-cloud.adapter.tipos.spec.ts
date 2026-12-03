import { WhatsAppCloudAdapter, type WhatsAppWebhook } from './whatsapp-cloud.adapter.js';

const channel = { accountId: 'acc1', channelId: 'ch1' };

/** Un webhook con un solo mensaje, del tipo que se quiera probar. */
function conUnMensaje(msg: Record<string, unknown>): WhatsAppWebhook {
  return {
    object: 'whatsapp_business_account',
    entry: [
      {
        id: 'waba-1',
        changes: [
          {
            field: 'messages',
            value: {
              metadata: { phone_number_id: 'PN1' },
              contacts: [{ wa_id: '573001234567', profile: { name: 'Ana' } }],
              messages: [{ id: 'wamid.X', from: '573001234567', timestamp: '1764600000', ...msg } as never],
            },
          },
        ],
      },
    ],
  };
}
const traducir = (msg: Record<string, unknown>) => WhatsAppCloudAdapter.parseWebhook(conUnMensaje(msg), (id) => (id === 'PN1' ? channel : undefined)).messages;

describe('WhatsAppCloudAdapter.parseWebhook: mensajes que no son texto', () => {
  it('una reacción no es un mensaje nuevo: apunta al mensaje reaccionado', () => {
    const [m] = traducir({ type: 'reaction', reaction: { message_id: 'wamid.OBJ', emoji: '👍' } });
    expect(m?.reaction).toEqual({ targetExternalId: 'wamid.OBJ', emoji: '👍' });
  });

  it('quitar la reacción llega sin emoji', () => {
    const [m] = traducir({ type: 'reaction', reaction: { message_id: 'wamid.OBJ' } });
    expect(m?.reaction).toEqual({ targetExternalId: 'wamid.OBJ', emoji: null });
  });

  it('un sticker es una imagen marcada como sticker, solo para ver', () => {
    const [m] = traducir({ type: 'sticker', sticker: { id: 'media-1', mime_type: 'image/webp' } });
    expect(m).toMatchObject({ type: 'IMAGE', payload: { kind: 'sticker' } });
    expect(m?.reaction).toBeUndefined();
  });

  it('una ubicación guarda coordenadas, nombre y dirección', () => {
    const [m] = traducir({ type: 'location', location: { latitude: 6.2442, longitude: -75.5812, name: 'Oficina', address: 'Cra 43 #10' } });
    expect(m).toMatchObject({ type: 'LOCATION', body: 'Oficina · Cra 43 #10', payload: { lat: 6.2442, lng: -75.5812, name: 'Oficina', address: 'Cra 43 #10' } });
  });

  it('la respuesta a un botón o a una lista es un mensaje interactivo con lo que eligió', () => {
    const [boton] = traducir({ type: 'interactive', interactive: { type: 'button_reply', button_reply: { id: 'b1', title: 'Sí, quiero' } } });
    expect(boton).toMatchObject({ type: 'INTERACTIVE', body: 'Sí, quiero', payload: { kind: 'reply', chosenId: 'b1' } });
    const [lista] = traducir({ type: 'interactive', interactive: { type: 'list_reply', list_reply: { id: 'l2', title: 'Plan Pro' } } });
    expect(lista).toMatchObject({ type: 'INTERACTIVE', body: 'Plan Pro', payload: { kind: 'reply', chosenId: 'l2' } });
  });

  it('lo que no se entiende (contactos, pedidos…) queda como no compatible, sin perder el mensaje', () => {
    const [m] = traducir({ type: 'contacts', contacts: [{ name: { formatted_name: 'X' } }] });
    expect(m).toMatchObject({ type: 'UNSUPPORTED', payload: { kind: 'unsupported', originalType: 'contacts' } });
  });

  it('un mensaje que Meta no entrega guarda su tipo y el aviso de Meta, para saber qué fue', () => {
    const [m] = traducir({ type: 'unsupported', errors: [{ code: 131051, title: 'Message type is not currently supported' }] });
    expect(m).toMatchObject({ type: 'UNSUPPORTED', payload: { kind: 'unsupported', originalType: 'unsupported', errorCode: 131051, errorTitle: 'Message type is not currently supported' } });
  });

  it('el texto y las imágenes siguen igual', () => {
    expect(traducir({ type: 'text', text: { body: 'Hola' } })[0]).toMatchObject({ type: 'TEXT', body: 'Hola' });
    expect(traducir({ type: 'image', image: { caption: 'Foto', id: 'm' } })[0]).toMatchObject({ type: 'IMAGE', body: 'Foto' });
  });
});
