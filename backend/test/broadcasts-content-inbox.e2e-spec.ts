/**
 * Cierre de difusiones v2 (entrega 6): lo que las pruebas anteriores solo afirmaban con doble, contra la base y el Redis reales.
 *  - M7, M8, M9: el TEXTO que recibe Meta, destinatario por destinatario (nombre con reserva, columna del archivo con reserva y
 *    texto fijo), no solo el valor guardado en la fila.
 *  - M33: quien nunca escribió no aparece en ninguna vista de la bandeja ni suma no leídos tras recibir la difusión; al responder,
 *    el MISMO chat entra a la bandeja y el mensaje de la difusión va antes que la respuesta.
 * Solo Meta va fingido: el canal es simulado y se espía `ChannelsService.send` para ver lo que se le entrega. Crea cuentas propias
 * con sufijo único y al terminar borra SOLO esas cuentas (y sus usuarios) por id; la cola usa un nombre propio.
 */
import 'dotenv/config';

const queueName = vi.hoisted(() => {
  const name = `broadcasts-content-e2e-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  process.env.BROADCASTS_QUEUE_NAME = name;
  return name;
});

import { randomUUID } from 'node:crypto';
import { getQueueToken } from '@nestjs/bullmq';
import { Test } from '@nestjs/testing';
import type { Queue } from 'bullmq';
import { AppModule } from '../src/app.module.js';
import { TenantContext, type TenantScope } from '../src/common/context/tenant-context.js';
import { PrismaService } from '../src/infrastructure/prisma/prisma.service.js';
import { BroadcastLifecycleService } from '../src/modules/broadcasts/lifecycle.service.js';
import { ChannelsService } from '../src/modules/channels/channels.service.js';
import { InboxService } from '../src/modules/inbox/inbox.service.js';
import { INBOX_VIEWS } from '../src/modules/inbox/inbox.types.js';

interface Fx {
  accountId: string;
  userId: string;
  channelId: string;
  scope: TenantScope;
}

describe('Difusiones: lo que sale y lo que se ve en la bandeja (cierre, e2e)', () => {
  let app: { close(): Promise<void>; get<T>(token: unknown): T };
  let prisma: PrismaService;
  let lifecycle: BroadcastLifecycleService;
  let inbox: InboxService;
  let queue: Queue;
  const suffix = `${Date.now()}`;
  const accountIds: string[] = [];
  const userIds: string[] = [];
  let counter = 0;

  // Meta fingido: lo que recibe cada envío, por teléfono.
  const received = new Map<string, { components: unknown; body?: string }>();

  async function makeAccount(label: string, templates: { name: string; body: string }[]): Promise<Fx> {
    const agencyId = (await prisma.account.findFirstOrThrow({ select: { agencyId: true } })).agencyId;
    const template = await prisma.user.findUniqueOrThrow({ where: { email: 'daniel@redzilla.co' } });
    const account = await prisma.account.create({ data: { agencyId, name: `Cierre ${label}`, slug: `cierre-${label}-${suffix}` } });
    accountIds.push(account.id);
    const accountId = account.id;
    const user = await prisma.user.create({ data: { email: `cierre-${label}-${suffix}@redzilla.test`, name: `Usuario ${label}`, passwordHash: template.passwordHash } });
    userIds.push(user.id);
    await prisma.membership.create({ data: { accountId, userId: user.id, role: 'OWNER', canSendBroadcasts: true } });
    const channel = await prisma.channelConnection.create({ data: { accountId, type: 'WHATSAPP', name: 'uno', externalId: `cierre-${label}-${suffix}`, settings: { simulated: true } } });
    for (const t of templates) {
      await prisma.messageTemplate.create({ data: { accountId, name: t.name, language: 'es', body: t.body, components: [{ type: 'BODY', text: t.body }] } as never });
    }
    return { accountId, userId: user.id, channelId: channel.id, scope: { userId: user.id, accountId, role: 'OWNER', isPlatformAdmin: false } };
  }

  async function person(fx: Fx, name: string | null, tagId?: string) {
    const id = randomUUID();
    const phone = `57${suffix.slice(-6)}${String(++counter).padStart(8, '0')}`;
    await prisma.person.create({ data: { id, accountId: fx.accountId, name } });
    await prisma.personIdentifier.create({ data: { accountId: fx.accountId, personId: id, type: 'PHONE', value: phone } });
    if (tagId) await prisma.personTag.create({ data: { accountId: fx.accountId, personId: id, tagId } });
    return { id, phone };
  }

  async function waitFor<T>(fn: () => Promise<T | false | undefined>, ms = 60_000): Promise<T> {
    const end = Date.now() + ms;
    for (;;) {
      const v = await fn();
      if (v) return v;
      if (Date.now() > end) throw new Error('Se agotó la espera');
      await new Promise((r) => setTimeout(r, 100));
    }
  }

  const finished = (id: string) => waitFor(async () => (await prisma.broadcast.findUniqueOrThrow({ where: { id } })).status === 'FINISHED');

  /** Lo que recibió Meta para ese teléfono: los parámetros del cuerpo, en orden. */
  const bodyParams = (phone: string): string[] => {
    const got = received.get(phone);
    if (!got) throw new Error(`Meta no recibió nada para ${phone}`);
    const body = (got.components as { type: string; parameters?: { type: string; text: string }[] }[]).find((c) => c.type === 'body');
    return (body?.parameters ?? []).map((p) => p.text);
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    const nest = moduleRef.createNestApplication();
    await nest.init();
    app = nest as never;
    prisma = nest.get(PrismaService);
    lifecycle = nest.get(BroadcastLifecycleService);
    inbox = nest.get(InboxService);
    queue = nest.get<Queue>(getQueueToken(queueName));
    const channels = nest.get(ChannelsService);
    const realSend = channels.send.bind(channels);
    vi.spyOn(channels, 'send').mockImplementation(async (channel, target, message) => {
      received.set(target.recipient, { components: message.templateComponents, body: message.body });
      return realSend(channel, target, message);
    });
  }, 90_000);

  afterAll(async () => {
    await queue.resume().catch(() => undefined);
    await queue.obliterate({ force: true }).catch(() => undefined);
    await prisma.auditLog.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.account.deleteMany({ where: { id: { in: accountIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await app.close();
  }, 120_000);

  describe('M7, M8, M9: el texto que recibe Meta, persona por persona', () => {
    let ana: { id: string; phone: string };
    let sinNombre: { id: string; phone: string };
    let carla: { id: string; phone: string };
    let sinFila: { id: string; phone: string };
    let broadcastId = '';
    let fx: Fx;

    beforeAll(async () => {
      fx = await makeAccount('texto', [{ name: 'cobro', body: 'Hola {{1}}. {{2}} Tu saldo es {{3}}.' }]);
      const tag = (await prisma.tag.create({ data: { accountId: fx.accountId, name: `texto-${suffix}` } })).id;
      ana = await person(fx, 'Ana Pérez', tag);
      sinNombre = await person(fx, null, tag);
      carla = await person(fx, 'Carla Ruiz', tag);
      // Quien entra por filtro pero no figura en el archivo: sin fila, la columna usa su reserva (R26).
      sinFila = await person(fx, 'Dario Soto', tag);
      const imp = await prisma.contactImport.create({ data: { accountId: fx.accountId, fileName: 'cobros.csv', uploadedById: fx.userId, columns: ['telefono', 'saldo'], confirmedAt: new Date() } });
      await prisma.contactImportRow.createMany({
        data: [
          { accountId: fx.accountId, importId: imp.id, rowNumber: 1, personId: ana.id, data: [ana.phone, '100'] },
          { accountId: fx.accountId, importId: imp.id, rowNumber: 2, personId: sinNombre.id, data: [sinNombre.phone, ''] },
          { accountId: fx.accountId, importId: imp.id, rowNumber: 3, personId: carla.id, data: [carla.phone, '250'] },
        ],
      });
      broadcastId = await TenantContext.run(fx.scope, async () => {
        const res = await lifecycle.create({
          name: 'Cobro de texto',
          channelId: fx.channelId,
          template: { name: 'cobro', language: 'es' },
          variables: {
            'body.1': { kind: 'FIELD', field: 'firstName', fallback: 'cliente' },
            'body.2': { kind: 'TEXT', text: 'Pago antes del viernes.' },
            'body.3': { kind: 'COLUMN', column: 'saldo', fallback: 'tu saldo' },
          },
          audience: { filters: { tagIds: [tag] }, importId: imp.id },
          consent: true,
          requestKey: `cierre-texto-${suffix}`,
        });
        return res.id;
      });
      await finished(broadcastId);
    }, 120_000);

    it('M7: Ana recibe «Ana» y quien no tiene nombre recibe «cliente», en el texto que sale y en el mensaje guardado', async () => {
      expect(bodyParams(ana.phone)[0]).toBe('Ana');
      expect(bodyParams(sinNombre.phone)[0]).toBe('cliente');
      const guardados = await prisma.message.findMany({ where: { accountId: fx.accountId, clientId: { startsWith: 'bc:' }, conversation: { personId: { in: [ana.id, sinNombre.id] } } }, select: { body: true, conversation: { select: { personId: true } } } });
      const deAna = guardados.find((m) => m.conversation.personId === ana.id);
      const deSinNombre = guardados.find((m) => m.conversation.personId === sinNombre.id);
      expect(deAna?.body).toBe('Hola Ana. Pago antes del viernes. Tu saldo es 100.');
      expect(deSinNombre?.body).toBe('Hola cliente. Pago antes del viernes. Tu saldo es tu saldo.');
    });

    it('M8: cada destinatario recibe el valor de su fila; celda vacía o sin fila recibe el texto de reserva', async () => {
      expect(bodyParams(ana.phone)[2]).toBe('100');
      expect(bodyParams(carla.phone)[2]).toBe('250');
      expect(bodyParams(sinNombre.phone)[2]).toBe('tu saldo');
      expect(bodyParams(sinFila.phone)[2]).toBe('tu saldo');
    });

    it('M9: todos reciben el mismo texto fijo, también quien no tiene ningún dato', async () => {
      for (const p of [ana, sinNombre, carla, sinFila]) expect(bodyParams(p.phone)[1], p.phone).toBe('Pago antes del viernes.');
      // Y los tres parámetros salen completos y en orden para todos.
      expect(bodyParams(ana.phone)).toEqual(['Ana', 'Pago antes del viernes.', '100']);
      expect(bodyParams(carla.phone)).toEqual(['Carla', 'Pago antes del viernes.', '250']);
      expect(bodyParams(sinNombre.phone)).toEqual(['cliente', 'Pago antes del viernes.', 'tu saldo']);
      expect(bodyParams(sinFila.phone)).toEqual(['Dario', 'Pago antes del viernes.', 'tu saldo']);
      expect(received.size).toBeGreaterThanOrEqual(4);
    });
  });

  describe('M33: quien nunca escribió no aparece en la bandeja; al responder entra con la difusión arriba', () => {
    let fx: Fx;
    let destinataria: { id: string; phone: string };
    let chatId = '';
    let broadcastId = '';

    const listar = (view?: (typeof INBOX_VIEWS)[number], extra: Record<string, unknown> = {}) =>
      TenantContext.run(fx.scope, () => inbox.list({ ...(view ? { view } : {}), ...extra } as never));
    const idsEn = async (view?: (typeof INBOX_VIEWS)[number], extra: Record<string, unknown> = {}) => (await listar(view, extra)).items.map((i) => i.id);

    beforeAll(async () => {
      fx = await makeAccount('bandeja', [{ name: 'saludo', body: 'Hola {{1}}' }]);
      const tag = (await prisma.tag.create({ data: { accountId: fx.accountId, name: `bandeja-${suffix}` } })).id;
      destinataria = await person(fx, 'Lucía Gómez', tag);
      expect(await prisma.conversation.count({ where: { accountId: fx.accountId, personId: destinataria.id } })).toBe(0);
      broadcastId = await TenantContext.run(fx.scope, async () => {
        const res = await lifecycle.create({
          name: 'Aviso de bandeja',
          channelId: fx.channelId,
          template: { name: 'saludo', language: 'es' },
          variables: { 'body.1': { kind: 'FIELD', field: 'firstName', fallback: 'cliente' } },
          audience: { filters: { tagIds: [tag] } },
          consent: true,
          requestKey: `cierre-bandeja-${suffix}`,
        });
        return res.id;
      });
      await finished(broadcastId);
    }, 120_000);

    it('M33: tras recibir la difusión, el chat existe en la base pero no sale en NINGUNA vista de la bandeja ni suma no leídos', async () => {
      // Control: el chat y su mensaje de difusión sí existen; si no, que no salga no probaría nada.
      const chat = await prisma.conversation.findFirstOrThrow({ where: { accountId: fx.accountId, personId: destinataria.id } });
      chatId = chat.id;
      expect(chat).toMatchObject({ status: 'RESOLVED', unreadCount: 0, assigneeId: null });
      expect(await prisma.message.count({ where: { accountId: fx.accountId, conversationId: chatId, clientId: { startsWith: 'bc:' } } })).toBe(1);

      // La lista real, con la ruta real (servicio con el alcance de quien la mira), en cada vista y en cada filtro aparte.
      for (const view of INBOX_VIEWS) expect(await idsEn(view), `vista «${view}»`).not.toContain(chatId);
      expect(await idsEn(), 'lista sin vista').not.toContain(chatId);
      expect(await idsEn(undefined, { archived: true }), 'archivadas').not.toContain(chatId);
      expect(await idsEn(undefined, { blocked: true }), 'bloqueados').not.toContain(chatId);
      expect(await idsEn(undefined, { favorite: true }), 'favoritos').not.toContain(chatId);
      expect(await idsEn(undefined, { search: 'Lucía' }), 'búsqueda por nombre').not.toContain(chatId);
      expect((await listar('all')).items).toHaveLength(0);

      // Contadores reales de la bandeja: ninguna vista suma, y la persona no tiene chats sin leer.
      const cuentas = await TenantContext.run(fx.scope, () => inbox.counts());
      for (const view of INBOX_VIEWS) expect(cuentas[view], `contador «${view}»`).toBe(0);
      expect(await inbox.unreadConversationsFor(fx.accountId, fx.userId, 'OWNER')).toBe(0);
    });

    it('M33: al responder, su MISMO chat entra a la bandeja y al pedir sus mensajes el de la difusión va antes que la respuesta', async () => {
      const r = await inbox.ingestInbound(
        { accountId: fx.accountId, channelId: fx.channelId, externalMessageId: `wamid.cierre-in-${suffix}`, from: { identifiers: [{ type: 'PHONE', value: destinataria.phone }] }, type: 'TEXT', body: 'Me interesa', timestamp: new Date(Date.now() + 1_000).toISOString() },
        destinataria.id,
      );
      expect(r?.conversation.id).toBe(chatId);
      expect(await prisma.conversation.count({ where: { accountId: fx.accountId, personId: destinataria.id } })).toBe(1);

      // Ahora sí sale: en «todas», con el mismo id.
      expect(await idsEn('all')).toContain(chatId);
      const fila = (await listar('all')).items.find((i) => i.id === chatId);
      expect(fila?.person.name).toBe('Lucía Gómez');
      expect(fila?.status).not.toBe('RESOLVED');

      // Y los mensajes, del más antiguo al más reciente: primero la difusión, después la respuesta.
      const mensajes = await TenantContext.run(fx.scope, () => inbox.messages(chatId));
      const iDifusion = mensajes.findIndex((m) => m.clientId?.startsWith('bc:'));
      const iRespuesta = mensajes.findIndex((m) => m.direction === 'INBOUND' && m.body === 'Me interesa');
      expect(iDifusion).toBeGreaterThanOrEqual(0);
      expect(iRespuesta).toBeGreaterThanOrEqual(0);
      expect(iDifusion).toBeLessThan(iRespuesta);
      expect(mensajes[iDifusion]).toMatchObject({ direction: 'OUTBOUND', type: 'TEMPLATE', body: 'Hola Lucía' });
      expect((mensajes[iDifusion]!.payload as { broadcast?: { id?: string } } | null)?.broadcast?.id).toBe(broadcastId);
    });
  });
});
