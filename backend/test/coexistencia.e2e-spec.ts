/**
 * B2 · Coexistencia de punta a punta contra la base de pruebas: un aviso firmado de Meta con lo que la persona envió desde la app del
 * teléfono entra a la bandeja marcado «desde el teléfono», pausa la IA y apaga el reloj de atención, sin abrir la ventana de 24 h; el
 * historial entra en silencio; repetir el aviso no duplica; y otra cuenta no ve nada (regla 7).
 */
import { vi } from 'vitest';

vi.hoisted(() => {
  process.env.META_APP_SECRET = 'secreto-de-prueba-b2-0123456789';
});

import { createHmac } from 'node:crypto';
import { Test } from '@nestjs/testing';
import { StandardSchemaValidationPipe, type INestApplication } from '@nestjs/common';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/infrastructure/prisma/prisma.service.js';

interface Session { token: string; accountId: string }

const NUMERO_ID = '90000000021';
const CLIENTE = '573009990021';
const CLIENTE_HISTORIAL = '573009990022';
const CORRIDA = Date.now();
const SECRETO = 'secreto-de-prueba-b2-0123456789';

vi.setConfig({ testTimeout: 40_000 });

describe('Coexistencia (B2)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let owner: Session;
  let other: Session;
  let channelId: string;
  let entrenamientoOriginal: boolean | undefined;

  async function login(email: string): Promise<Session> {
    const res = await request(app.getHttpServer()).post('/api/auth/login').send({ email, password: 'Redzy2026!' }).expect(200);
    return { token: res.body.accessToken as string, accountId: res.body.user.accounts[0].id as string };
  }
  const as = (url: string, s: Session) => request(app.getHttpServer()).get(url).set('authorization', `Bearer ${s.token}`).set('x-account-id', s.accountId);
  const meta = (cuerpo: unknown, firma = true) => {
    const raw = JSON.stringify(cuerpo);
    const req = request(app.getHttpServer()).post('/api/webhooks/whatsapp').set('content-type', 'application/json');
    if (firma) req.set('x-hub-signature-256', `sha256=${createHmac('sha256', SECRETO).update(raw).digest('hex')}`);
    return req.send(raw);
  };
  const aviso = (field: string, value: Record<string, unknown>) => ({
    object: 'whatsapp_business_account',
    entry: [{ id: 'waba-b2', changes: [{ field, value: { messaging_product: 'whatsapp', metadata: { phone_number_id: NUMERO_ID, display_phone_number: '573000000021' }, ...value } }] }],
  });
  const esperar = async <T>(fn: () => Promise<T | null | undefined | false>, ms = 15_000): Promise<T> => {
    const fin = Date.now() + ms;
    for (;;) {
      const r = await fn();
      if (r) return r;
      if (Date.now() > fin) throw new Error('Se agotó la espera');
      await new Promise((ok) => setTimeout(ok, 150));
    }
  };
  const limpiar = async () => {
    const personas = await prisma.personIdentifier.findMany({ where: { value: { in: [CLIENTE, CLIENTE_HISTORIAL] } }, select: { personId: true } });
    const ids = personas.map((p) => p.personId);
    await prisma.conversation.deleteMany({ where: { OR: [{ personId: { in: ids } }, { channelId: channelId ?? 'x' }] } });
    await prisma.person.deleteMany({ where: { id: { in: ids } } });
    await prisma.channelConnection.deleteMany({ where: { externalId: NUMERO_ID } });
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication({ rawBody: true });
    app.setGlobalPrefix('api');
    app.use(cookieParser());
    app.useGlobalPipes(new StandardSchemaValidationPipe());
    await app.init();
    prisma = moduleRef.get(PrismaService);
    owner = await login('daniel@redzilla.co');
    other = await login('dueno@sonrisa.co');
    await limpiar();
    // La IA de la cuenta de demostración está en modo entrenamiento (solo propone, no se pausa): se apaga durante la prueba.
    const config = await prisma.aiAgentConfig.findUnique({ where: { accountId: owner.accountId }, select: { trainingMode: true } });
    entrenamientoOriginal = config?.trainingMode;
    if (config) await prisma.aiAgentConfig.update({ where: { accountId: owner.accountId }, data: { trainingMode: false } });
    const canal = await prisma.channelConnection.create({
      data: { accountId: owner.accountId, type: 'WHATSAPP', name: 'Línea B2', externalId: NUMERO_ID, status: 'CONNECTED', settings: { simulated: false, mode: 'COEXISTENCE' } },
    });
    channelId = canal.id;
  });

  afterAll(async () => {
    if (entrenamientoOriginal !== undefined) await prisma.aiAgentConfig.update({ where: { accountId: owner.accountId }, data: { trainingMode: entrenamientoOriginal } });
    await limpiar();
    await app.close();
  });

  it('un aviso sin firma o con firma mala se rechaza y no guarda nada', async () => {
    const eco = aviso('smb_message_echoes', { message_echoes: [{ to: CLIENTE, id: `wamid.b2.sinfirma.${CORRIDA}`, timestamp: '1764600000', type: 'text', text: { body: 'x' } }] });
    await meta(eco, false).expect(401);
    await request(app.getHttpServer()).post('/api/webhooks/whatsapp').set('content-type', 'application/json').set('x-hub-signature-256', 'sha256=00').send(JSON.stringify(eco)).expect(401);
    expect(await prisma.message.count({ where: { externalId: `wamid.b2.sinfirma.${CORRIDA}` } })).toBe(0);
  });

  describe('lo que se envía desde el teléfono', () => {
    let conversationId: string;
    let ultimaEntrada: Date;

    it('el cliente ya escribió: la IA atiende y el chat espera respuesta', async () => {
      // Se prepara directo en la base (no por el webhook) para que la IA de demostración no reaccione y mueva el chat por su cuenta.
      const ultima = new Date(Date.now() - 600_000);
      const persona = await prisma.person.create({
        data: { accountId: owner.accountId, name: 'Cliente B2', identifiers: { create: [{ accountId: owner.accountId, type: 'PHONE', value: CLIENTE, scope: '', method: 'EXACT' }] } },
      });
      const c = await prisma.conversation.create({
        data: { accountId: owner.accountId, personId: persona.id, channelId, awaitingSince: new Date(), slaDueAt: new Date(Date.now() + 600_000), unreadCount: 2, lastInboundAt: ultima, aiState: 'ATTENDING' },
      });
      await prisma.message.create({ data: { accountId: owner.accountId, conversationId: c.id, direction: 'INBOUND', senderType: 'CONTACT', body: 'Hola, ¿precio?', externalId: `wamid.b2.in1.${CORRIDA}`, status: 'RECEIVED', createdAt: ultima } });
      conversationId = c.id;
      ultimaEntrada = (await prisma.conversation.findUniqueOrThrow({ where: { id: c.id } })).lastInboundAt!;
      expect(c.aiState).toBe('ATTENDING');
    });

    it('el eco aparece en la bandeja como saliente «desde el teléfono», pausa la IA y apaga el reloj y los sin leer', async () => {
      await meta(
        aviso('smb_message_echoes', { contacts: [{ wa_id: CLIENTE, user_id: 'CO.B2.1' }], message_echoes: [{ from: '573000000021', to: CLIENTE, to_user_id: 'CO.B2.1', id: `wamid.b2.eco1.${CORRIDA}`, timestamp: String(Math.floor(Date.now() / 1000)), type: 'text', text: { body: 'Cuesta 50.000, ¿te lo separo?' } }] }),
      ).expect(200);
      const m = await esperar(() => prisma.message.findFirst({ where: { accountId: owner.accountId, externalId: `wamid.b2.eco1.${CORRIDA}` } }));
      expect(m).toMatchObject({ conversationId, direction: 'OUTBOUND', senderType: 'USER', senderUserId: null, fromPhone: true, imported: false, body: 'Cuesta 50.000, ¿te lo separo?' });
      // El mensaje y el cambio del chat se guardan juntos; la nota de pausa llega un instante después.
      const c = await esperar(async () => {
        const x = await prisma.conversation.findUniqueOrThrow({ where: { id: conversationId } });
        return x.aiState === 'PAUSED' ? x : null;
      });
      expect(c).toMatchObject({ aiState: 'PAUSED', awaitingSince: null, slaDueAt: null, unreadCount: 0, status: 'OPEN' });
      expect(c.firstResponseAt).not.toBeNull();
      // Saliente: no abre la ventana de 24 h.
      expect(c.lastInboundAt).toEqual(ultimaEntrada);
      // Y no se confunde con el mensaje que llegó (un solo mensaje entrante).
      expect(await prisma.message.count({ where: { conversationId, direction: 'INBOUND' } })).toBe(1);
      await esperar(async () => (await prisma.message.count({ where: { conversationId, senderType: 'SYSTEM', body: { contains: 'desde el teléfono' } } })) === 1);
    });

    it('la bandeja entrega la marca «desde el teléfono» a quien la abre', async () => {
      const res = await as(`/api/conversations/${conversationId}/messages`, owner).expect(200);
      const lista = (Array.isArray(res.body) ? res.body : res.body.items) as { externalId: string; fromPhone: boolean }[];
      expect(lista.find((m) => m.externalId === `wamid.b2.eco1.${CORRIDA}`)).toMatchObject({ fromPhone: true });
    });

    it('si Meta reenvía el mismo aviso no se duplica nada', async () => {
      const eco = aviso('smb_message_echoes', { message_echoes: [{ to: CLIENTE, id: `wamid.b2.eco1.${CORRIDA}`, timestamp: '1764600000', type: 'text', text: { body: 'otra vez' } }] });
      await meta(eco).expect(200);
      await new Promise((ok) => setTimeout(ok, 1500));
      expect(await prisma.message.count({ where: { accountId: owner.accountId, externalId: `wamid.b2.eco1.${CORRIDA}` } })).toBe(1);
    });

    it('lo que Redzy ya envió y ya guardó con su identificador no se repite si llega su eco', async () => {
      await prisma.message.create({ data: { accountId: owner.accountId, conversationId, direction: 'OUTBOUND', senderType: 'USER', body: 'enviado desde Redzy', externalId: `wamid.b2.redzy.${CORRIDA}`, status: 'SENT' } });
      await meta(aviso('smb_message_echoes', { message_echoes: [{ to: CLIENTE, id: `wamid.b2.redzy.${CORRIDA}`, timestamp: '1764600100', type: 'text', text: { body: 'enviado desde Redzy' } }] })).expect(200);
      await new Promise((ok) => setTimeout(ok, 1500));
      expect(await prisma.message.count({ where: { accountId: owner.accountId, externalId: `wamid.b2.redzy.${CORRIDA}` } })).toBe(1);
    });

    it('otra cuenta no ve el chat ni sus mensajes (regla 7)', async () => {
      await as(`/api/conversations/${conversationId}`, other).expect(404);
      await as(`/api/conversations/${conversationId}/messages`, other).expect(404);
      const lista = await as('/api/conversations', other).expect(200);
      expect(JSON.stringify(lista.body)).not.toContain(conversationId);
    });
  });

  describe('el historial', () => {
    it('entra con su fecha original, sin avisos, sin sin leer y sin tocar la IA; el avance queda en el canal', async () => {
      const vieja = 1_760_000_000;
      await meta(
        aviso('history', {
          history: [
            {
              metadata: { phase: 1, chunk_order: 1, progress: 100 },
              threads: [
                {
                  id: CLIENTE_HISTORIAL,
                  context: { wa_id: CLIENTE_HISTORIAL },
                  messages: [
                    { from: CLIENTE_HISTORIAL, id: `wamid.b2.h1.${CORRIDA}`, timestamp: String(vieja), type: 'text', text: { body: 'hola, ¿tienen disponibilidad?' }, history_context: { status: 'READ' } },
                    { from: '573000000021', id: `wamid.b2.h2.${CORRIDA}`, timestamp: String(vieja + 60), type: 'text', text: { body: 'sí, claro' }, history_context: { status: 'READ' } },
                  ],
                },
              ],
            },
          ],
        }),
      ).expect(200);
      const h2 = await esperar(() => prisma.message.findFirst({ where: { accountId: owner.accountId, externalId: `wamid.b2.h2.${CORRIDA}` } }));
      const h1 = await prisma.message.findFirstOrThrow({ where: { accountId: owner.accountId, externalId: `wamid.b2.h1.${CORRIDA}` } });
      expect(h1).toMatchObject({ direction: 'INBOUND', senderType: 'CONTACT', imported: true, fromPhone: false });
      expect(h2).toMatchObject({ direction: 'OUTBOUND', senderType: 'USER', imported: true, fromPhone: true, status: 'READ' });
      expect(h2.createdAt).toEqual(new Date((vieja + 60) * 1000));
      // Los mensajes del historial se guardan en paralelo: se espera a que el chat termine de quedar con el más nuevo como último.
      const c = await esperar(async () => {
        const x = await prisma.conversation.findUniqueOrThrow({ where: { id: h2.conversationId } });
        return x.lastMessageAt?.getTime() === (vieja + 60) * 1000 ? x : null;
      });
      expect(c).toMatchObject({ unreadCount: 0, awaitingSince: null, slaDueAt: null, aiState: 'ATTENDING' });
      const canal = await esperar(async () => {
        const x = await prisma.channelConnection.findUniqueOrThrow({ where: { id: channelId } });
        return (x.settings as { history?: { estado?: string } } | null)?.history?.estado === 'LISTO' ? x : null;
      });
      expect((canal.settings as { history: { progreso: number } }).history.progreso).toBe(100);
    });
  });
});
