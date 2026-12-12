import { Injectable, Logger } from '@nestjs/common';

/** Lista de respaldo (modelos gratuitos que existían al escribir esto): se usa si OpenRouter no responde. */
export const OPENROUTER_FREE_FALLBACK = [
  'nvidia/nemotron-3-ultra-550b-a55b:free',
  'nvidia/nemotron-3.5-super-vl:free',
  'nvidia/nemotron-3.5-lightning:free',
  'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free',
  'google/gemma-4-31b-it:free',
  'google/gemma-4-26b-a4b-it:free',
];

const URL_MODELOS = 'https://openrouter.ai/api/v1/models';
const CACHE_MS = 60 * 60_000;
const ESPERA_MS = 4_000;

/**
 * Modelos gratuitos de OpenRouter, desde su lista pública (no pide llave ni envía datos de nadie). Se recuerda una hora y,
 * si la consulta falla, se usa la lista de respaldo: nunca bloquea la pantalla ni la IA.
 */
@Injectable()
export class OpenRouterModelsService {
  private readonly logger = new Logger(OpenRouterModelsService.name);
  private cache: { at: number; models: string[] } | null = null;
  private enCurso: Promise<string[]> | null = null;

  async freeModels(): Promise<string[]> {
    if (this.cache && Date.now() - this.cache.at < CACHE_MS) return this.cache.models;
    // Varias pantallas a la vez comparten una sola consulta.
    this.enCurso ??= this.consultar().finally(() => (this.enCurso = null));
    return this.enCurso;
  }

  private async consultar(): Promise<string[]> {
    try {
      const res = await fetch(URL_MODELOS, { signal: AbortSignal.timeout(ESPERA_MS) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const body = (await res.json()) as { data?: { id?: unknown; context_length?: unknown }[] };
      const models = (body.data ?? [])
        .filter((m): m is { id: string; context_length?: number } => typeof m.id === 'string' && m.id.endsWith(':free'))
        .sort((a, b) => Number(b.context_length ?? 0) - Number(a.context_length ?? 0))
        .map((m) => m.id);
      if (!models.length) throw new Error('lista vacía');
      // Los de NVIDIA (Nemotron) primero: son los que la persona responsable quiere ver arriba.
      models.sort((a, b) => Number(b.startsWith('nvidia/')) - Number(a.startsWith('nvidia/')));
      this.cache = { at: Date.now(), models };
      return models;
    } catch (err) {
      this.logger.warn(`No se pudo leer la lista de modelos gratuitos de OpenRouter: ${(err as Error).message}`);
      // Se recuerda también el respaldo un rato corto para no reintentar en cada pantalla.
      this.cache = { at: Date.now() - CACHE_MS + 60_000, models: OPENROUTER_FREE_FALLBACK };
      return OPENROUTER_FREE_FALLBACK;
    }
  }
}
