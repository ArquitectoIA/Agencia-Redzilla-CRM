import { WhatsAppCloudAdapter, type WhatsAppWebhook } from './whatsapp-cloud.adapter.js';

const channel = { accountId: 'acc1', channelId: 'ch1' };

describe('WhatsAppCloudAdapter.parseWebhook: usuario de WhatsApp', () => {
  const cuerpo = (perfil: Record<string, unknown>, from: string | null = '573001234567'): WhatsAppWebhook => ({
    object: 'whatsapp_business_account',
    entry: [
      {
        id: 'waba-1',
        changes: [
          {
            field: 'messages',
            value: {
              metadata: { phone_number_id: 'PN1' },
              contacts: [{ user_id: 'CO.123', profile: { name: 'Ana', ...perfil } }],
              messages: [{ id: 'wamid.u', ...(from ? { from } : {}), from_user_id: 'CO.123', timestamp: '1764600000', type: 'text', text: { body: 'Hola' } }],
            },
          },
        ],
      },
    ],
  });
  const leer = (b: WhatsAppWebhook) => WhatsAppCloudAdapter.parseWebhook(b, (id) => (id === 'PN1' ? channel : undefined)).messages[0]!;

  it('lee contacts[].profile.username y NO lo mete entre los identificadores que reconocen a la persona', () => {
    const m = leer(cuerpo({ username: 'ana.gomez' }));
    expect(m.from.username).toBe('ana.gomez');
    expect(m.from.identifiers.map((i) => i.type)).toEqual(['PHONE', 'BSUID']);
  });

  it('con dos clientes que solo usan @usuario en el mismo envío, cada mensaje se queda con SU usuario (no el del primero)', () => {
    const dos: WhatsAppWebhook = {
      object: 'whatsapp_business_account',
      entry: [
        {
          id: 'waba-1',
          changes: [
            {
              field: 'messages',
              value: {
                metadata: { phone_number_id: 'PN1' },
                contacts: [
                  { user_id: 'CO.AAA', profile: { name: 'Ana', username: 'ana.a' } },
                  { user_id: 'CO.BBB', profile: { name: 'Beto', username: 'beto.b' } },
                ],
                messages: [
                  { id: 'wamid.a', from_user_id: 'CO.AAA', timestamp: '1', type: 'text', text: { body: 'a' } },
                  { id: 'wamid.b', from_user_id: 'CO.BBB', timestamp: '1', type: 'text', text: { body: 'b' } },
                ],
              },
            },
          ],
        },
      ],
    };
    const { messages } = WhatsAppCloudAdapter.parseWebhook(dos, (id) => (id === 'PN1' ? channel : undefined));
    expect(messages.map((m) => [m.from.name, m.from.username])).toEqual([['Ana', 'ana.a'], ['Beto', 'beto.b']]);
  });

  it('si ningún contacto coincide con el mensaje, no se le pega el usuario de otro', () => {
    const b = cuerpo({ username: 'ajeno.x' });
    b.entry![0]!.changes![0]!.value!.messages![0]!.from_user_id = 'CO.OTRO';
    expect('username' in leer(b).from).toBe(false);
  });

  it('sin usuario no trae el campo', () => {
    expect('username' in leer(cuerpo({})).from).toBe(false);
  });

  it('con usuario y sin teléfono (Meta lo omite) el mensaje sigue entrando por el BSUID', () => {
    const m = leer(cuerpo({ username: 'ana.gomez' }, null));
    expect(m.from.identifiers).toEqual([{ type: 'BSUID', value: 'CO.123', scope: 'waba-1' }]);
    expect(m.from.username).toBe('ana.gomez');
  });
});

describe('WhatsAppCloudAdapter.parseWebhook', () => {
  it('normaliza mensaje con teléfono, BSUID y referral del anuncio', () => {
    const body: WhatsAppWebhook = {
      object: 'whatsapp_business_account',
      entry: [
        {
          id: 'waba-1',
          changes: [
            {
              field: 'messages',
              value: {
                metadata: { phone_number_id: 'PN1' },
                contacts: [{ wa_id: '573001234567', user_id: 'BSUID-9', profile: { name: 'Ana' } }],
                messages: [
                  {
                    id: 'wamid.1',
                    from: '573001234567',
                    from_user_id: 'BSUID-9',
                    timestamp: '1764600000',
                    type: 'text',
                    text: { body: 'Hola' },
                    referral: { source_type: 'ad', source_id: '123', ctwa_clid: 'clid-1' },
                  },
                ],
              },
            },
          ],
        },
      ],
    };
    const { messages, statuses } = WhatsAppCloudAdapter.parseWebhook(body, (id) => (id === 'PN1' ? channel : undefined));
    expect(statuses).toHaveLength(0);
    expect(messages).toHaveLength(1);
    expect(messages[0]).toMatchObject({
      accountId: 'acc1',
      channelId: 'ch1',
      externalMessageId: 'wamid.1',
      body: 'Hola',
      from: { name: 'Ana' },
      referral: { ctwa_clid: 'clid-1' },
    });
    expect(messages[0].from.identifiers).toEqual([
      { type: 'PHONE', value: '573001234567' },
      { type: 'BSUID', value: 'BSUID-9', scope: 'waba-1' },
    ]);
  });

  it('acepta mensajes sin teléfono (nombre de usuario de WhatsApp): solo BSUID', () => {
    const body: WhatsAppWebhook = {
      entry: [{ id: 'waba-1', changes: [{ field: 'messages', value: { metadata: { phone_number_id: 'PN1' }, messages: [{ id: 'w2', from_user_id: 'BSUID-1', timestamp: '1', type: 'text', text: { body: 'hi' } }] } }] }],
    };
    const { messages } = WhatsAppCloudAdapter.parseWebhook(body, () => channel);
    expect(messages[0].from.identifiers).toEqual([{ type: 'BSUID', value: 'BSUID-1', scope: 'waba-1' }]);
  });

  it('traduce estados e ignora números que no son de la plataforma', () => {
    const body: WhatsAppWebhook = {
      entry: [
        { id: 'w', changes: [{ field: 'messages', value: { metadata: { phone_number_id: 'PN1' }, statuses: [{ id: 'wamid.1', status: 'read' }] } }] },
        { id: 'w', changes: [{ field: 'messages', value: { metadata: { phone_number_id: 'OTRO' }, statuses: [{ id: 'x', status: 'read' }] } }] },
      ],
    };
    const { statuses } = WhatsAppCloudAdapter.parseWebhook(body, (id) => (id === 'PN1' ? channel : undefined));
    expect(statuses).toEqual([{ accountId: 'acc1', externalMessageId: 'wamid.1', status: 'READ', error: undefined }]);
  });
});
