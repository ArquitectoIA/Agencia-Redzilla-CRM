import { Inject, Injectable, Logger } from '@nestjs/common';
import { estaBloqueada } from '../tenancy/cuenta-bloqueada.js';
import { PrismaService } from '../../infrastructure/prisma/prisma.service.js';
import { CryptoService } from '../../infrastructure/crypto/crypto.service.js';
import type { AiAgentConfig, AiProviderRole, AiTask } from '../../generated/prisma/client.js';
import { AI_PROVIDERS, AiProviderError, type AiCallInput, type AiCallResult, type AiProvider } from './providers/ai-provider.js';
import { computeCostUsd } from './cost.js';
import { env } from '../../config/env.js';
import { platformKeyStore } from './providers/platform-key-store.js';

/** Responder y sugerir hablan con el cliente (o por el asesor frente a él): atención al cliente. El resto trabaja por dentro. */
export function roleOfTask(task: AiTask): AiProviderRole {
  return task === 'REPLY' || task === 'SUGGEST' ? 'ATENCION' : 'INTERNO';
}

/** A4 · La cuenta venció sin pago: la IA no se llama (no cuesta ni responde) hasta que pague. */
export class AiCuentaBloqueadaError extends Error {
  constructor() {
    super('La cuenta está bloqueada por falta de pago');
  }
}

export class AiBudgetExceededError extends Error {
  constructor() {
    super('La cuenta alcanzó su tope mensual de gasto en IA');
  }
}

export class AiUnavailableError extends Error {
  constructor(readonly attempts: string[]) {
    super(`Ningún modelo respondió: ${attempts.join(' | ')}`);
  }
}

/** Todos los pasos se saltaron porque la cuenta agotó su tope diario de la IA de arranque (no es una caída). Sigue siendo «IA no disponible» para quien ya la atrapaba. */
export class AiDailyCapExceededError extends AiUnavailableError {
  constructor(attempts: string[]) {
    super(attempts);
    this.message = `La cuenta agotó su tope diario de IA de arranque: ${attempts.join(' | ')}`;
  }
}

export interface GatewayResult<T> extends AiCallResult<T> {
  provider: string;
  model: string;
  isFallback: boolean;
  costUsd: number;
  /** Lugar que ocupaba en la cadena el paso que respondió (0 = el primero) */
  chainPosition: number;
}

interface ChainStep {
  provider: string;
  model: string;
  /** Llave propia cifrada; vacía = llave de la plataforma */
  key: string | null;
  isFallback: boolean;
}

/** Cadena gratuita que recibe toda cuenta sin pasos propios; entran solo los proveedores con llave de la plataforma. */
export const DEFAULT_CHAIN: { provider: string; model: string }[] = [
  { provider: 'groq', model: 'llama-3.3-70b-versatile' },
  { provider: 'gemini', model: 'gemini-2.0-flash' },
  { provider: 'openrouter', model: 'nvidia/nemotron-3-ultra-550b-a55b:free' },
];

/** Medianoche de hoy en la zona horaria de la cuenta (no la del servidor). Una zona inválida cae a Bogotá. */
export function startOfDayInZone(timeZone: string, now = new Date()): Date {
  const parts = (tz: string) =>
    Object.fromEntries(
      new Intl.DateTimeFormat('en-CA', { timeZone: tz, hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' })
        .formatToParts(now)
        .map((p) => [p.type, p.value]),
    );
  let p: Record<string, string>;
  try {
    p = parts(timeZone);
  } catch {
    p = parts('America/Bogota');
  }
  return new Date(now.getTime() - (((+p.hour * 60 + +p.minute) * 60 + +p.second) * 1000 + now.getMilliseconds()));
}

const CIRCUIT_OPEN_MS = 3 * 60_000;

/**
 * Puerta única a los modelos de IA:
 * - Cadena de modelos por cuenta (1 a 3 pasos): se prueban en orden y responde el primero que funcione.
 * - Interruptor: un paso que falla se salta unos minutos (menos el último) y luego se reintenta.
 * - Tope diario por cuenta sobre la llave de la plataforma, para que una cuenta no agote el límite de todas.
 * - Registro por llamada (cuenta, conversación, tarea, modelo, tokens y costo) y tope mensual.
 */
@Injectable()
export class AiGatewayService {
  private readonly logger = new Logger(AiGatewayService.name);
  private readonly providers: Map<string, AiProvider>;
  private readonly circuit = new Map<string, number>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
    @Inject(AI_PROVIDERS) providers: AiProvider[],
  ) {
    this.providers = new Map(providers.map((p) => [p.name, p]));
  }

  async config(accountId: string): Promise<AiAgentConfig> {
    return this.prisma.aiAgentConfig.upsert({ where: { accountId }, create: { accountId }, update: {} });
  }

  async monthSpendUsd(accountId: string) {
    const since = new Date();
    since.setDate(1);
    since.setHours(0, 0, 0, 0);
    const agg = await this.prisma.aiUsage.aggregate({ where: { accountId, createdAt: { gte: since } }, _sum: { costUsd: true } });
    return Number(agg._sum.costUsd ?? 0);
  }

  /** A4 · ¿Venció sin pago? Se pregunta antes de llamar al modelo. */
  async bloqueada(accountId: string): Promise<boolean> {
    return estaBloqueada(this.prisma, accountId);
  }

  async run<T>(
    ctx: { accountId: string; conversationId?: string; task: AiTask; humanAttended?: boolean },
    req: Omit<AiCallInput<T>, 'model' | 'apiKey' | 'task'>,
  ): Promise<GatewayResult<T>> {
    if (await this.bloqueada(ctx.accountId)) throw new AiCuentaBloqueadaError();
    const cfg = await this.config(ctx.accountId);
    if (cfg.monthlyBudgetUsd && (await this.monthSpendUsd(ctx.accountId)) >= Number(cfg.monthlyBudgetUsd)) {
      throw new AiBudgetExceededError();
    }
    const role = roleOfTask(ctx.task);
    const acct = await this.accountAiContext(ctx.accountId);
    const chain = await this.resolveChain(ctx.accountId, role, acct.internal);
    if (!chain.length) throw new AiUnavailableError(['la IA de arranque no está configurada en el servidor']);
    const platformUsedToday = chain.some((s) => this.usesPlatformKey(s)) ? await this.platformCallsToday(ctx.accountId, acct.timezone) : 0;
    const dailyCap = acct.dailyCap;
    const errors: string[] = [];
    let skippedByCap = 0;
    for (const [index, step] of chain.entries()) {
      const provider = this.providers.get(step.provider);
      if (!provider) {
        errors.push(`${step.provider}: proveedor desconocido`);
        continue;
      }
      const platform = this.usesPlatformKey(step);
      if (platform && !exemptFromCap(ctx) && platformUsedToday >= dailyCap) {
        errors.push(`${step.provider}/${step.model}: la cuenta llegó al tope diario de la llave compartida`);
        skippedByCap++;
        continue;
      }
      const candidates = this.keyCandidates(step, provider);
      for (const [keyIndex, cand] of candidates.entries()) {
        // La pausa es por rol y por llave: un lote de tareas internas que falla no saca de juego a la IA que atiende al cliente,
        // y una llave principal caída no deja en pausa a la de respaldo.
        const circuitKey = `${ctx.accountId}:${role}:${step.provider}:${step.model}:${cand.slot}`;
        const openUntil = this.circuit.get(circuitKey);
        const isLast = index === chain.length - 1 && keyIndex === candidates.length - 1;
        const label = `${step.provider}/${step.model}${cand.label}`;
        // La última opción nunca se salta por pausa: es la última oportunidad de responder.
        if (!isLast && openUntil && openUntil > Date.now()) {
          errors.push(`${label}: en pausa tras fallar`);
          continue;
        }
        const started = Date.now();
        try {
          const result = await provider.call<T>({ ...req, task: ctx.task, model: step.model, apiKey: cand.key() });
          this.circuit.delete(circuitKey);
          const costUsd = await this.record(ctx, step, result, Date.now() - started);
          return { ...result, provider: step.provider, model: step.model, isFallback: step.isFallback, costUsd, chainPosition: index };
        } catch (err) {
          const message = (err as Error).message;
          errors.push(`${label}: ${message}`);
          // Un error que no se arregla reintentando (petición inválida) no debe dejar sano al paso fuera de juego.
          if (!(err instanceof AiProviderError) || err.retryable) this.circuit.set(circuitKey, Date.now() + CIRCUIT_OPEN_MS);
          await this.record(ctx, step, null, Date.now() - started, message);
          this.logger.warn(`IA ${label} falló (${ctx.task}): ${message}`);
        }
      }
    }
    // Si todo lo que se intentó se saltó por el tope diario, no es una caída: la persona debe poder ofrecer «Conectar mi IA».
    if (skippedByCap > 0 && skippedByCap === errors.length) throw new AiDailyCapExceededError(errors);
    throw new AiUnavailableError(errors);
  }

  /** Pasos de la cuenta para el rol, por posición; sin pasos, la cadena gratuita por defecto con los proveedores que tengan llave de la plataforma. */
  async resolveChain(accountId: string, role: AiProviderRole = 'ATENCION', internal?: boolean): Promise<ChainStep[]> {
    const find = (r: AiProviderRole) => this.prisma.aiProviderStep.findMany({ where: { accountId, role: r, enabled: true }, orderBy: { position: 'asc' } });
    let rows = await find(role);
    // El trabajo interno sin cadena propia usa la de atención al cliente.
    if (!rows.length && role === 'INTERNO') rows = await find('ATENCION');
    const free = DEFAULT_CHAIN.filter((d) => this.providers.get(d.provider)?.hasPlatformKey?.());
    if (rows.length) {
      const own: ChainStep[] = rows.map((r, i) => ({ provider: r.provider, model: r.model, key: r.apiKey, isFallback: i > 0 }));
      // Si fallan los pasos propios, responde la IA de arranque (sujeta al tope diario de la cuenta).
      const respaldo = free
        .filter((d) => !own.some((o) => !o.key && o.provider === d.provider && o.model === d.model))
        .map((d) => ({ ...d, key: null, isFallback: true }));
      return [...own, ...respaldo];
    }
    if (free.length) return free.map((d, i) => ({ ...d, key: null, isFallback: i > 0 }));
    // Sin llaves en el servidor, la IA de prueba solo atiende a cuentas internas del equipo; a un cliente nunca.
    const esInterna = internal ?? (await this.accountAiContext(accountId)).internal;
    if (!esInterna) return [];
    return [{ provider: 'mock', model: 'mock-small', key: null, isFallback: false }, { provider: 'mock', model: 'mock-backup', key: null, isFallback: true }];
  }

  /** La IA de prueba es solo del equipo interno: una cuenta de cliente no puede elegirla ni probarla. */
  async isInternalAccount(accountId: string) {
    return (await this.accountAiContext(accountId)).internal;
  }

  /** Lo que el gateway necesita de la cuenta: si es interna, su zona horaria y su tope diario según el plan (sin fila de plan, la variable de entorno). */
  private async accountAiContext(accountId: string) {
    const acc = await this.prisma.account.findUnique({ where: { id: accountId }, select: { plan: true, timezone: true, internalTeam: true } });
    const row = acc ? await this.prisma.planAiCap.findUnique({ where: { plan: acc.plan } }) : null;
    return { internal: acc?.internalTeam ?? false, timezone: acc?.timezone ?? 'America/Bogota', dailyCap: row?.dailyCap ?? env().AI_PLATFORM_DAILY_CAP };
  }

  /** Una llamada mínima para comprobar que un proveedor, modelo y llave responden. No se registra como consumo de la cuenta. */
  /** Con la llave de la plataforma (sin apiKey) y una cuenta, la prueba cuenta para el tope diario y queda registrada. */
  async probe(providerName: string, model: string, apiKey?: string, accountId?: string): Promise<{ ok: boolean; ms: number; error?: string }> {
    const provider = this.providers.get(providerName);
    if (!provider) return { ok: false, ms: 0, error: 'Proveedor desconocido' };
    if (providerName === 'mock' && !(accountId && (await this.isInternalAccount(accountId)))) return { ok: false, ms: 0, error: 'La IA de prueba es solo para el equipo interno' };
    if (!apiKey && !provider.hasPlatformKey?.()) return { ok: false, ms: 0, error: 'No hay llave: pega una o pide que se configure la de la plataforma' };
    const delPlataforma = !apiKey && providerName !== 'mock' && !!accountId;
    const acct = delPlataforma ? await this.accountAiContext(accountId!) : null;
    if (acct && (await this.platformCallsToday(accountId!, acct.timezone)) >= acct.dailyCap) {
      return { ok: false, ms: 0, error: 'Esta cuenta ya usó su tope diario de la llave gratuita de la plataforma' };
    }
    const started = Date.now();
    const step: ChainStep = { provider: providerName, model, key: null, isFallback: false };
    try {
      const result = await provider.call({ system: 'Responde solo: OK', messages: [{ role: 'user', content: 'Hola' }], maxTokens: 16, task: 'LAB', model, apiKey });
      if (delPlataforma) await this.record({ accountId: accountId!, task: 'LAB' }, step, result, Date.now() - started);
      return { ok: true, ms: Date.now() - started };
    } catch (err) {
      if (delPlataforma) await this.record({ accountId: accountId!, task: 'LAB' }, step, null, Date.now() - started, (err as Error).message);
      return { ok: false, ms: Date.now() - started, error: (err as Error).message.slice(0, 200) };
    }
  }

  /**
   * Llaves que se prueban en un paso, en orden. Con llave propia, solo esa. Con la de la plataforma (D6):
   * principal del panel, respaldo del panel y, al final, la del servidor. Nunca se devuelven ni se registran las llaves.
   */
  private keyCandidates(step: ChainStep, provider: AiProvider): { slot: string; label: string; key: () => string | undefined }[] {
    if (!this.usesPlatformKey(step)) return [{ slot: 'OWN', label: '', key: () => (step.key ? this.crypto.decrypt(step.key) : undefined) }];
    const out: { slot: string; label: string; key: () => string | undefined }[] = [];
    const principal = platformKeyStore.get(step.provider, 'PRIMARY');
    const respaldo = platformKeyStore.get(step.provider, 'BACKUP');
    if (principal) out.push({ slot: 'PRIMARY', label: ' (llave principal)', key: () => principal });
    if (respaldo) out.push({ slot: 'BACKUP', label: ' (llave de respaldo)', key: () => respaldo });
    const delServidor = provider.serverKey?.();
    if (delServidor || !out.length) out.push({ slot: 'SERVER', label: '', key: () => delServidor });
    return out;
  }

  /** Un paso usa la llave de la plataforma si no trae una propia y el proveedor no es el de prueba. */
  private usesPlatformKey(step: ChainStep) {
    return !step.key && step.provider !== 'mock';
  }

  /** Cuánto de la IA incluida usó la cuenta hoy: llamadas contra el tope diario de su plan. Sin dólares: un modelo sin precio costaría 0. */
  async dailyUse(accountId: string) {
    const acct = await this.accountAiContext(accountId);
    const callsToday = await this.platformCallsToday(accountId, acct.timezone);
    const percent = acct.dailyCap <= 0 ? 100 : Math.min(100, Math.round((callsToday / acct.dailyCap) * 100));
    // «Mi propia IA»: la cuenta guardó al menos una llave suya para atender al cliente (el gerente no puede leer los proveedores, por eso va aquí).
    const pasos = await this.prisma.aiProviderStep.findMany({ where: { accountId, role: 'ATENCION', enabled: true } });
    return { callsToday, dailyCap: acct.dailyCap, percent, ownKeys: pasos.some((p) => !!p.apiKey) };
  }

  private async platformCallsToday(accountId: string, timezone: string) {
    const since = startOfDayInZone(timezone);
    return this.prisma.aiUsage.count({ where: { accountId, usesPlatformKey: true, countsForCap: true, success: true, createdAt: { gte: since } } });
  }

  private async record(
    ctx: { accountId: string; conversationId?: string; task: AiTask; humanAttended?: boolean },
    step: ChainStep,
    result: AiCallResult<unknown> | null,
    latencyMs: number,
    error?: string,
  ) {
    const price = await this.prisma.aiModelPrice.findFirst({
      where: { provider: step.provider, model: step.model, effectiveFrom: { lte: new Date() } },
      orderBy: { effectiveFrom: 'desc' },
    });
    const usage = result ?? { inputTokens: 0, outputTokens: 0, cachedTokens: 0 };
    const costUsd = computeCostUsd(
      usage,
      price && { inputPerMTok: Number(price.inputPerMTok), outputPerMTok: Number(price.outputPerMTok), cachedPerMTok: Number(price.cachedPerMTok) },
    );
    await this.prisma.aiUsage.create({
      data: {
        accountId: ctx.accountId,
        conversationId: ctx.conversationId,
        task: ctx.task,
        provider: step.provider,
        model: step.model,
        inputTokens: usage.inputTokens,
        outputTokens: usage.outputTokens,
        cachedTokens: usage.cachedTokens,
        costUsd,
        isFallback: step.isFallback,
        usesPlatformKey: this.usesPlatformKey(step),
        countsForCap: !exemptFromCap(ctx),
        success: !error,
        latencyMs,
        error: error?.slice(0, 500),
      },
    });
    return costUsd;
  }
}

/** Etiquetar y resumir un chat que atiende una persona usa la llave de la plataforma pero no gasta el tope diario de la cuenta. */
function exemptFromCap(ctx: { task: AiTask; humanAttended?: boolean }) {
  return !!ctx.humanAttended && (ctx.task === 'TAG' || ctx.task === 'SUMMARIZE');
}
