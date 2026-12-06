/**
 * Audiencia de las difusiones contra la base real (plan difusiones, T06: M4, M12, M19; R2, R5).
 * Crea dos cuentas propias con un sufijo único y, al terminar, borra solo esas dos cuentas (por id); todo lo demás
 * que se crea cuelga de ellas.
 * Requiere el Postgres de docker-compose migrado.
 */
import 'dotenv/config';
import type { TenantScope } from '../src/common/context/tenant-context.js';
import { PrismaService } from '../src/infrastructure/prisma/prisma.service.js';
import { AudienceService } from '../src/modules/broadcasts/audience.service.js';
import { IdentityService } from '../src/modules/identity/identity.service.js';
import { InboxService } from '../src/modules/inbox/inbox.service.js';
import { PipelineService } from '../src/modules/pipeline/pipeline.service.js';

describe('Audiencia de difusiones (T06)', () => {
  const prisma = new PrismaService();
  const identity = new IdentityService(prisma, {} as never, {} as never, {} as never);
  const pipeline = new PipelineService(prisma, {} as never, {} as never, {} as never);
  const inbox = new InboxService(prisma, {} as never, {} as never, {} as never, {} as never, {} as never);
  const audience = new AudienceService(prisma, identity, pipeline, inbox);
  const suffix = `${Date.now()}`;
  const accountIds: string[] = [];

  interface Fx {
    accountId: string;
    tagVip: string;
    stageNew: string;
    stageWon: string;
    channelA: string;
    channelB: string;
    pipelineId: string;
  }
  let A: Fx;
  let B: Fx;
  const manager = (f: Fx): TenantScope => ({ userId: `gerente-${suffix}`, accountId: f.accountId, role: 'MANAGER', isPlatformAdmin: false });
  const advisor = (f: Fx, userId: string): TenantScope => ({ userId, accountId: f.accountId, role: 'ADVISOR', isPlatformAdmin: false });
  const ADV1 = `asesor1-${suffix}`;
  const ADV2 = `asesor2-${suffix}`;
  let counter = 0;

  async function makeAccount(label: string): Promise<Fx> {
    const agencyId = (await prisma.account.findFirstOrThrow({ select: { agencyId: true } })).agencyId;
    const account = await prisma.account.create({ data: { agencyId, name: `Audiencia ${label}`, slug: `audiencia-${label}-${suffix}` } });
    accountIds.push(account.id);
    const accountId = account.id;
    const tag = await prisma.tag.create({ data: { accountId, name: 'vip' } });
    const pl = await prisma.pipeline.create({ data: { accountId, name: 'Ventas', isDefault: true } });
    const stageNew = await prisma.stage.create({ data: { accountId, pipelineId: pl.id, name: 'Nuevo', position: 0 } });
    const stageWon = await prisma.stage.create({ data: { accountId, pipelineId: pl.id, name: 'Ganado', position: 1, kind: 'WON' } });
    const mk = (n: string, ext: string) => prisma.channelConnection.create({ data: { accountId, type: 'WHATSAPP', name: n, externalId: `aud-${ext}-${label}-${suffix}` } });
    return { accountId, tagVip: tag.id, stageNew: stageNew.id, stageWon: stageWon.id, channelA: (await mk('Uno', '1')).id, channelB: (await mk('Dos', '2')).id, pipelineId: pl.id };
  }

  interface PersonOpts {
    phone?: string | null;
    ownerId?: string;
    optedOut?: boolean;
    blocked?: boolean;
    tag?: boolean;
    stage?: string;
    chat?: { channelId: string; lastMessageAt: Date };
    retiredPhone?: boolean;
  }
  async function person(f: Fx, o: PersonOpts = {}) {
    counter++;
    const phone = o.phone === undefined ? `57300${suffix.slice(-5)}${String(counter).padStart(4, '0')}` : o.phone;
    const p = await prisma.person.create({
      data: {
        accountId: f.accountId,
        name: `Persona ${counter}`,
        ownerId: o.ownerId ?? null,
        optedOutAt: o.optedOut ? new Date() : null,
        blockedAt: o.blocked ? new Date() : null,
        ...(phone ? { identifiers: { create: { accountId: f.accountId, type: 'PHONE' as const, value: phone, retiredAt: o.retiredPhone ? new Date() : null } } } : {}),
        ...(o.tag ? { tags: { create: { accountId: f.accountId, tagId: f.tagVip } } } : {}),
      },
    });
    if (o.stage) await prisma.opportunity.create({ data: { accountId: f.accountId, pipelineId: f.pipelineId, stageId: o.stage, personId: p.id, title: 'Op' } });
    if (o.chat) await prisma.conversation.create({ data: { accountId: f.accountId, personId: p.id, channelId: o.chat.channelId, lastMessageAt: o.chat.lastMessageAt } });
    return p.id;
  }

  beforeAll(async () => {
    await prisma.$connect();
    A = await makeAccount('a');
    B = await makeAccount('b');
  });

  afterAll(async () => {
    // Solo las dos cuentas de esta prueba, por id; sus contactos, etiquetas, embudo, canales y cargas se van con ellas.
    await prisma.account.deleteMany({ where: { id: { in: accountIds } } });
    await prisma.$disconnect();
  });

  it('M12: 10 «vip» con 4 en «Ganado», filtrados por vip y Ganado, dan 4', async () => {
    const vipWon: string[] = [];
    for (let i = 0; i < 10; i++) {
      const id = await person(A, { tag: true, stage: i < 4 ? A.stageWon : A.stageNew });
      if (i < 4) vipWon.push(id);
    }
    // Ruido: ganados sin etiqueta no entran.
    await person(A, { stage: A.stageWon });
    const ids = await audience.resolve({ filters: { tagIds: [A.tagVip], stageIds: [A.stageWon] } }, manager(A));
    expect(ids.toSorted()).toEqual(vipWon.toSorted());
    expect((await audience.preview({ filters: { tagIds: [A.tagVip], stageIds: [A.stageWon] } }, manager(A))).recipients).toBe(4);
  });

  it('M4 / R2: un asesor solo ve los suyos, venga el contacto del filtro que venga', async () => {
    const mine = await person(A, { ownerId: ADV1, tag: true, stage: A.stageWon });
    const mineNoTag = await person(A, { ownerId: ADV1, stage: A.stageWon });
    const other = await person(A, { ownerId: ADV2, tag: true, stage: A.stageWon });
    const nobody = await person(A, { tag: true, stage: A.stageWon });
    const filters = { tagIds: [A.tagVip], stageIds: [A.stageWon] };
    expect(await audience.resolve({ filters }, advisor(A, ADV1))).toEqual([mine]);
    // Solo etapa: lo suyo con etapa, no lo de otros.
    expect((await audience.resolve({ filters: { stageIds: [A.stageWon] } }, advisor(A, ADV1))).toSorted()).toEqual([mine, mineNoTag].toSorted());
    // Pedir a mano el responsable de otro no lo deja ver sus contactos.
    expect(await audience.resolve({ filters: { ownerIds: [ADV2] } }, advisor(A, ADV1))).toEqual([]);
    // El gerente sí ve todo.
    const all = await audience.resolve({ filters: { tagIds: [A.tagVip], stageIds: [A.stageWon] } }, manager(A));
    expect(all).toEqual(expect.arrayContaining([mine, other, nobody]));
  });

  it('filtro de canal y de fecha del último mensaje, cruzado con los demás', async () => {
    const old = new Date('2026-01-10T12:00:00Z');
    const recent = new Date('2026-06-10T12:00:00Z');
    const a = await person(B, { chat: { channelId: B.channelA, lastMessageAt: recent }, tag: true });
    const b = await person(B, { chat: { channelId: B.channelA, lastMessageAt: old }, tag: true });
    const c = await person(B, { chat: { channelId: B.channelB, lastMessageAt: recent }, tag: true });
    const cut = new Date('2026-03-01T00:00:00Z');
    expect((await audience.resolve({ filters: { channelIds: [B.channelA] } }, manager(B))).toSorted()).toEqual([a, b].toSorted());
    expect(await audience.resolve({ filters: { channelIds: [B.channelA], lastMessage: { after: cut } } }, manager(B))).toEqual([a]);
    expect(await audience.resolve({ filters: { lastMessage: { before: cut } } }, manager(B))).toEqual([b]);
    expect((await audience.resolve({ filters: { tagIds: [B.tagVip], lastMessage: { after: cut } } }, manager(B))).toSorted()).toEqual([a, c].toSorted());
  });

  it('M19: 100 con 5 sin identificador, 3 de baja y 2 bloqueados da 90 y los tres conteos', async () => {
    const f = await makeAccount('m19');
    const mk = async (n: number, o: PersonOpts) => {
      for (let i = 0; i < n; i++) await person(f, { tag: true, ...o });
    };
    await mk(90, {});
    await mk(5, { phone: null });
    await mk(3, { optedOut: true });
    await mk(2, { blocked: true });
    const result = await audience.preview({ filters: { tagIds: [f.tagVip] } }, manager(f));
    expect(result).toEqual({ recipients: 90, excluded: { NO_IDENTIFIER: 5, OPTED_OUT: 3, BLOCKED: 2 } });
  });

  it('un número retirado no cuenta como identificador', async () => {
    const f = await makeAccount('ret');
    await person(f, { tag: true, retiredPhone: true });
    expect((await audience.preview({ filters: { tagIds: [f.tagVip] } }, manager(f))).excluded.NO_IDENTIFIER).toBe(1);
  });

  it('R2: para un asesor, los conteos de excluidos solo cuentan sus contactos', async () => {
    const f = await makeAccount('r2');
    const mk = async (n: number, o: PersonOpts) => {
      for (let i = 0; i < n; i++) await person(f, { tag: true, ...o });
    };
    await mk(4, { ownerId: ADV1 });
    await mk(1, { ownerId: ADV1, phone: null });
    await mk(1, { ownerId: ADV1, optedOut: true });
    await mk(6, { ownerId: ADV2, blocked: true });
    await mk(2, { ownerId: ADV2, phone: null });
    await mk(3, { ownerId: ADV2, optedOut: true });
    const filters = { tagIds: [f.tagVip] };
    expect(await audience.preview({ filters }, advisor(f, ADV1))).toEqual({ recipients: 4, excluded: { NO_IDENTIFIER: 1, OPTED_OUT: 1, BLOCKED: 0 } });
    expect(await audience.preview({ filters }, manager(f))).toEqual({ recipients: 4, excluded: { NO_IDENTIFIER: 3, OPTED_OUT: 4, BLOCKED: 6 } });
  });

  it('un asesor con audiencia SOLO por canal y fecha, o SOLO por etapa, no alcanza contactos ajenos ni en los conteos', async () => {
    const f = await makeAccount('adv');
    const when = new Date('2026-06-10T12:00:00Z');
    const mineChat = await person(f, { ownerId: ADV1, chat: { channelId: f.channelA, lastMessageAt: when }, stage: f.stageWon });
    // Ajenos que cumplen exactamente el mismo filtro, incluso uno sin responsable y uno de baja.
    await person(f, { ownerId: ADV2, chat: { channelId: f.channelA, lastMessageAt: when }, stage: f.stageWon });
    await person(f, { chat: { channelId: f.channelA, lastMessageAt: when }, stage: f.stageWon, optedOut: true });
    await person(f, { ownerId: ADV2, chat: { channelId: f.channelA, lastMessageAt: when }, stage: f.stageWon, phone: null });
    const cut = new Date('2026-03-01T00:00:00Z');
    const byChat = { filters: { channelIds: [f.channelA], lastMessage: { after: cut } } };
    const byStage = { filters: { stageIds: [f.stageWon] } };
    const none = { recipients: 0, excluded: { NO_IDENTIFIER: 0, OPTED_OUT: 0, BLOCKED: 0 } };
    for (const spec of [byChat, byStage]) {
      expect(await audience.resolve(spec, advisor(f, ADV1))).toEqual([mineChat]);
      expect((await audience.preview(spec, advisor(f, ADV1))).recipients).toBe(1);
      expect((await audience.preview(spec, advisor(f, ADV1))).excluded).toEqual(none.excluded);
      // Otro asesor sin contactos en ese filtro no ve nada de lo ajeno.
      expect(await audience.resolve(spec, advisor(f, `sin-contactos-${suffix}`))).toEqual([]);
      expect(await audience.preview(spec, advisor(f, `sin-contactos-${suffix}`))).toEqual(none);
    }
    // El gerente sí cuenta a todos.
    expect((await audience.preview(byStage, manager(f))).excluded).toEqual({ NO_IDENTIFIER: 1, OPTED_OUT: 1, BLOCKED: 0 });
  });

  it('sin criterio ni all: true no hay audiencia, ni siquiera con filtros vacíos', async () => {
    const f = await makeAccount('vacia');
    await person(f, { ownerId: ADV1 });
    for (const spec of [{}, { filters: {} }, { filters: { tagIds: [] } }, { filters: { lastMessage: {} } }]) {
      expect(await audience.resolve(spec, manager(f))).toEqual([]);
      expect(await audience.resolve(spec, advisor(f, ADV1))).toEqual([]);
    }
  });

  it('R5: con dos cuentas y el mismo teléfono, nada cruza', async () => {
    const f1 = await makeAccount('x1');
    const f2 = await makeAccount('x2');
    const phone = `57311${suffix.slice(-7)}`;
    const p1 = await person(f1, { phone, tag: true, stage: f1.stageWon, chat: { channelId: f1.channelA, lastMessageAt: new Date() } });
    const p2 = await person(f2, { phone, tag: true, stage: f2.stageWon, chat: { channelId: f2.channelA, lastMessageAt: new Date() } });
    for (const filters of [{ tagIds: [f1.tagVip] }, { stageIds: [f1.stageWon] }, { channelIds: [f1.channelA] }, { lastMessage: { after: new Date(Date.now() - 600_000) } }]) {
      expect(await audience.resolve({ filters }, manager(f1))).toEqual([p1]);
    }
    expect(await audience.resolve({ all: true }, manager(f1))).toEqual([p1]);
    // Identificadores de la otra cuenta no devuelven nada, ni siquiera mezclados con los propios.
    expect(await audience.resolve({ filters: { tagIds: [f2.tagVip] } }, manager(f1))).toEqual([]);
    expect(await audience.resolve({ filters: { stageIds: [f2.stageWon] } }, manager(f1))).toEqual([]);
    expect(await audience.resolve({ filters: { channelIds: [f2.channelA] } }, manager(f1))).toEqual([]);
    expect(await audience.preview({ filters: { tagIds: [f2.tagVip] } }, manager(f1))).toEqual({ recipients: 0, excluded: { NO_IDENTIFIER: 0, OPTED_OUT: 0, BLOCKED: 0 } });
    // `sendability` y `fieldsFor` tampoco ven a la persona de la otra cuenta.
    expect(await identity.sendability(f1.accountId, [p2])).toEqual([]);
    expect(await identity.fieldsFor(f1.accountId, [p2])).toEqual([]);
    expect(await identity.fieldsFor(f1.accountId, [p1])).toEqual([{ personId: p1, name: expect.any(String), firstName: null }]);
  });

  it('el archivo: suma sin repetir con los filtros, y una carga ajena responde «no existe» (R1, R3)', async () => {
    const f = await makeAccount('imp');
    const inFilter = await person(f, { tag: true });
    const inBoth = await person(f, { tag: true });
    const onlyFile = await person(f);
    const foreign = await person(f, { ownerId: ADV2 });
    const imp = await prisma.contactImport.create({ data: { accountId: f.accountId, fileName: 'a.csv', uploadedById: ADV1, columns: [], confirmedAt: new Date() } });
    const row = (n: number, personId: string | null) => ({ accountId: f.accountId, importId: imp.id, rowNumber: n, personId, data: {} });
    await prisma.contactImportRow.createMany({ data: [row(2, inBoth), row(3, onlyFile), row(4, foreign), row(5, null)] });
    const ids = await audience.resolve({ filters: { tagIds: [f.tagVip] }, importId: imp.id }, manager(f));
    expect(ids.toSorted()).toEqual([inFilter, inBoth, onlyFile, foreign].toSorted());
    expect(new Set(ids).size).toBe(ids.length);
    // Un asesor, aunque la carga sea suya, solo alcanza a sus contactos (R2).
    await prisma.person.update({ where: { id: onlyFile }, data: { ownerId: ADV1 } });
    expect(await audience.resolve({ importId: imp.id }, advisor(f, ADV1))).toEqual([onlyFile]);
    // La carga de otro asesor y la de otra cuenta no existen.
    await expect(audience.resolve({ importId: imp.id }, advisor(f, ADV2))).rejects.toThrow('Carga no encontrada');
    await expect(audience.resolve({ importId: imp.id }, manager(A))).rejects.toThrow('Carga no encontrada');
  });

  it('con 5 000 personas la audiencia se resuelve sin traer personas completas y sin una consulta por persona', async () => {
    const f = await makeAccount('vol');
    const base = Date.now();
    await prisma.person.createMany({
      data: Array.from({ length: 5000 }, (_, i) => ({ id: `vol-${base}-${i}`, accountId: f.accountId, name: `Vol ${i}`, ownerId: ADV1 })),
    });
    await prisma.personTag.createMany({ data: Array.from({ length: 5000 }, (_, i) => ({ personId: `vol-${base}-${i}`, tagId: f.tagVip, accountId: f.accountId })) });
    await prisma.personIdentifier.createMany({
      data: Array.from({ length: 5000 }, (_, i) => ({ accountId: f.accountId, personId: `vol-${base}-${i}`, type: 'PHONE' as const, value: `5700${base}${i}` })),
    });
    // Lo que importa es el número de consultas (ninguna por persona), no el reloj: se cuentan las que salen del cliente de la base.
    let queries = 0;
    const counted = prisma.$extends({
      query: {
        $allOperations({ args, query }) {
          queries++;
          return query(args);
        },
      },
    }) as unknown as PrismaService;
    const countedIdentity = new IdentityService(counted, {} as never, {} as never, {} as never);
    const countedPipeline = new PipelineService(counted, {} as never, {} as never, {} as never);
    const countedInbox = new InboxService(counted, {} as never, {} as never, {} as never, {} as never, {} as never);
    const countedAudience = new AudienceService(counted, countedIdentity, countedPipeline, countedInbox);
    const started = Date.now();
    const result = await countedAudience.preview({ filters: { tagIds: [f.tagVip] } }, advisor(f, ADV1));
    const ms = Date.now() - started;
    expect(result.recipients).toBe(5000);
    expect(queries).toBeGreaterThan(0);
    expect(queries).toBeLessThanOrEqual(15); // con 5 000 personas, una consulta por persona sería 5 000
    // El tiempo solo vigila un desastre: con la suite en paralelo la máquina va compartida, así que el margen es amplio.
    expect(ms).toBeLessThan(30_000);
  }, 60_000);
});
