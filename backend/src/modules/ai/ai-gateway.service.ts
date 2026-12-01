import { Inject, Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../infrastructure/prisma/prisma.service.js';
import { CryptoService } from '../../infrastructure/crypto/crypto.service.js';
import type { AiAgentConfig, AiTask } from '../../generated/prisma/client.js';
import { AI_PROVIDERS, AiProviderError, type AiCallInput, type AiCallResult, type AiProvider } from './providers/ai-provider.js';
import { computeCostUsd } from './cost.js';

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

export interface GatewayResult<T> extends AiCallResult<T> {
  provider: string;
  model: string;
  isFallback: boolean;
  costUsd: number;
}

const CIRCUIT_OPEN_MS = 3 * 60_000;

/**
 * Puerta única a los modelos de IA:
 * - Modelo principal y de respaldo (de otro proveedor): el respaldo entra solo si el principal falla.
 * - Interruptor: si el principal falla, se deja de llamar unos minutos y luego se reintenta.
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

  async run<T>(
    ctx: { accountId: string; conversationId?: string; task: AiTask },
    req: Omit<AiCallInput<T>, 'model' | 'apiKey' | 'task'>,
  ): Promise<GatewayResult<T>> {
    const cfg = await this.config(ctx.accountId);
    if (cfg.monthlyBudgetUsd && (await this.monthSpendUsd(ctx.accountId)) >= Number(cfg.monthlyBudgetUsd)) {
      throw new AiBudgetExceededError();
    }
    const chain = [
      { provider: cfg.primaryProvider, model: cfg.primaryModel, key: cfg.primaryApiKey, isFallback: false },
      { provider: cfg.fallbackProvider, model: cfg.fallbackModel, key: cfg.fallbackApiKey, isFallback: true },
    ];
    const errors: string[] = [];
    for (const step of chain) {
      const circuitKey = `${ctx.accountId}:${step.provider}:${step.model}`;
      const openUntil = this.circuit.get(circuitKey);
      if (!step.isFallback && openUntil && openUntil > Date.now()) {
        errors.push(`${step.provider}/${step.model}: en pausa tras fallar`);
        continue;
      }
      const provider = this.providers.get(step.provider);
      if (!provider) {
        errors.push(`${step.provider}: proveedor desconocido`);
        continue;
      }
      const started = Date.now();
      try {
        const result = await provider.call<T>({
          ...req,
          task: ctx.task,
          model: step.model,
          apiKey: step.key ? this.crypto.decrypt(step.key) : undefined,
        });
        this.circuit.delete(circuitKey);
        const costUsd = await this.record(ctx, step, result, Date.now() - started);
        return { ...result, provider: step.provider, model: step.model, isFallback: step.isFallback, costUsd };
      } catch (err) {
        const message = (err as Error).message;
        errors.push(`${step.provider}/${step.model}: ${message}`);
        if (!step.isFallback) this.circuit.set(circuitKey, Date.now() + CIRCUIT_OPEN_MS);
        await this.record(ctx, step, null, Date.now() - started, message);
        this.logger.warn(`IA ${step.provider}/${step.model} falló (${ctx.task}): ${message}`);
        if (err instanceof AiProviderError && !err.retryable && step.isFallback) break;
      }
    }
    throw new AiUnavailableError(errors);
  }

  private async record(
    ctx: { accountId: string; conversationId?: string; task: AiTask },
    step: { provider: string; model: string; isFallback: boolean },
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
        success: !error,
        latencyMs,
        error: error?.slice(0, 500),
      },
    });
    return costUsd;
  }
}
