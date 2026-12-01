import { WhatsAppCloudAdapter, type WhatsAppWebhook } from './whatsapp-cloud.adapter.js';

const channel = { accountId: 'acc1', channelId: 'ch1' };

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
