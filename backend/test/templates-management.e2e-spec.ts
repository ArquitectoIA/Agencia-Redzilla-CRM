/**
 * Gestión de plantillas contra la base de demo (pnpm db:seed) y un Meta fingido: permiso por persona, aislamiento entre
 * empresas en cada ruta nueva (constitución 7) y el recorrido crear → aprobar → enviar con imagen → editar → borrar
 * (spec plantillas-gestion: B1–B5, B8–B11, B13–B17, B19, B21, B23, B25, B27–B31).
 */
import { Test } from '@nestjs/testing';
import { StandardSchemaValidationPipe, type INestApplication } from '@nestjs/common';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { InboxService } from '../src/modules/inbox/inbox.service.js';
import { PrismaService } from '../src/infrastructure/prisma/prisma.service.js';

const PASSWORD = 'Redzy2026!';
const TOKEN = 'TOKEN-E2E-SECRETO';
type User = { token: string; accountId: string; userId: string };

const stamp = Date.now();
const WABA = `7770${stamp}`.slice(0, 16);
const OTHER_WABA = `8880${stamp}`.slice(0, 16);
const SECOND_WABA = `9990${stamp}`.slice(0, 16);
const PHONE_ID = `PN${stamp}`;
const JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);
const PDF = Buffer.from('%PDF-1.7 e2e');

/** Meta fingido: recuerda las plantillas creadas y cada llamada recibida. */
function fakeMeta() {
  const calls: { method: string; path: string; search: URLSearchParams; headers: Record<string, string>; body: unknown }[] = [];
  const remote = new Map<string, { id: string; name: string; language: string; status: string; category: string; components: unknown[] }>();
  let next = 5000;
  let failNext: object | undefined;
  const reply = (status: number, data: unknown) => new Response(JSON.stringify(data), { status });
  const handler = (input: string | URL | Request, init: RequestInit = {}) => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url);
    if (url.host !== 'graph.facebook.com') return Promise.reject(new Error(`llamada inesperada a ${url.host}`));
    const method = init.method ?? 'GET';
    const path = url.pathname.replace(/^\/v[\d.]+\//, '');
    const body = typeof init.body === 'string' ? JSON.parse(init.body) : init.body;
    calls.push({ method, path, search: url.searchParams, headers: (init.headers ?? {}) as Record<string, string>, body });
    if (failNext) {
      const error = failNext;
      failNext = undefined;
      return Promise.resolve(reply(400, { error }));
    }
    if (path === 'app') return Promise.resolve(reply(200, { id: '115700' }));
    if (path === '115700/uploads') return Promise.resolve(reply(200, { id: 'upload:SESION1?sig=abc' }));
    if (path.startsWith('upload:')) return Promise.resolve(reply(200, { h: 'HANDLE-E2E' }));
    if (path === `${PHONE_ID}/media`) return Promise.resolve(reply(200, { id: `MEDIA-${++next}` }));
    if (path === `${PHONE_ID}/messages`) return Promise.resolve(reply(200, { messages: [{ id: `wamid.${++next}` }] }));
    if (path === `${WABA}/message_templates` && method === 'POST') {
      const id = String(++next);
      const t = body as { name: string; language: string; category: string; components: unknown[] };
      remote.set(id, { id, name: t.name, language: t.language, status: 'PENDING', category: t.category, components: t.components });
      return Promise.resolve(reply(200, { id, status: 'PENDING', category: t.category }));
    }
    // La segunda cuenta de la misma empresa: acepta la creación y no se mezcla con la lista de la primera.
    if (path === `${SECOND_WABA}/message_templates` && method === 'POST') return Promise.resolve(reply(200, { id: String(++next), status: 'PENDING', category: (body as { category: string }).category }));
    if (path === `${WABA}/message_templates` && method === 'GET') return Promise.resolve(reply(200, { data: [...remote.values()] }));
    if (path === `${WABA}/message_templates` && method === 'DELETE') {
      remote.delete(url.searchParams.get('hsm_id') ?? '');
      return Promise.resolve(reply(200, { success: true }));
    }
    if (remote.has(path) && method === 'POST') {
      remote.get(path)!.components = (body as { components: unknown[] }).components;
      return Promise.resolve(reply(200, { success: true }));
    }
    if (remote.has(path) && method === 'GET') return Promise.resolve(reply(200, { rejected_reason: 'INVALID_FORMAT' }));
    return Promise.resolve(reply(404, { error: { code: 100, message: `no fingido: ${method} ${path}` } }));
  };
  return { handler, calls, remote, failWith: (error: object) => (failNext = error) };
}

describe('Gestión de plantillas: permiso, aislamiento y recorrido (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let owner: User;
  let advisor: User;
  let observer: User;
  let other: User;
  let advisorMemberId: string;
  let observerMemberId: string;
  let channelId: string;
  let otherChannelId: string;
  let conversationId: string;
  let personId: string;
  let textId: string;
  let imageId: string;
  const meta = fakeMeta();

  const as = (u: User) => ({ authorization: `Bearer ${u.token}`, 'x-account-id': u.accountId });
  const server = () => app.getHttpServer();
  async function login(email: string): Promise<User> {
    const res = await request(server()).post('/api/auth/login').send({ email, password: PASSWORD }).expect(200);
    return { token: res.body.accessToken, accountId: res.body.user.accounts[0].id, userId: res.body.user.id };
  }
  const draft = (over: object = {}) => ({ category: 'MARKETING', body: 'Hola {{1}}, mira esto.', examples: ['Ana'], buttons: [{ type: 'QUICK_REPLY', text: 'Recibido' }], ...over });
  const createData = (name: string, over: object = {}) => JSON.stringify({ wabaId: WABA, name, language: 'es', ...draft(over) });
  const create = (u: User, name: string, over: object = {}, file?: { buffer: Buffer; name: string }) => {
    const req = request(server()).post('/api/templates').set(as(u)).field('data', createData(name, over));
    return file ? req.attach('file', file.buffer, file.name) : req;
  };
  const grant = (u: User, memberId: string, canManageTemplates: boolean) => request(server()).patch(`/api/members/${memberId}`).set(as(u)).send({ canManageTemplates });

  beforeAll(async () => {
    vi.stubGlobal('fetch', vi.fn(meta.handler));
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api');
    app.use(cookieParser());
    app.useGlobalPipes(new StandardSchemaValidationPipe());
    await app.init();
    prisma = app.get(PrismaService);
    owner = await login('daniel@redzilla.co');
    advisor = await login('asesor1@redzilla.co');
    observer = await login('observador@redzilla.co');
    other = await login('dueno@sonrisa.co');

    const members = (await request(server()).get('/api/members').set(as(owner)).expect(200)).body.members as { id: string; userId: string }[];
    advisorMemberId = members.find((m) => m.userId === advisor.userId)!.id;
    observerMemberId = members.find((m) => m.userId === observer.userId)!.id;

    const real = (u: User, wabaId: string, externalId: string) =>
      request(server()).post('/api/channels').set(as(u)).send({ type: 'WHATSAPP', name: `Real e2e ${stamp}`, externalId, accessToken: TOKEN, wabaId }).expect(201);
    channelId = (await real(owner, WABA, PHONE_ID)).body.id;
    otherChannelId = (await real(other, OTHER_WABA, `PX${stamp}`)).body.id;

    const person = await prisma.person.create({
      data: { accountId: owner.accountId, name: 'Ana Gestión', identifiers: { create: { accountId: owner.accountId, type: 'PHONE', value: `5731${stamp}` } } },
    });
    personId = person.id;
    conversationId = (await prisma.conversation.create({ data: { accountId: owner.accountId, personId, channelId, assigneeId: advisor.userId, status: 'OPEN' } })).id;
  });

  afterAll(async () => {
    await prisma.membership.updateMany({ where: { id: { in: [advisorMemberId, observerMemberId] } }, data: { canManageTemplates: false } });
    await prisma.message.deleteMany({ where: { conversationId } });
    await prisma.conversation.deleteMany({ where: { id: conversationId } });
    await prisma.person.deleteMany({ where: { id: personId } });
    await prisma.messageTemplate.deleteMany({ where: { wabaId: { in: [WABA, OTHER_WABA] } } });
    await prisma.channelConnection.deleteMany({ where: { id: { in: [channelId, otherChannelId] } } });
    vi.unstubAllGlobals();
    await app.close();
  });

  it('B1: sin permiso, un asesor no gestiona y Meta no recibe nada; el observador tampoco', async () => {
    const before = meta.calls.length;
    for (const u of [advisor, observer]) {
      await create(u, `sin_permiso_${stamp}`).expect(403);
      await request(server()).post('/api/templates/sync').set(as(u)).expect(403);
      await request(server()).patch('/api/templates/x').set(as(u)).field('data', JSON.stringify(draft())).expect(403);
      await request(server()).delete('/api/templates/x').set(as(u)).expect(403);
      await request(server()).get('/api/templates/x/usage').set(as(u)).expect(403);
      await request(server()).put('/api/templates/x/media').set(as(u)).attach('file', JPG, 'a.jpg').expect(403);
    }
    expect(meta.calls.length).toBe(before);
    const management = await request(server()).get('/api/templates/management').set(as(advisor)).expect(200);
    expect(management.body).toEqual({ canManage: false, accounts: [{ wabaId: WABA, channels: [`Real e2e ${stamp}`] }] });
  });

  it('B2 y B3: solo propietario o administrador dan el permiso; al observador no se le puede dar', async () => {
    await grant(advisor, advisorMemberId, true).expect(403);
    await grant(observer, advisorMemberId, true).expect(403);
    await grant(other, advisorMemberId, true).expect(404);
    await grant(owner, observerMemberId, true).expect(400);
    await grant(owner, advisorMemberId, true).expect(200);
    const management = await request(server()).get('/api/templates/management').set(as(advisor)).expect(200);
    expect(management.body.canManage).toBe(true);
    const members = (await request(server()).get('/api/members').set(as(owner)).expect(200)).body.members as { id: string; canManageTemplates: boolean }[];
    expect(members.find((m) => m.id === advisorMemberId)!.canManageTemplates).toBe(true);
  });

  it('B5: con permiso, el asesor crea una plantilla de texto y queda en revisión', async () => {
    const res = await create(advisor, `texto_${stamp}`).expect(201);
    textId = res.body.id;
    expect(res.body).toMatchObject({ name: `texto_${stamp}`, language: 'es', status: 'PENDING', category: 'MARKETING', wabaId: WABA, structure: { body: 'Hola {{1}}, mira esto.', buttons: ['Recibido'] } });
    const call = meta.calls.findLast((c) => c.path === `${WABA}/message_templates` && c.method === 'POST')!;
    expect(call.headers.authorization).toBe(`Bearer ${TOKEN}`);
    expect(call.body).toMatchObject({ name: `texto_${stamp}`, language: 'es', category: 'MARKETING', components: [{ type: 'BODY', example: { body_text: [['Ana']] } }, { type: 'BUTTONS' }] });
    expect(JSON.stringify(res.body)).not.toContain(TOKEN);
  });

  it('B7 y B10: una regla rota no llega a Meta; un rechazo de Meta no deja nada guardado ni muestra el token', async () => {
    const before = meta.calls.length;
    const invalid = await create(advisor, `rota_${stamp}`, { body: 'Hola {{2}} fin', examples: ['a', 'b'] }).expect(400);
    expect(invalid.body.message).toMatch(/en orden/);
    await create(advisor, 'Nombre Inválido').expect(400);
    await create(advisor, `texto_${stamp}`).expect(409);
    expect(meta.calls.length).toBe(before);

    meta.failWith({ code: 100, error_subcode: 2388024, message: 'Invalid parameter', error_user_msg: `Ya existe ${TOKEN}` });
    const rejected = await create(advisor, `rechazada_${stamp}`).expect(422);
    expect(rejected.body.message).toBe('Meta no creó la plantilla: Invalid parameter · Ya existe *** (código 100/2388024)');
    expect(await prisma.messageTemplate.count({ where: { name: `rechazada_${stamp}` } })).toBe(0);
  });

  it('B8 y B9: con imagen, Meta recibe la muestra y Redzy guarda la copia; un archivo que no es imagen se rechaza', async () => {
    const before = meta.calls.length;
    const bad = await create(advisor, `imagen_${stamp}`, { header: { type: 'IMAGE' } }, { buffer: PDF, name: 'foto.jpg' }).expect(400);
    expect(bad.body.message).toMatch(/JPG o PNG/);
    await create(advisor, `imagen_${stamp}`, { header: { type: 'IMAGE' } }).expect(400);
    expect(meta.calls.length).toBe(before);

    const res = await create(advisor, `imagen_${stamp}`, { header: { type: 'IMAGE' } }, { buffer: JPG, name: 'promo.jpg' }).expect(201);
    imageId = res.body.id;
    expect(res.body.media).toEqual({ kind: 'IMAGE', mimeType: 'image/jpeg', fileName: 'promo.jpg', sizeBytes: JPG.length });
    expect(res.body.structure).toMatchObject({ headerMedia: 'IMAGE' });
    expect(res.body.structure.unsupported).toBeUndefined();
    const upload = meta.calls.find((c) => c.path.startsWith('upload:'))!;
    expect(upload.headers.authorization).toBe(`OAuth ${TOKEN}`);
    const created = meta.calls.findLast((c) => c.path === `${WABA}/message_templates` && c.method === 'POST')!;
    expect((created.body as { components: unknown[] }).components[0]).toEqual({ type: 'HEADER', format: 'IMAGE', example: { header_handle: ['HANDLE-E2E'] } });

    const file = await request(server()).get(`/api/templates/${imageId}/media`).set(as(advisor)).buffer(true).parse((r, cb) => { const chunks: Buffer[] = []; r.on('data', (c: Buffer) => chunks.push(c)); r.on('end', () => cb(null, Buffer.concat(chunks))); }).expect(200);
    expect(file.headers['content-type']).toBe('image/jpeg');
    expect(file.headers['x-content-type-options']).toBe('nosniff');
    expect(Buffer.compare(file.body as Buffer, JPG)).toBe(0);
    // La lista nunca lleva el contenido del archivo.
    const list = await request(server()).get('/api/templates').set(as(advisor)).expect(200);
    expect(list.body.find((t: { id: string }) => t.id === imageId).media).not.toHaveProperty('data');
  });

  it('B4: otra empresa no ve ni toca estas plantillas ni su archivo, por ninguna ruta', async () => {
    const list = await request(server()).get('/api/templates').set(as(other)).expect(200);
    expect(list.body.map((t: { id: string }) => t.id)).not.toContain(imageId);
    const before = meta.calls.length;
    await request(server()).patch(`/api/templates/${imageId}`).set(as(other)).field('data', JSON.stringify(draft())).expect(404);
    await request(server()).delete(`/api/templates/${imageId}`).set(as(other)).expect(404);
    await request(server()).get(`/api/templates/${imageId}/usage`).set(as(other)).expect(404);
    await request(server()).put(`/api/templates/${imageId}/media`).set(as(other)).attach('file', JPG, 'a.jpg').expect(404);
    await request(server()).get(`/api/templates/${imageId}/media`).set(as(other)).expect(404);
    // Ni crear en la cuenta de WhatsApp de otra empresa.
    await request(server()).post('/api/templates').set(as(other)).field('data', createData(`ajena_${stamp}`)).expect(400);
    // Ni entrar con su sesión diciendo que es la otra empresa.
    const forged = { token: other.token, accountId: owner.accountId, userId: other.userId };
    for (const res of [
      await request(server()).get('/api/templates/management').set(as(forged)),
      await request(server()).delete(`/api/templates/${imageId}`).set(as(forged)),
      await request(server()).get(`/api/templates/${imageId}/media`).set(as(forged)),
    ]) expect(res.status).toBe(403);
    expect(meta.calls.length).toBe(before);
    expect(await prisma.messageTemplate.count({ where: { id: imageId } })).toBe(1);
    const management = await request(server()).get('/api/templates/management').set(as(other)).expect(200);
    expect(management.body.accounts).toEqual([{ wabaId: OTHER_WABA, channels: [`Real e2e ${stamp}`] }]);
  });

  it('B15: en revisión no se edita ni se envía', async () => {
    const res = await request(server()).patch(`/api/templates/${textId}`).set(as(advisor)).field('data', JSON.stringify(draft())).expect(422);
    expect(res.body.message).toMatch(/revisando/);
    const offered = await request(server()).get(`/api/conversations/${conversationId}/templates`).set(as(advisor)).expect(200);
    expect(offered.body).toEqual([]);
  });

  it('B11: aprobada por Meta, el asesor la envía con su imagen sin subir nada, y el chat guarda texto y archivo', async () => {
    for (const t of meta.remote.values()) t.status = 'APPROVED';
    const sync = await request(server()).post('/api/templates/sync').set(as(advisor)).expect(200);
    expect(sync.body.accounts).toEqual([{ wabaId: WABA, channels: [`Real e2e ${stamp}`], ok: true, count: 2 }]);
    // La copia del archivo sobrevive a la actualización.
    const offered = await request(server()).get(`/api/conversations/${conversationId}/templates`).set(as(advisor)).expect(200);
    expect(offered.body.map((t: { id: string }) => t.id).sort()).toEqual([imageId, textId].sort());

    const send = () => request(server()).post(`/api/conversations/${conversationId}/messages`).set(as(advisor)).send({ type: 'TEMPLATE', templateId: imageId, values: { 'body.1': 'Ana' } });
    const first = await send().expect(201);
    expect(first.body).toMatchObject({ type: 'TEMPLATE', status: 'SENT', body: 'Hola Ana, mira esto.', payload: { buttons: ['Recibido'] }, attachment: { kind: 'IMAGE', mimeType: 'image/jpeg', fileName: 'promo.jpg' } });
    const media = meta.calls.filter((c) => c.path === `${PHONE_ID}/media`);
    expect(media).toHaveLength(1);
    const message = meta.calls.findLast((c) => c.path === `${PHONE_ID}/messages`)!.body as { template: { name: string; language: { code: string }; components: { type: string; parameters: { type: string; image?: { id: string } }[] }[] } };
    expect(message.template).toMatchObject({ name: `imagen_${stamp}`, language: { code: 'es' } });
    expect(message.template.components[0]).toEqual({ type: 'header', parameters: [{ type: 'image', image: { id: expect.stringMatching(/^MEDIA-/) } }] });
    expect(message.template.components[1]).toEqual({ type: 'body', parameters: [{ type: 'text', text: 'Ana' }] });

    // El segundo envío reutiliza el archivo que WhatsApp ya tiene.
    await send().expect(201);
    expect(meta.calls.filter((c) => c.path === `${PHONE_ID}/media`)).toHaveLength(1);
    const messages = await request(server()).get(`/api/conversations/${conversationId}/messages`).set(as(advisor)).expect(200);
    expect(messages.body.filter((m: { attachment?: { kind: string } }) => m.attachment?.kind === 'IMAGE')).toHaveLength(2);
  });

  it('B25: una automatización o un recordatorio la envían con su archivo, poniendo el nombre del contacto', async () => {
    const before = meta.calls.filter((c) => c.path === `${PHONE_ID}/messages`).length;
    const result = await app.get(InboxService).sendTemplateForSystem(owner.accountId, conversationId, `imagen_${stamp}`, 'es');
    expect(result).toEqual({ sent: true });
    const sent = meta.calls.filter((c) => c.path === `${PHONE_ID}/messages`);
    expect(sent).toHaveLength(before + 1);
    const { template } = sent.at(-1)!.body as { template: { components: { type: string; parameters: { type: string; text?: string; image?: { id: string } }[] }[] } };
    expect(template.components[0]).toEqual({ type: 'header', parameters: [{ type: 'image', image: { id: expect.stringMatching(/^MEDIA-/) } }] });
    expect(template.components[1]).toEqual({ type: 'body', parameters: [{ type: 'text', text: 'Ana' }] });
    const last = await prisma.message.findFirst({ where: { conversationId }, orderBy: { createdAt: 'desc' }, include: { attachment: true } });
    expect(last).toMatchObject({ senderType: 'SYSTEM', type: 'TEMPLATE', attachment: { kind: 'IMAGE' } });
  });

  it('B21: con dos cuentas de WhatsApp se elige una, y la plantilla solo se ofrece en los números de esa cuenta', async () => {
    const second = await request(server()).post('/api/channels').set(as(owner)).send({ type: 'WHATSAPP', name: `Segunda e2e ${stamp}`, externalId: `PS${stamp}`, accessToken: TOKEN, wabaId: SECOND_WABA }).expect(201);
    const conversation = await prisma.conversation.create({ data: { accountId: owner.accountId, personId, channelId: second.body.id, assigneeId: advisor.userId, status: 'OPEN' } });
    try {
      const management = await request(server()).get('/api/templates/management').set(as(advisor)).expect(200);
      expect(management.body.accounts.map((a: { wabaId: string }) => a.wabaId).sort()).toEqual([WABA, SECOND_WABA].sort());
      const created = await create(advisor, `segunda_${stamp}`, { wabaId: SECOND_WABA, body: 'Solo en la segunda', examples: [], buttons: [] }).expect(201);
      expect(created.body.wabaId).toBe(SECOND_WABA);
      await prisma.messageTemplate.update({ where: { id: created.body.id }, data: { status: 'APPROVED' } });
      const offered = async (id: string) => (await request(server()).get(`/api/conversations/${id}/templates`).set(as(advisor)).expect(200)).body.map((t: { id: string }) => t.id);
      expect(await offered(conversation.id)).toEqual([created.body.id]);
      expect(await offered(conversationId)).not.toContain(created.body.id);
      // Y no se puede enviar por un número de la otra cuenta.
      await request(server()).post(`/api/conversations/${conversationId}/messages`).set(as(advisor)).send({ type: 'TEMPLATE', templateId: created.body.id, values: {} }).expect((r) => expect(r.status).toBeGreaterThanOrEqual(400));
    } finally {
      await prisma.message.deleteMany({ where: { conversationId: conversation.id } });
      await prisma.conversation.deleteMany({ where: { id: conversation.id } });
      await prisma.messageTemplate.deleteMany({ where: { wabaId: SECOND_WABA } });
      await prisma.channelConnection.deleteMany({ where: { id: second.body.id } });
    }
  });

  it('B13 y B27 a B30: sin archivo fijo se elige en cada envío; con archivo fijo se envía ese, y se puede cambiar o quitar', async () => {
    meta.remote.set('9001', { id: '9001', name: `externa_${stamp}`, language: 'es', status: 'APPROVED', category: 'UTILITY', components: [{ type: 'HEADER', format: 'DOCUMENT', example: { header_handle: ['https://scontent.whatsapp.net/x'] } }, { type: 'BODY', text: 'Tu factura' }] });
    await request(server()).post('/api/templates/sync').set(as(advisor)).expect(200);
    const list = await request(server()).get('/api/templates').set(as(advisor)).expect(200);
    const external = list.body.find((t: { name: string }) => t.name === `externa_${stamp}`);
    expect(external.structure).toMatchObject({ headerMedia: 'DOCUMENT', needsMedia: true });
    expect(external.structure.unsupported).toBeUndefined();
    const offered = async () => (await request(server()).get(`/api/conversations/${conversationId}/templates`).set(as(advisor)).expect(200)).body as { id: string; structure: { needsMedia?: boolean } }[];
    expect((await offered()).find((t) => t.id === external.id)?.structure.needsMedia).toBe(true);

    const uploads = () => meta.calls.filter((c) => c.path === `${PHONE_ID}/media`).length;
    const sends = () => meta.calls.filter((c) => c.path === `${PHONE_ID}/messages`).length;
    const header = () => (meta.calls.findLast((c) => c.path === `${PHONE_ID}/messages`)!.body as { template: { components: unknown[] } }).template.components;
    const plain = () => request(server()).post(`/api/conversations/${conversationId}/messages`).set(as(advisor)).send({ type: 'TEMPLATE', templateId: external.id });
    const withFile = (u: User, buffer: Buffer, name: string, data: object = { templateId: external.id }) =>
      request(server()).post(`/api/conversations/${conversationId}/template-messages`).set(as(u)).field('data', JSON.stringify(data)).attach('file', buffer, name);

    // Sin archivo fijo y sin elegir uno: no sale nada.
    const before = { uploads: uploads(), sends: sends() };
    const refused = await plain().expect(400);
    expect(refused.body.message).toContain('pide un archivo');
    // Un archivo que no es PDF se rechaza antes de llegar a WhatsApp.
    expect((await withFile(advisor, JPG, 'factura.pdf').expect(400)).body.message).toContain('PDF');
    expect({ uploads: uploads(), sends: sends() }).toEqual(before);
    // El observador no envía, y otra empresa no encuentra la conversación.
    await withFile(observer, PDF, 'factura.pdf').expect(403);
    await withFile(other, PDF, 'factura.pdf').expect(404);
    await request(server()).post(`/api/conversations/${conversationId}/template-messages`).set(as(advisor)).field('data', JSON.stringify({ templateId: external.id })).expect(400);
    expect({ uploads: uploads(), sends: sends() }).toEqual(before);

    // Con el archivo de este envío: sale con él, queda en el chat y no se guarda como fijo.
    const first = await withFile(advisor, PDF, 'factura-enero.pdf').expect(201);
    expect(first.body).toMatchObject({ type: 'TEMPLATE', status: 'SENT', attachment: { kind: 'DOCUMENT', mimeType: 'application/pdf', fileName: 'factura-enero.pdf' } });
    expect(header()).toEqual([{ type: 'header', parameters: [{ type: 'document', document: { id: expect.stringMatching(/^MEDIA-/), filename: 'factura-enero.pdf' } }] }]);
    expect(await prisma.templateMedia.count({ where: { templateId: external.id } })).toBe(0);
    // Otro envío, otro archivo, sin tocar la plantilla en Meta.
    await withFile(advisor, PDF, 'factura-febrero.pdf').expect(201);
    expect(header()).toEqual([{ type: 'header', parameters: [{ type: 'document', document: { id: expect.any(String), filename: 'factura-febrero.pdf' } }] }]);
    expect(meta.calls.some((c) => c.path === '9001' && c.method === 'POST')).toBe(false);
    // Un archivo no se cuela en una plantilla que no lleva.
    expect((await withFile(advisor, PDF, 'x.pdf', { templateId: textId, values: { 'body.1': 'Ana' } }).expect(400)).body.message).toContain('no lleva archivo');

    // Con archivo fijo: se envía ese sin elegir nada.
    await request(server()).put(`/api/templates/${external.id}/media`).set(as(advisor)).attach('file', JPG, 'factura.pdf').expect(400);
    const saved = await request(server()).put(`/api/templates/${external.id}/media`).set(as(advisor)).attach('file', PDF, 'factura.pdf').expect(200);
    expect(saved.body.media).toMatchObject({ kind: 'DOCUMENT', mimeType: 'application/pdf', fileName: 'factura.pdf' });
    expect(saved.body.structure.needsMedia).toBeUndefined();
    const sent = await plain().expect(201);
    expect(sent.body.attachment).toMatchObject({ kind: 'DOCUMENT', fileName: 'factura.pdf' });
    expect(header()).toEqual([{ type: 'header', parameters: [{ type: 'document', document: { id: expect.any(String), filename: 'factura.pdf' } }] }]);
    // Y aun así se puede cambiar solo para un envío: el fijo no cambia.
    await withFile(advisor, PDF, 'solo-hoy.pdf').expect(201);
    expect(header()).toEqual([{ type: 'header', parameters: [{ type: 'document', document: { id: expect.any(String), filename: 'solo-hoy.pdf' } }] }]);
    expect(await prisma.templateMedia.findFirst({ where: { templateId: external.id }, select: { fileName: true } })).toEqual({ fileName: 'factura.pdf' });

    // Quitar el archivo fijo: solo con permiso y en su empresa; vuelve a pedirse en cada envío.
    await request(server()).delete(`/api/templates/${external.id}/media`).set(as(observer)).expect(403);
    await request(server()).delete(`/api/templates/${external.id}/media`).set(as(other)).expect(404);
    expect(await prisma.templateMedia.count({ where: { templateId: external.id } })).toBe(1);
    const cleared = await request(server()).delete(`/api/templates/${external.id}/media`).set(as(advisor)).expect(200);
    expect(cleared.body.structure.needsMedia).toBe(true);
    await plain().expect(400);
    // Una automatización no puede elegir archivo: no la envía y dice por qué.
    expect(await app.get(InboxService).sendTemplateForSystem(owner.accountId, conversationId, `externa_${stamp}`, 'es')).toEqual({ sent: false, reason: expect.stringContaining('pide elegir un archivo') });
  });

  it('B31: al crearla se decide si el archivo queda fijo; sin fijarlo, Meta recibe la muestra y Redzy no guarda copia', async () => {
    const created = await request(server()).post('/api/templates').set(as(advisor)).field('data', createData(`libre_${stamp}`, { header: { type: 'IMAGE' }, keepFile: false })).attach('file', JPG, 'muestra.jpg').expect(201);
    expect(created.body.media).toBeNull();
    expect(created.body.structure).toMatchObject({ headerMedia: 'IMAGE', needsMedia: true });
    const sample = meta.calls.findLast((c) => c.path === `${WABA}/message_templates` && c.method === 'POST')!.body as { components: { type: string; example?: { header_handle: string[] } }[] };
    expect(sample.components[0]).toMatchObject({ type: 'HEADER', example: { header_handle: ['HANDLE-E2E'] } });
    expect(await prisma.templateMedia.count({ where: { templateId: created.body.id } })).toBe(0);
    // Se quita para no alterar las cuentas de las pruebas que siguen.
    await request(server()).delete(`/api/templates/${created.body.id}`).set(as(advisor)).expect(204);
  });

  it('B14 y B16: editar una aprobada la manda a revisión; si Meta lo rechaza, queda como estaba', async () => {
    meta.failWith({ code: 100, error_subcode: 2388085, message: 'Edit limit', error_user_msg: 'Ya la editaste hoy' });
    const rejected = await request(server()).patch(`/api/templates/${textId}`).set(as(advisor)).field('data', JSON.stringify(draft({ body: 'Texto que no entra', examples: [] }))).expect(422);
    expect(rejected.body.message).toBe('Meta no aceptó los cambios: Edit limit · Ya la editaste hoy (código 100/2388085)');
    expect((await prisma.messageTemplate.findUniqueOrThrow({ where: { id: textId } })).status).toBe('APPROVED');

    const res = await request(server()).patch(`/api/templates/${textId}`).set(as(advisor)).field('data', JSON.stringify(draft({ category: 'UTILITY', body: 'Hola {{1}}, texto nuevo.', buttons: [] }))).expect(200);
    // Aprobada: Meta no deja cambiarle la categoría, así que se conserva.
    expect(res.body).toMatchObject({ id: textId, status: 'PENDING', category: 'MARKETING', structure: { body: 'Hola {{1}}, texto nuevo.', buttons: [] } });
    const metaId = (await prisma.messageTemplate.findUniqueOrThrow({ where: { id: textId } })).metaId!;
    const call = meta.calls.findLast((c) => c.path === metaId && c.method === 'POST')!;
    expect(call.body).toEqual({ components: [{ type: 'BODY', text: 'Hola {{1}}, texto nuevo.', example: { body_text: [['Ana']] } }] });
  });

  it('B17 y B19: borrar la quita de Meta, de la lista y con su archivo; si Meta falla, sigue ahí', async () => {
    const usage = await request(server()).get(`/api/templates/${imageId}/usage`).set(as(advisor)).expect(200);
    expect(usage.body).toEqual({ automations: 0, reminders: 0 });
    meta.failWith({ code: 100, message: 'No se puede borrar' });
    await request(server()).delete(`/api/templates/${imageId}`).set(as(advisor)).expect(422);
    expect(await prisma.messageTemplate.count({ where: { id: imageId } })).toBe(1);

    const metaId = (await prisma.messageTemplate.findUniqueOrThrow({ where: { id: imageId } })).metaId!;
    await request(server()).delete(`/api/templates/${imageId}`).set(as(advisor)).expect(204);
    const call = meta.calls.findLast((c) => c.method === 'DELETE')!;
    expect(Object.fromEntries(call.search)).toEqual({ hsm_id: metaId, name: `imagen_${stamp}` });
    expect(await prisma.messageTemplate.count({ where: { id: imageId } })).toBe(0);
    expect(await prisma.templateMedia.count({ where: { templateId: imageId } })).toBe(0);
    // Los mensajes enviados (dos del asesor y uno automático) conservan su texto.
    const messages = await request(server()).get(`/api/conversations/${conversationId}/messages`).set(as(advisor)).expect(200);
    expect(messages.body.filter((m: { body: string }) => m.body === 'Hola Ana, mira esto.')).toHaveLength(3);
  });

  it('B23: cada acción queda en auditoría, sin token ni contenido de archivos', async () => {
    const logs = await prisma.auditLog.findMany({ where: { accountId: owner.accountId, entity: { in: ['MessageTemplate', 'Membership'] }, createdAt: { gte: new Date(stamp - 5000) } } });
    const actions = logs.map((l) => l.action);
    for (const action of ['member.updated', 'template.created', 'template.updated', 'template.media_updated', 'template.deleted']) expect(actions).toContain(action);
    expect(logs.filter((l) => l.action.startsWith('template.')).every((l) => l.actorId === advisor.userId)).toBe(true);
    const text = JSON.stringify(logs);
    expect(text).not.toContain(TOKEN);
    expect(text).not.toContain(JPG.toString('base64'));
  });

  it('B2: al quitar el permiso deja de poder en el acto', async () => {
    await grant(owner, advisorMemberId, false).expect(200);
    await create(advisor, `despues_${stamp}`).expect(403);
    await request(server()).delete(`/api/templates/${textId}`).set(as(advisor)).expect(403);
    await request(server()).post('/api/templates/sync').set(as(advisor)).expect(403);
  });
});
