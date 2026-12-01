import { createHmac } from 'node:crypto';
import { Logger, UnauthorizedException } from '@nestjs/common';

const envState = vi.hoisted(() => ({
  values: {
    NODE_ENV: 'test',
    META_APP_SECRET: '',
    ALLOW_UNSIGNED_WEBHOOKS: false,
    WHATSAPP_VERIFY_TOKEN: 'verify',
  } as Record<string, string | boolean>,
}));
vi.mock('../../config/env.js', () => ({ env: () => envState.values }));

import { WebhooksController } from './webhooks.controller.js';

const secret = 'app-secret-de-prueba';
const hmac = (key: string, body: Buffer) =>
  `sha256=${createHmac('sha256', key).update(body).digest('hex')}`;

const body = {
  object: 'whatsapp_business_account',
  entry: [
    {
      id: 'waba1',
      changes: [
        {
          field: 'messages',
          value: {
            metadata: { phone_number_id: 'pn1' },
            contacts: [{ wa_id: '573001112233', profile: { name: 'Ana' } }],
            messages: [
              {
                id: 'wamid.1',
                from: '573001112233',
                timestamp: '1764600000',
                type: 'text',
                text: { body: 'hola secreto-del-cliente' },
              },
            ],
          },
        },
      ],
    },
  ],
};
// Meta firma los bytes exactos que envía, que no tienen por qué coincidir con JSON.stringify(body):
// aquí van con sangría, saltos de línea y una barra escapada, como los puede mandar un emisor real.
const rawBody = Buffer.from(JSON.stringify(body, null, 2).replace('hola secreto-del-cliente', 'hola secreto-del-cliente \\/ ok'));
const reserialized = Buffer.from(JSON.stringify(body));

function setup() {
  const addBulk = vi.fn().mockResolvedValue([]);
  const channels = {
    mapByExternalIds: vi
      .fn()
      .mockResolvedValue(
        new Map([['pn1', { accountId: 'acc1', channelId: 'ch1' }]]),
      ),
  };
  const controller = new WebhooksController(
    { addBulk } as never,
    channels as never,
    {} as never, // CryptoService: solo lo usa la verificación GET, que estas pruebas no ejercen
  );
  const call = (header?: string) =>
    controller.receive(
      {
        rawBody,
        headers: header === undefined ? {} : { 'x-hub-signature-256': header },
      } as never,
      body as never,
    );
  return { controller, addBulk, call };
}

describe('WebhooksController.receive: firma obligatoria (A1-A5, A30)', () => {
  let warn: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    envState.values = {
      NODE_ENV: 'test',
      META_APP_SECRET: '',
      ALLOW_UNSIGNED_WEBHOOKS: false,
      WHATSAPP_VERIFY_TOKEN: 'verify',
    };
    warn = vi
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
  });
  afterEach(() => vi.restoreAllMocks());

  it('A1: con firma válida encola el mensaje', async () => {
    envState.values.META_APP_SECRET = secret;
    const { call, addBulk } = setup();
    await expect(call(hmac(secret, rawBody))).resolves.toEqual({ received: 1 });
    expect(addBulk).toHaveBeenCalledTimes(1);
  });

  it('A2: con firma errónea responde no autorizado y no encola nada', async () => {
    envState.values.META_APP_SECRET = secret;
    const { call, addBulk } = setup();
    await expect(call(hmac('otro-secreto', rawBody))).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(addBulk).not.toHaveBeenCalled();
  });

  it('A3: sin cabecera y con secreto responde no autorizado y no encola nada', async () => {
    envState.values.META_APP_SECRET = secret;
    const { call, addBulk } = setup();
    await expect(call(undefined)).rejects.toBeInstanceOf(UnauthorizedException);
    expect(addBulk).not.toHaveBeenCalled();
  });

  it('A4: en producción sin secreto rechaza aunque el arranque se haya saltado la validación', async () => {
    envState.values.NODE_ENV = 'production';
    const { call, addBulk } = setup();
    await expect(call(undefined)).rejects.toBeInstanceOf(UnauthorizedException);
    expect(addBulk).not.toHaveBeenCalled();
  });

  it('A1: la firma se calcula sobre los bytes crudos, no sobre el cuerpo re-serializado', async () => {
    envState.values.META_APP_SECRET = secret;
    expect(reserialized.equals(rawBody)).toBe(false);
    const accepted = setup();
    await expect(accepted.call(hmac(secret, rawBody))).resolves.toEqual({ received: 1 });
    const rejected = setup();
    await expect(rejected.call(hmac(secret, reserialized))).rejects.toBeInstanceOf(UnauthorizedException);
    expect(rejected.addBulk).not.toHaveBeenCalled();
  });

  it('A4: sin NODE_ENV (vale development) y sin opt-in rechaza: no falla abierto', async () => {
    envState.values.NODE_ENV = 'development';
    const { call, addBulk } = setup();
    await expect(call(undefined)).rejects.toBeInstanceOf(UnauthorizedException);
    expect(addBulk).not.toHaveBeenCalled();
  });

  it('A4: en producción rechaza aunque el opt-in esté activo', async () => {
    envState.values.NODE_ENV = 'production';
    envState.values.ALLOW_UNSIGNED_WEBHOOKS = true;
    const { call, addBulk } = setup();
    await expect(call(undefined)).rejects.toBeInstanceOf(UnauthorizedException);
    expect(addBulk).not.toHaveBeenCalled();
  });

  it('A5: en desarrollo, con opt-in explícito y sin secreto, acepta y deja un aviso en el registro', async () => {
    envState.values.NODE_ENV = 'development';
    envState.values.ALLOW_UNSIGNED_WEBHOOKS = true;
    const { call, addBulk } = setup();
    await expect(call(undefined)).resolves.toEqual({ received: 1 });
    expect(addBulk).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith(
      expect.stringMatching(/sin verificar|sin firma/i),
    );
  });

  it('A30: al rechazar deja un registro de seguridad sin el contenido del mensaje', async () => {
    envState.values.META_APP_SECRET = secret;
    const { call, addBulk } = setup();
    await expect(call(hmac('otro-secreto', rawBody))).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(addBulk).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledTimes(1);
    const logged = String(warn.mock.calls[0]![0]);
    expect(logged).toMatch(/firma/i);
    expect(logged).not.toContain('secreto-del-cliente');
    expect(logged).not.toContain('573001112233');
  });
});
