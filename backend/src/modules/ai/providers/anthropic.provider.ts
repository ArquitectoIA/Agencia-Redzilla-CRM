import { Injectable } from '@nestjs/common';
import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { env } from '../../../config/env.js';
import { AiProviderError, type AiCallInput, type AiCallResult, type AiProvider } from './ai-provider.js';
import { platformKeyStore } from './platform-key-store.js';

/** Claude con el SDK oficial de Anthropic. */
@Injectable()
export class AnthropicProvider implements AiProvider {
  readonly name = 'anthropic';
  private readonly clients = new Map<string, Anthropic>();

  serverKey() {
    return env().ANTHROPIC_API_KEY || undefined;
  }

  hasPlatformKey() {
    return !!(platformKeyStore.first(this.name) ?? this.serverKey());
  }

  private client(apiKey?: string) {
    const key = apiKey || platformKeyStore.first(this.name) || this.serverKey();
    if (!key) throw new AiProviderError('No hay llave de Anthropic configurada', this.name, false);
    let c = this.clients.get(key);
    if (!c) {
      c = new Anthropic({ apiKey: key, maxRetries: 1, timeout: 60_000 });
      this.clients.set(key, c);
    }
    return c;
  }

  async call<T>(input: AiCallInput<T>): Promise<AiCallResult<T>> {
    const client = this.client(input.apiKey);
    // El prompt de sistema (instrucciones + base de conocimiento) es estable: se cachea.
    const base = {
      model: input.model,
      max_tokens: input.maxTokens,
      system: [{ type: 'text' as const, text: input.system, cache_control: { type: 'ephemeral' as const } }],
      messages: input.messages,
      // Chat de ventas: respuestas cortas y rápidas.
      output_config: { effort: 'low' as const },
    };
    try {
      if (input.schema) {
        const response = await client.messages.parse({
          ...base,
          output_config: { ...base.output_config, format: zodOutputFormat(input.schema) },
        });
        if (response.stop_reason === 'refusal') {
          throw new AiProviderError(`El modelo declinó responder (${response.stop_details?.category ?? 'sin categoría'})`, this.name);
        }
        if (!response.parsed_output) throw new AiProviderError('Respuesta sin JSON válido', this.name);
        return {
          text: JSON.stringify(response.parsed_output),
          data: response.parsed_output as T,
          ...this.usage(response.usage),
        };
      }
      const response = await client.messages.create(base);
      if (response.stop_reason === 'refusal') {
        throw new AiProviderError(`El modelo declinó responder (${response.stop_details?.category ?? 'sin categoría'})`, this.name);
      }
      const text = response.content.map((b) => (b.type === 'text' ? b.text : '')).join('').trim();
      return { text, ...this.usage(response.usage) };
    } catch (err) {
      if (err instanceof AiProviderError) throw err;
      if (err instanceof Anthropic.AuthenticationError) throw new AiProviderError('Llave de Anthropic inválida', this.name, false);
      if (err instanceof Anthropic.BadRequestError) throw new AiProviderError(`Solicitud inválida: ${err.message}`, this.name, false);
      if (err instanceof Anthropic.RateLimitError) throw new AiProviderError('Límite de uso alcanzado en Anthropic', this.name);
      if (err instanceof Anthropic.APIError) throw new AiProviderError(`Anthropic respondió ${err.status}: ${err.message}`, this.name);
      throw new AiProviderError((err as Error).message, this.name);
    }
  }

  private usage(u: Anthropic.Usage) {
    return {
      inputTokens: u.input_tokens + (u.cache_creation_input_tokens ?? 0),
      outputTokens: u.output_tokens,
      cachedTokens: u.cache_read_input_tokens ?? 0,
    };
  }
}
