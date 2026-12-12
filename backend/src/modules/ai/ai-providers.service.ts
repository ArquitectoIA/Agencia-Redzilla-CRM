import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../infrastructure/prisma/prisma.service.js';
import { CryptoService } from '../../infrastructure/crypto/crypto.service.js';
import { TenantContext } from '../../common/context/tenant-context.js';
import { AiGatewayService } from './ai-gateway.service.js';
import { PROVIDER_CATALOG } from './providers/ai-provider.js';

export interface ChainStepInput {
  id?: string;
  provider: string;
  model: string;
  /** Omitido: conserva la llave del paso (si trae id); null: la borra (usa la de la plataforma); texto: la reemplaza. */
  apiKey?: string | null;
}

/** Cadena de proveedores de IA de la cuenta: verla, reemplazarla y probar un proveedor. Las llaves nunca salen completas. */
@Injectable()
export class AiProvidersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
    private readonly gateway: AiGatewayService,
  ) {}

  async view() {
    const { accountId } = TenantContext.current();
    const rows = await this.prisma.aiProviderStep.findMany({ where: { accountId }, orderBy: { position: 'asc' } });
    const isDefault = rows.length === 0;
    const steps = isDefault
      ? (await this.gateway.resolveChain(accountId)).map((s, position) => ({ id: null as string | null, position, provider: s.provider, model: s.model, apiKey: null as string | null }))
      : rows.map((r) => ({ id: r.id as string | null, position: r.position, provider: r.provider, model: r.model, apiKey: r.apiKey }));
    const chain = steps.map((s) => {
      const info = PROVIDER_CATALOG.find((c) => c.provider === s.provider);
      const hasOwnKey = !!s.apiKey;
      return {
        id: s.id,
        position: s.position,
        provider: s.provider,
        model: s.model,
        hasOwnKey,
        keyMask: hasOwnKey ? this.crypto.mask(this.crypto.decrypt(s.apiKey as string)) : null,
        free: !hasOwnKey && !!info?.free,
        mayUseData: !!info?.mayUseData && !hasOwnKey,
      };
    });
    return { isDefault, usingTestAi: chain.length > 0 && chain.every((c) => c.provider === 'mock'), chain, catalog: PROVIDER_CATALOG };
  }

  async replace(input: ChainStepInput[]) {
    const { accountId } = TenantContext.current();
    const ids = input.map((s) => s.id).filter((x): x is string => !!x);
    // Solo se conserva la llave de pasos de ESTA cuenta.
    const mine = new Map((await this.prisma.aiProviderStep.findMany({ where: { accountId, id: { in: ids } } })).map((r) => [r.id, r]));
    const data = input.map((s, position) => ({
      accountId,
      position,
      provider: s.provider,
      model: s.model,
      apiKey: s.apiKey === undefined ? (s.id ? (mine.get(s.id)?.apiKey ?? null) : null) : s.apiKey ? this.crypto.encrypt(s.apiKey) : null,
    }));
    await this.prisma.$transaction([this.prisma.aiProviderStep.deleteMany({ where: { accountId } }), this.prisma.aiProviderStep.createMany({ data })]);
    return this.view();
  }

  /** Llama una vez al proveedor con un mensaje mínimo, para comprobar que la llave y el modelo responden. */
  async test(input: { provider: string; model: string; apiKey?: string; stepId?: string }) {
    const { accountId } = TenantContext.current();
    let encrypted: string | null = null;
    if (!input.apiKey && input.stepId) {
      const step = await this.prisma.aiProviderStep.findFirst({ where: { id: input.stepId, accountId } });
      encrypted = step?.apiKey ?? null;
    }
    const apiKey = input.apiKey || (encrypted ? this.crypto.decrypt(encrypted) : undefined);
    return this.gateway.probe(input.provider, input.model, apiKey);
  }
}
