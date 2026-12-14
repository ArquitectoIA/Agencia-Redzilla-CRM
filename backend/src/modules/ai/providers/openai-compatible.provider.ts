import { Injectable } from '@nestjs/common';
import OpenAI from 'openai';
import { z } from 'zod';
import { env } from '../../../config/env.js';
import { AiProviderError, type AiCallInput, type AiCallResult, type AiProvider } from './ai-provider.js';
import { platformKeyStore } from './platform-key-store.js';

/**
 * OpenAI y proveedores con API compatible (Groq, Gemini, OpenRouter), usando el SDK de OpenAI.
 * Cada cuenta puede traer su llave; si no, se usa la llave de la plataforma cuando el servidor la tiene.
 */
abstract class OpenAiCompatibleProvider implements AiProvider {
  abstract readonly name: string;
  protected abstract readonly baseURL?: string;
  /** Llave de las variables del servidor (la última en el orden de uso). */
  protected serverEnvKey(): string | undefined {
    return undefined;
  }
  serverKey() {
    return this.serverEnvKey();
  }
  /** Llave de la plataforma: la del panel (principal, luego respaldo) y, si no hay, la del servidor. */
  protected platformKey(): string | undefined {
    return platformKeyStore.first(this.name) ?? this.serverEnvKey();
  }
  hasPlatformKey() {
    return !!this.platformKey();
  }
  private readonly clients = new Map<string, OpenAI>();

  private client(apiKey?: string) {
    const key = apiKey || this.platformKey();
    if (!key) throw new AiProviderError(`No hay llave configurada para ${this.name}`, this.name, false);
    let c = this.clients.get(key);
    if (!c) {
      c = new OpenAI({ apiKey: key, baseURL: this.baseURL, maxRetries: 1, timeout: 60_000 });
      this.clients.set(key, c);
    }
    return c;
  }

  async call<T>(input: AiCallInput<T>): Promise<AiCallResult<T>> {
    const client = this.client(input.apiKey);
    const system = input.schema
      ? `${input.system}\n\nResponde SOLO con un objeto JSON válido con esta forma (JSON Schema):\n${JSON.stringify(z.toJSONSchema(input.schema))}`
      : input.system;
    try {
      const response = await client.chat.completions.create({
        model: input.model,
        max_tokens: input.maxTokens,
        messages: [{ role: 'system', content: system }, ...input.messages],
        ...(input.schema ? { response_format: { type: 'json_object' as const } } : {}),
      });
      const text = response.choices[0]?.message?.content?.trim() ?? '';
      const usage = {
        inputTokens: response.usage?.prompt_tokens ?? 0,
        outputTokens: response.usage?.completion_tokens ?? 0,
        cachedTokens: response.usage?.prompt_tokens_details?.cached_tokens ?? 0,
      };
      if (!input.schema) return { text, ...usage };
      const parsed = input.schema.safeParse(JSON.parse(text));
      if (!parsed.success) throw new AiProviderError('El modelo devolvió JSON con otra forma', this.name);
      return { text, data: parsed.data, ...usage };
    } catch (err) {
      if (err instanceof AiProviderError) throw err;
      if (err instanceof OpenAI.AuthenticationError) throw new AiProviderError(`Llave de ${this.name} inválida`, this.name, false);
      if (err instanceof OpenAI.APIError) throw new AiProviderError(`${this.name} respondió ${err.status}: ${err.message}`, this.name);
      throw new AiProviderError((err as Error).message, this.name);
    }
  }
}

@Injectable()
export class OpenAiProvider extends OpenAiCompatibleProvider {
  readonly name = 'openai';
  protected readonly baseURL = undefined;
  protected serverEnvKey() {
    return env().OPENAI_API_KEY || undefined;
  }
}

@Injectable()
export class GeminiProvider extends OpenAiCompatibleProvider {
  readonly name = 'gemini';
  protected readonly baseURL = 'https://generativelanguage.googleapis.com/v1beta/openai/';
  protected serverEnvKey() {
    return env().GEMINI_API_KEY || undefined;
  }
}

@Injectable()
export class OpenRouterProvider extends OpenAiCompatibleProvider {
  readonly name = 'openrouter';
  protected readonly baseURL = 'https://openrouter.ai/api/v1';
  protected serverEnvKey() {
    return env().OPENROUTER_API_KEY || undefined;
  }
}

@Injectable()
export class GroqProvider extends OpenAiCompatibleProvider {
  readonly name = 'groq';
  protected readonly baseURL = 'https://api.groq.com/openai/v1';
  protected serverEnvKey() {
    return env().GROQ_API_KEY || undefined;
  }
}
