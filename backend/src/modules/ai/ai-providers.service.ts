import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../../infrastructure/prisma/prisma.service.js';
import { CryptoService } from '../../infrastructure/crypto/crypto.service.js';
import { TenantContext } from '../../common/context/tenant-context.js';
import type { AiProviderRole } from '../../generated/prisma/client.js';
import { AiGatewayService } from './ai-gateway.service.js';
import { PROVIDER_CATALOG } from './providers/ai-provider.js';
import { OpenRouterModelsService } from './openrouter-models.service.js';

/** Cuántos proveedores puede encadenar una cuenta: si uno se agota, responde el siguiente. */
export const MAX_PASOS_CADENA = 3;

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
    private readonly openrouter: OpenRouterModelsService,
  ) {}

  /** El catálogo con la lista viva de modelos gratuitos de OpenRouter (si no responde, la de respaldo). */
  private async catalog() {
    const live = await this.openrouter.freeModels();
    return PROVIDER_CATALOG.map((c) => (c.provider === 'openrouter' ? { ...c, models: live } : c));
  }

  async view(role: AiProviderRole = 'ATENCION') {
    const { accountId } = TenantContext.current();
    const rows = await this.prisma.aiProviderStep.findMany({ where: { accountId, role }, orderBy: { position: 'asc' } });
    // El trabajo interno sin pasos propios usa la cadena de atención al cliente.
    if (role === 'INTERNO' && rows.length === 0) {
      const efectiva = await this.gateway.resolveChain(accountId, 'INTERNO');
      return { role, usesAttentionChain: true, isDefault: false, usingTestAi: efectiva.length > 0 && efectiva.every((s) => s.provider === 'mock'), noAiAvailable: efectiva.length === 0, chain: [], catalog: await this.catalog() };
    }
    const isDefault = rows.length === 0;
    const steps = isDefault
      ? (await this.gateway.resolveChain(accountId, role)).map((s, position) => ({ id: null as string | null, position, provider: s.provider, model: s.model, apiKey: null as string | null }))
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
        // También con llave propia: el plan gratuito de esos proveedores puede usar los mensajes y no sabemos si la llave es gratuita.
        mayUseData: !!info?.mayUseData,
      };
    });
    return { role, usesAttentionChain: false, isDefault, usingTestAi: chain.length > 0 && chain.every((c) => c.provider === 'mock'), noAiAvailable: chain.length === 0, chain, catalog: await this.catalog() };
  }

  async replace(role: AiProviderRole, input: ChainStepInput[]) {
    const { accountId } = TenantContext.current();
    if (input.length > MAX_PASOS_CADENA) throw new BadRequestException(`Puedes encadenar hasta ${MAX_PASOS_CADENA} proveedores.`);
    if (input.length === 0 && role === 'ATENCION') throw new BadRequestException('La atención al cliente necesita al menos un proveedor.');
    if (input.some((s) => s.provider === 'mock') && !(await this.gateway.isInternalAccount(accountId))) {
      throw new BadRequestException('La IA de prueba es solo para el equipo interno: elige un proveedor real.');
    }
    const ids = input.map((s) => s.id).filter((x): x is string => !!x);
    // Solo se conserva la llave de pasos de ESTA cuenta.
    const mine = new Map((await this.prisma.aiProviderStep.findMany({ where: { accountId, role, id: { in: ids } } })).map((r) => [r.id, r]));
    const data = input.map((s, position) => {
      // La llave guardada solo se conserva si el paso sigue siendo del mismo proveedor: no viaja a otro.
      const guardada = s.id && mine.get(s.id)?.provider === s.provider ? (mine.get(s.id)?.apiKey ?? null) : null;
      const apiKey = s.apiKey === undefined ? guardada : s.apiKey ? this.crypto.encrypt(s.apiKey) : null;
      // Un paso ya guardado que no cambia (migrado o existente) se conserva tal cual; la regla es para lo nuevo o lo que se cambia.
      const previo = s.id ? mine.get(s.id) : undefined;
      // «Sin cambios» incluye la llave: quitarle la llave a un paso de pago lo dejaría gastando la llave compartida.
      const sinCambios = !!previo && previo.provider === s.provider && previo.model === s.model && !previo.apiKey;
      if (!sinCambios) this.exigirLlaveSiNoEsGratuito(s.provider, s.model, !!apiKey);
      return { accountId, role, position, provider: s.provider, model: s.model, apiKey };
    });
    await this.prisma.$transaction([this.prisma.aiProviderStep.deleteMany({ where: { accountId, role } }), this.prisma.aiProviderStep.createMany({ data })]);
    return this.view(role);
  }

  /**
   * Sin llave propia solo se usa la llave gratuita de la plataforma: el proveedor debe tener plan gratuito y el modelo estar
   * en su lista (o, en OpenRouter, terminar en «:free»). Así la llave compartida no gasta modelos de pago.
   */
  private exigirLlaveSiNoEsGratuito(provider: string, model: string, tieneLlave: boolean) {
    if (tieneLlave) return;
    const info = PROVIDER_CATALOG.find((c) => c.provider === provider);
    if (!info?.free) throw new BadRequestException(`${info?.label ?? provider} no tiene plan gratuito: pega tu propia llave.`);
    const gratuito = info.models.includes(model) || (provider === 'openrouter' && model.endsWith(':free'));
    if (!gratuito) throw new BadRequestException(`El modelo «${model}» no es gratuito con la llave de la plataforma: elige uno de la lista o pega tu propia llave.`);
  }

  /** Llama una vez al proveedor con un mensaje mínimo, para comprobar que la llave y el modelo responden. */
  async test(input: { provider: string; model: string; apiKey?: string; stepId?: string }) {
    const { accountId } = TenantContext.current();
    let encrypted: string | null = null;
    if (!input.apiKey && input.stepId) {
      const step = await this.prisma.aiProviderStep.findFirst({ where: { id: input.stepId, accountId } });
      encrypted = step && step.provider === input.provider ? step.apiKey : null;
    }
    const apiKey = input.apiKey || (encrypted ? this.crypto.decrypt(encrypted) : undefined);
    this.exigirLlaveSiNoEsGratuito(input.provider, input.model, !!apiKey);
    return this.gateway.probe(input.provider, input.model, apiKey, accountId);
  }
}
