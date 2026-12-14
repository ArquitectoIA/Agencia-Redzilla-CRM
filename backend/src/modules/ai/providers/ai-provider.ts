import type { z } from 'zod';

export interface AiChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface AiCallInput<T = unknown> {
  model: string;
  apiKey?: string;
  system: string;
  messages: AiChatMessage[];
  /** Si se envía, el proveedor devuelve JSON validado contra este esquema. */
  schema?: z.ZodType<T>;
  maxTokens: number;
  /** Pista para el proveedor simulado (qué tarea se pide). */
  task: string;
}

export interface AiCallResult<T = unknown> {
  text: string;
  data?: T;
  inputTokens: number;
  outputTokens: number;
  cachedTokens: number;
}

/** Contrato común para Anthropic, OpenAI, Gemini, OpenRouter y el simulador. */
export interface AiProvider {
  readonly name: string;
  /** ¿La plataforma tiene una llave propia para este proveedor? (los gratuitos por defecto solo entran si la hay) */
  hasPlatformKey?(): boolean;
  /** Llave de las variables del servidor, la última opción detrás de las del panel (D6). */
  serverKey?(): string | undefined;
  call<T>(input: AiCallInput<T>): Promise<AiCallResult<T>>;
}

export class AiProviderError extends Error {
  constructor(
    message: string,
    readonly provider: string,
    readonly retryable = true,
  ) {
    super(message);
  }
}

export const AI_PROVIDERS = Symbol('AI_PROVIDERS');

/** Modelos sugeridos en la UI por proveedor (la cuenta puede escribir otro). */
export const SUGGESTED_MODELS: Record<string, string[]> = {
  anthropic: ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5'],
  openai: [],
  groq: ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant'],
  gemini: ['gemini-2.0-flash', 'gemini-2.5-flash'],
  openrouter: ['nvidia/nemotron-3-ultra-550b-a55b:free', 'nvidia/nemotron-3.5-super-vl:free', 'nvidia/nemotron-3.5-lightning:free', 'google/gemma-4-31b-it:free'],
  mock: ['mock-small', 'mock-backup'],
};

export interface ProviderCatalogEntry {
  provider: string;
  label: string;
  /** Tiene un plan gratuito que la plataforma usa por defecto */
  free: boolean;
  /** El proveedor puede usar lo que se le envía para mejorar sus productos (típico del plan gratuito) */
  mayUseData: boolean;
  models: string[];
}

/** Proveedores que una cuenta puede poner en su cadena (el de prueba no se ofrece). */
export const PROVIDER_CATALOG: ProviderCatalogEntry[] = [
  { provider: 'groq', label: 'Groq', free: true, mayUseData: false, models: SUGGESTED_MODELS.groq },
  { provider: 'gemini', label: 'Google Gemini', free: true, mayUseData: true, models: SUGGESTED_MODELS.gemini },
  { provider: 'openrouter', label: 'OpenRouter (modelos gratuitos)', free: true, mayUseData: true, models: SUGGESTED_MODELS.openrouter },
  { provider: 'openai', label: 'OpenAI', free: false, mayUseData: false, models: SUGGESTED_MODELS.openai },
  { provider: 'anthropic', label: 'Anthropic (Claude)', free: false, mayUseData: false, models: SUGGESTED_MODELS.anthropic },
];
export const CATALOG_PROVIDER_IDS = PROVIDER_CATALOG.map((c) => c.provider) as [string, ...string[]];
