/**
 * Tope de destinatarios por difusión (R45) contra la base y el Redis reales. Solo Meta va fingido: el límite de mensajes del
 * negocio se simula sobre `ChannelsService.messagingLimit` (nunca se llama a Meta). Crea cuentas propias con sufijo único y al
 * terminar borra SOLO esas por id; la cola es propia de este archivo (`test/support/queue-name.setup.ts`).
 */
import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import { SchedulerRegistry } from '@nestjs/schedule';
import { Test } from '@nestjs/testing';
import { AppModule } from '../src/app.module.js';
import { TenantContext, type TenantScope } from '../src/common/context/tenant-context.js';
import { PrismaService } from '../src/infrastructure/prisma/prisma.service.js';
import { BroadcastClockService } from '../src/modules/broadcasts/clock.service.js';
import { BroadcastLifecycleService } from '../src/modules/broadcasts/lifecycle.service.js';
import { ChannelsService } from '../src/modules/channels/channels.service.js';
import { MessagingLimitService, MESSAGING_LIMIT_CACHE_MS } from '../src/modules/channels/messaging-limit.js';

interface Fx {
  accountId: string;
  userId: string;
  channelId: string;
  scope: TenantScope;
}

describe('Tope de destinatarios por difusión (R45, e2e)', () => {
  let nest: { init(): Promise<unknown>; close(): Promise<void>; get<T>(t: unknown): T };
  let prisma: PrismaService;
  let lifecycle: BroadcastLifecycleService;
  let clock: BroadcastClockService;
  let channels: ChannelsService;
  let limits: MessagingLimitService;
  const suffix = `${Date.now()}`;
  const accountIds: string[] = [];
  const userIds: string[] = [];
  let counter = 0;
  /** Lo que «dice Meta» por canal: texto, `undefined` (sin dato o error) o un fallo. */
  const metaSays = new Map<string, string | undefined | Error>();
  const metaCalls: string[] = [];
  let clockOffset = 0;

  async function makeAccount(label: string): Promise<Fx> {
    const agencyId = (await prisma.account.findFirstOrThrow({ select: { agencyId: true } })).agencyId;
    const template = await prisma.user.findUniqueOrThrow({ where: { email: 'daniel@redzilla.co' } });
    const account = await prisma.account.create({ data: { agencyId, name: `Tope ${label}`, slug: `tope-${label}-${suffix}` } });
    accountIds.push(account.id);
    const user = await prisma.user.create({ data: { email: `tope-${label}-${suffix}@redzilla.test`, name: `Usuario ${label}`, passwordHash: template.passwordHash } });
    userIds.push(user.id);
    await prisma.membership.create({ data: { accountId: account.id, userId: user.id, role: 'OWNER', canSendBroadcasts: true } });
    const channel = await prisma.channelConnection.create({ data: { accountId: account.id, type: 'WHATSAPP', name: 'uno', externalId: `tope-${label}-${suffix}`, settings: { simulated: true } } });
    await prisma.messageTemplate.create({ data: { accountId: account.id, name: 'saludo', language: 'es', body: 'Hola {{1}}', components: [{ type: 'BODY', text: 'Hola {{1}}' }] } as never });
    return { accountId: account.id, userId: user.id, channelId: channel.id, scope: { userId: user.id, accountId: account.id, role: 'OWNER', isPlatformAdmin: false } };
  }

  async function people(fx: Fx, n: number) {
    const ids = Array.from({ length: n }, () => randomUUID());
    const phones = ids.map(() => `57${suffix.slice(-6)}${String(++counter).padStart(8, '0')}`);
    await prisma.person.createMany({ data: ids.map((id) => ({ id, accountId: fx.accountId, name: 'Ana Pérez' })) });
    await prisma.personIdentifier.createMany({ data: ids.map((id, k) => ({ accountId: fx.accountId, personId: id, type: 'PHONE' as const, value: phones[k] })) });
  }

  const definition = (fx: Fx) => ({ name: 'Tope', channelId: fx.channelId, template: { name: 'saludo', language: 'es' }, variables: { 'body.1': { kind: 'TEXT' as const, text: 'Ana' } }, audience: { all: true as const } });
  const preview = (fx: Fx) => TenantContext.run(fx.scope, () => lifecycle.preview(definition(fx) as never));
  const create = (fx: Fx, key: string, at?: string) => TenantContext.run(fx.scope, () => lifecycle.create({ ...definition(fx), consent: true, requestKey: key, ...(at ? { at } : {}) } as never));
  const countOf = (fx: Fx) => prisma.broadcast.count({ where: { accountId: fx.accountId } });
  const cancel = (fx: Fx, id: string) => TenantContext.run(fx.scope, () => lifecycle.cancel(id));
  /** Espera a que no quede ninguna fila saliendo (el motor puede tener un grupo en vuelo al cancelar). */
  const settle = async (fx: Fx) => {
    for (let i = 0; i < 100 && (await prisma.broadcastRecipient.count({ where: { accountId: fx.accountId, status: 'SENDING' } })) > 0; i++) await new Promise((r) => setTimeout(r, 100));
  };
  /** Pasan más de 10 minutos para que lo guardado en memoria caduque entre casos. */
  const expireCache = () => { clockOffset += MESSAGING_LIMIT_CACHE_MS + 1_000; };

  let A: Fx;
  let B: Fx;
  let EXACT: Fx;
  let OVER: Fx;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    const app = moduleRef.createNestApplication();
    nest = app as never;
    await app.init();
    for (const job of app.get(SchedulerRegistry).getCronJobs().values()) void job.stop();
    prisma = app.get(PrismaService);
    lifecycle = app.get(BroadcastLifecycleService);
    clock = app.get(BroadcastClockService);
    channels = app.get(ChannelsService);
    limits = app.get(MessagingLimitService);
    limits.now = () => Date.now() + clockOffset;
    vi.spyOn(channels, 'messagingLimit').mockImplementation(async (channel) => {
      metaCalls.push(channel.id);
      const says = metaSays.get(channel.id);
      if (says instanceof Error) throw says;
      return says;
    });
    A = await makeAccount('a');
    B = await makeAccount('b');
    EXACT = await makeAccount('exacto');
    OVER = await makeAccount('sobra');
    await people(A, 3);
    await people(B, 3);
    await people(EXACT, 250);
    await people(OVER, 251);
    metaSays.set(EXACT.channelId, 'TIER_250');
    metaSays.set(OVER.channelId, 'TIER_250');
  }, 120_000);

  afterAll(async () => {
    await prisma.auditLog.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.account.deleteMany({ where: { id: { in: accountIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await nest.close();
  }, 120_000);

  beforeEach(() => { metaCalls.length = 0; });

  it.each([
    ['TIER_250', 250],
    ['TIER_2K', 2_000],
    ['TIER_2000', 2_000],
    ['TIER_10K', 10_000],
    ['TIER_100K', 10_000],
    ['TIER_UNLIMITED', 10_000],
    ['TIER_NUNCA_VISTO', 5_000],
  ])('Meta dice %s → el tope que muestra la vista previa es %s', async (says, cap) => {
    expireCache();
    metaSays.set(A.channelId, says as never);
    expect(await preview(A)).toMatchObject({ cap, over: 0, recipients: 3, missing: [] });
  });

  // Estas dos van con la cuenta B, que aún no tuvo ninguna lectura buena (más abajo sí): sin lectura buena previa, 5 000.
  it.each([
    [undefined], // sin dato: error de Meta, tiempo agotado o canal sin credenciales
    [new Error('Meta caído')],
  ])('Meta dice %s y nunca hubo una lectura buena → el tope que muestra la vista previa es 5000', async (says) => {
    expireCache();
    metaSays.set(B.channelId, says as never);
    expect(await preview(B)).toMatchObject({ cap: 5_000, over: 0, recipients: 3, missing: [] });
  });

  it('si Meta falla después de una lectura buena (aunque caducó), la vista previa conserva ese último tope y no baja a 5000', async () => {
    expireCache();
    metaSays.set(A.channelId, 'TIER_250');
    expect((await preview(A)).cap).toBe(250);
    expireCache();
    metaSays.set(A.channelId, new Error('Meta caído') as never);
    expect((await preview(A)).cap).toBe(250);
  });

  it('caché: dos vistas previas seguidas hacen una sola llamada a Meta; pasados 10 minutos, otra', async () => {
    expireCache();
    metaSays.set(A.channelId, 'TIER_250');
    await preview(A);
    await preview(A);
    expect(metaCalls).toEqual([A.channelId]);
    expireCache();
    await preview(A);
    expect(metaCalls).toEqual([A.channelId, A.channelId]);
  });

  it('caché: dos cuentas no comparten el dato (cada una con el suyo), y la una no ve el canal de la otra', async () => {
    expireCache();
    metaSays.set(A.channelId, 'TIER_250');
    metaSays.set(B.channelId, 'TIER_10K');
    expect((await preview(A)).cap).toBe(250);
    expect((await preview(B)).cap).toBe(10_000);
    expect((await preview(A)).cap).toBe(250);
    expect(metaCalls.sort()).toEqual([A.channelId, B.channelId].sort());
    // la cuenta B pide el tope del canal de A: no existe para ella, y no se llama a Meta con el canal de A
    metaCalls.length = 0;
    expect(await limits.recipientCap(B.accountId, A.channelId)).toBe(5_000);
    expect(metaCalls).toEqual([]);
  });

  it('preview: con tope + 1 dice el tope y cuántos sobran y marca AUDIENCE_TOO_LARGE; con el tope exacto no', async () => {
    expect(await preview(OVER)).toMatchObject({ cap: 250, recipients: 251, over: 1, missing: ['AUDIENCE_TOO_LARGE'] });
    expect(await preview(EXACT)).toMatchObject({ cap: 250, recipients: 250, over: 0, missing: [] });
  });

  it('create: con tope + 1 responde 422 AUDIENCE_TOO_LARGE y no crea nada (ni la difusión ni filas); con el tope exacto sí crea', async () => {
    const err = await create(OVER, `sobra-${suffix}`).catch((e) => e);
    expect(err.getStatus?.()).toBe(422);
    expect(err.getResponse()).toMatchObject({ code: 'AUDIENCE_TOO_LARGE', cap: 250, recipients: 251, over: 1 });
    expect(await countOf(OVER)).toBe(0);
    expect(await prisma.broadcastRecipient.count({ where: { accountId: OVER.accountId } })).toBe(0);
    // programada con la audiencia ya pasada del tope: tampoco se deja programada
    await expect(create(OVER, `sobra-prog-${suffix}`, new Date(Date.now() + 12 * 3_600_000).toISOString())).rejects.toMatchObject({ response: { code: 'AUDIENCE_TOO_LARGE' } });
    expect(await countOf(OVER)).toBe(0);

    const ok = await create(EXACT, `exacto-${suffix}`);
    expect(ok).toMatchObject({ status: 'SENDING', counters: { recipients: 250 } });
    await cancel(EXACT, ok.id); // no hace falta enviar 250 mensajes para probar el tope
    await settle(EXACT);
  }, 60_000);

  it('reloj: una programada cuya audiencia pasa el tope al llegar la hora se cancela con AUDIENCE_TOO_LARGE en la auditoría y sin filas; una en el tope exacto arranca', async () => {
    const at = new Date(Date.now() + 12 * 3_600_000);
    const mk = (fx: Fx) => prisma.broadcast.create({ data: { accountId: fx.accountId, name: 'Programada', channelId: fx.channelId, templateName: 'saludo', templateLanguage: 'es', variables: { 'body.1': { kind: 'TEXT', text: 'Ana' } }, audience: { all: true }, status: 'SCHEDULED', scheduledAt: at, createdById: fx.userId, consentById: fx.userId, consentAt: new Date() } }).then((b) => b.id);
    const sobra = await mk(OVER);
    const exacta = await mk(EXACT);
    await clock.runDue(at, { accountIds: [OVER.accountId, EXACT.accountId] });
    expect(await prisma.broadcast.findUniqueOrThrow({ where: { id: sobra } })).toMatchObject({ status: 'CANCELED', cancelReason: null, recipientsCount: 0 });
    expect(await prisma.broadcastRecipient.count({ where: { broadcastId: sobra } })).toBe(0);
    const log = await prisma.auditLog.findMany({ where: { entity: 'Broadcast', entityId: sobra } });
    expect(log).toMatchObject([{ action: 'broadcast.canceled', actorId: null, diff: { previousStatus: 'SCHEDULED', automatic: true, reason: 'AUDIENCE_TOO_LARGE' } }]);
    expect(JSON.stringify(log)).not.toMatch(/57\d{10}/);
    expect(await prisma.broadcast.findUniqueOrThrow({ where: { id: exacta } })).toMatchObject({ status: 'SENDING', recipientsCount: 250 });
    await TenantContext.run(EXACT.scope, () => lifecycle.cancel(exacta));
    await settle(EXACT);
  }, 60_000);
});
