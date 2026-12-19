import { BadRequestException, Inject, Injectable, Logger, NotFoundException, type OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../../infrastructure/prisma/prisma.service.js';
import { CryptoService } from '../../infrastructure/crypto/crypto.service.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { env } from '../../config/env.js';
import { AiGatewayService, startOfDayInZone } from './ai-gateway.service.js';
import { AI_PROVIDERS, PROVIDER_CATALOG, SUGGESTED_MODELS, type AiProvider } from './providers/ai-provider.js';
import { KEY_SLOTS, platformKeyStore, type KeySlot } from './providers/platform-key-store.js';

const CATALOG_IDS = PROVIDER_CATALOG.map((c) => c.provider);

/** Modelo barato con el que se prueba una llave de cada proveedor. */
const TEST_MODEL: Record<string, string> = {
  groq: 'llama-3.1-8b-instant',
  gemini: 'gemini-2.0-flash',
  openrouter: 'nvidia/nemotron-3.5-lightning:free',
  openai: 'gpt-4o-mini',
  anthropic: 'claude-haiku-5-5',
};

/**
 * D6 · Llaves de la IA de arranque, puestas desde el administrador sin tocar el servidor.
 * Las llaves van cifradas en la base; fuera de aquí solo se ve el final enmascarado. Nunca se registran.
 */
@Injectable()
export class PlatformAiKeysService implements OnModuleInit {
  private readonly logger = new Logger(PlatformAiKeysService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
    private readonly gateway: AiGatewayService,
    @Inject(AI_PROVIDERS) private readonly providers: AiProvider[],
  ) {}

  async onModuleInit() {
    try {
      await this.reload();
    } catch (err) {
      // Sin la tabla (migración pendiente) el servidor arranca igual con las llaves de sus variables.
      this.logger.warn(`No se pudieron cargar las llaves del panel: ${(err as Error).message}`);
    }
  }

  /** Lee la base y deja las llaves descifradas en memoria para que los proveedores respondan sin esperar. */
  async reload() {
    const rows = await this.prisma.platformAiKey.findMany();
    const keys: { provider: string; slot: string; key: string }[] = [];
    for (const r of rows) {
      try {
        keys.push({ provider: r.provider, slot: r.slot, key: this.crypto.decrypt(r.keyEnc) });
      } catch {
        this.logger.warn(`La llave ${r.slot} de ${r.provider} no se pudo descifrar y se omite`);
      }
    }
    platformKeyStore.replaceAll(keys);
  }

  private check(provider: string, slot: string): { provider: string; slot: KeySlot } {
    if (!CATALOG_IDS.includes(provider)) throw new NotFoundException('Proveedor desconocido');
    if (!KEY_SLOTS.includes(slot as KeySlot)) throw new BadRequestException('El puesto de la llave es PRIMARY o BACKUP');
    return { provider, slot: slot as KeySlot };
  }

  private async log(provider: string, slot: string, action: string, userId: string | null, ok?: boolean) {
    await this.prisma.platformAiKeyChange.create({ data: { provider, slot, action, userId, ok } });
  }

  /**
   * G3 · Quién puso, quitó o probó cada llave, para la consulta de auditoría del equipo. Va aparte de la lista corta de «IA de la plataforma»
   * y se lee de la misma tabla: así no se anota dos veces.
   */
  cambios(f: { personaId?: string; acciones?: string[]; desde?: Date; hasta?: Date; despuesDe?: { at: Date; id: string }; take: number }) {
    const y: Prisma.PlatformAiKeyChangeWhereInput[] = [];
    if (f.acciones?.length) y.push({ action: { in: f.acciones } });
    if (f.personaId) y.push({ userId: f.personaId });
    if (f.desde || f.hasta) y.push({ createdAt: { ...(f.desde ? { gte: f.desde } : {}), ...(f.hasta ? { lte: f.hasta } : {}) } });
    if (f.despuesDe) y.push({ OR: [{ createdAt: { lt: f.despuesDe.at } }, { createdAt: f.despuesDe.at, id: { lt: f.despuesDe.id } }] });
    return this.prisma.platformAiKeyChange.findMany({ where: { AND: y }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: f.take });
  }

  async overview() {
    const [rows, changes] = await Promise.all([
      this.prisma.platformAiKey.findMany(),
      this.prisma.platformAiKeyChange.findMany({ orderBy: { createdAt: 'desc' }, take: 15 }),
    ]);
    const userIds = [...new Set([...rows.map((r) => r.updatedById), ...changes.map((c) => c.userId)].filter((x): x is string => !!x))];
    const users = await this.prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, name: true } });
    const nameOf = (id: string | null) => users.find((u) => u.id === id)?.name ?? null;
    return {
      providers: PROVIDER_CATALOG.map((c) => {
        const slots = KEY_SLOTS.map((slot) => {
          const r = rows.find((x) => x.provider === c.provider && x.slot === slot);
          return {
            slot,
            set: !!r,
            masked: r ? `••••${r.last4}` : null,
            updatedAt: r?.updatedAt ?? null,
            updatedBy: r ? nameOf(r.updatedById) : null,
            lastTestOk: r?.lastTestOk ?? null,
            lastTestAt: r?.lastTestAt ?? null,
          };
        });
        const serverHasKey = !!this.providers.find((p) => p.name === c.provider)?.serverKey?.();
        const fromPanel = slots.some((s) => s.set);
        return {
          provider: c.provider,
          label: c.label,
          free: c.free,
          testModel: TEST_MODEL[c.provider] ?? SUGGESTED_MODELS[c.provider]?.[0] ?? '',
          slots,
          serverHasKey,
          /** De dónde sale la llave que se usa hoy: el panel, el servidor o ninguna. */
          source: fromPanel ? 'panel' : serverHasKey ? 'servidor' : 'ninguna',
        };
      }),
      changes: changes.map((c) => ({ id: c.id, provider: c.provider, slot: c.slot, action: c.action, ok: c.ok, by: nameOf(c.userId), at: c.createdAt })),
    };
  }

  async setKey(providerId: string, slotId: string, rawKey: string, userId: string) {
    const { provider, slot } = this.check(providerId, slotId);
    const key = rawKey.trim();
    if (key.length < 8 || /\s/.test(key)) throw new BadRequestException('La llave no parece válida: revisa que esté completa y sin espacios');
    const data = { keyEnc: this.crypto.encrypt(key), last4: key.slice(-4), updatedById: userId, lastTestOk: null, lastTestAt: null };
    await this.prisma.platformAiKey.upsert({ where: { provider_slot: { provider, slot } }, create: { provider, slot, ...data }, update: data });
    platformKeyStore.set(provider, slot, key);
    await this.log(provider, slot, 'SET', userId);
    return { provider, slot, masked: `••••${key.slice(-4)}` };
  }

  async removeKey(providerId: string, slotId: string, userId: string) {
    const { provider, slot } = this.check(providerId, slotId);
    await this.prisma.platformAiKey.deleteMany({ where: { provider, slot } });
    platformKeyStore.remove(provider, slot);
    await this.log(provider, slot, 'REMOVE', userId);
    return { ok: true };
  }

  /** Prueba la llave guardada con una llamada mínima; guarda el resultado y quién la probó. */
  async testKey(providerId: string, slotId: string, userId: string) {
    const { provider, slot } = this.check(providerId, slotId);
    const row = await this.prisma.platformAiKey.findUnique({ where: { provider_slot: { provider, slot } } });
    if (!row) throw new NotFoundException('Esa llave no está puesta');
    const key = this.crypto.decrypt(row.keyEnc);
    const result = await this.gateway.probe(provider, TEST_MODEL[provider] ?? SUGGESTED_MODELS[provider]?.[0] ?? '', key);
    await this.prisma.platformAiKey.update({ where: { provider_slot: { provider, slot } }, data: { lastTestOk: result.ok, lastTestAt: new Date() } });
    await this.log(provider, slot, 'TEST', userId, result.ok);
    return { ok: result.ok, ms: result.ms, error: result.error ? result.error.replaceAll(key, '••••') : undefined };
  }

  async planCaps() {
    const [rows, plans] = await Promise.all([this.prisma.planAiCap.findMany(), this.prisma.account.groupBy({ by: ['plan'], _count: { _all: true } })]);
    const names = [...new Set([...rows.map((r) => r.plan), ...plans.map((p) => p.plan)])].sort();
    return {
      defaultCap: env().AI_PLATFORM_DAILY_CAP,
      plans: names.map((plan) => ({ plan, dailyCap: rows.find((r) => r.plan === plan)?.dailyCap ?? null, accounts: plans.find((p) => p.plan === plan)?._count._all ?? 0 })),
    };
  }

  async setPlanCap(plan: string, dailyCap: number) {
    const row = await this.prisma.planAiCap.upsert({ where: { plan }, create: { plan, dailyCap }, update: { dailyCap } });
    return { plan: row.plan, dailyCap: row.dailyCap };
  }

  /** Cada cuenta: si usa la IA de arranque o su propia llave, y cuánto de su tope diario gastó hoy. */
  async accounts() {
    const [accounts, own, caps] = await Promise.all([
      this.prisma.account.findMany({ select: { id: true, name: true, plan: true, timezone: true, internalTeam: true, status: true }, orderBy: { name: 'asc' } }),
      this.prisma.aiProviderStep.findMany({ where: { enabled: true, apiKey: { not: null } }, select: { accountId: true }, distinct: ['accountId'] }),
      this.prisma.planAiCap.findMany(),
    ]);
    const withOwn = new Set(own.map((o) => o.accountId));
    const today = new Map<string, number>();
    for (const timezone of new Set(accounts.map((a) => a.timezone))) {
      const ids = accounts.filter((a) => a.timezone === timezone).map((a) => a.id);
      const groups = await this.prisma.aiUsage.groupBy({
        by: ['accountId'],
        where: { accountId: { in: ids }, usesPlatformKey: true, countsForCap: true, success: true, createdAt: { gte: startOfDayInZone(timezone) } },
        _count: { _all: true },
      });
      for (const g of groups) today.set(g.accountId, g._count._all);
    }
    return accounts.map((a) => ({
      id: a.id,
      name: a.name,
      plan: a.plan,
      status: a.status,
      internal: a.internalTeam,
      via: withOwn.has(a.id) ? 'PROPIA' : 'ARRANQUE',
      callsToday: today.get(a.id) ?? 0,
      dailyCap: caps.find((c) => c.plan === a.plan)?.dailyCap ?? env().AI_PLATFORM_DAILY_CAP,
    }));
  }
}
