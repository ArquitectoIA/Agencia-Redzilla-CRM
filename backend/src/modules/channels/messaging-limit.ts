import { Injectable } from '@nestjs/common';
import { ChannelsService } from './channels.service.js';

/** R45: un techo, aunque Meta permita más (el límite de Meta es del negocio y no sabemos cuánto lleva gastado). */
export const MAX_RECIPIENT_CAP = 10_000;
/** Tope cuando no se puede leer el límite de Meta (sin credenciales, error, tiempo agotado o un valor que no conocemos). */
export const DEFAULT_RECIPIENT_CAP = 5_000;
/** Cuánto se guarda lo leído de Meta por cuenta y canal. */
export const MESSAGING_LIMIT_CACHE_MS = 10 * 60_000;
/** Si la lectura falló no se guarda tanto: se reintenta pronto. */
const FAILED_READ_CACHE_MS = 60_000;

/**
 * Niveles de `whatsapp_business_manager_messaging_limit` y su tope. NOMBRES SIN VERIFICAR salvo `TIER_250` (la documentación de
 * Meta, leída el 2026-12-05, lista los niveles 250, 2 000, 10 000, 100 000 e ilimitado y el campo en el nodo del número, pero
 * solo muestra `TIER_250` como valor; los demás nombres —incluidos `TIER_50` y `TIER_1K`/`TIER_1000`— se aceptan con las
 * variantes más probables). Cualquier otro valor da el tope por defecto.
 */
const TIERS: Record<string, number> = {
  TIER_50: 50,
  TIER_250: 250,
  TIER_1K: 1_000,
  TIER_1000: 1_000,
  TIER_2K: 2_000,
  TIER_2000: 2_000,
  TIER_10K: 10_000,
  TIER_100K: 100_000,
  TIER_UNLIMITED: Number.POSITIVE_INFINITY,
};

/** El tope de destinatarios que corresponde a ese nivel (el máximo manda); lo desconocido, el valor por defecto. */
export function recipientCapFromTier(raw: unknown): number {
  if (typeof raw !== 'string') return DEFAULT_RECIPIENT_CAP;
  const limit = TIERS[raw.trim().toUpperCase()];
  return limit === undefined ? DEFAULT_RECIPIENT_CAP : Math.min(limit, MAX_RECIPIENT_CAP);
}

/**
 * Tope de destinatarios por difusión de un canal (R45). Se lee del número conectado y se guarda en memoria 10 minutos por
 * cuenta y canal: la llave lleva las dos cosas y el canal siempre se busca con la cuenta, así que el dato de una cuenta jamás
 * sirve a otra. Nunca lanza: un fallo de Meta no puede impedir enviar. No registra el token ni la respuesta.
 */
@Injectable()
export class MessagingLimitService {
  private readonly cache = new Map<string, { cap: number; until: number }>();
  /** El último tope bueno leído de Meta por cuenta y canal; no caduca: si Meta falla, vale más que el valor por defecto. */
  private readonly lastGood = new Map<string, number>();
  private readonly inFlight = new Map<string, Promise<number>>();
  /** El reloj (las pruebas lo mueven). */
  now: () => number = () => Date.now();

  constructor(private readonly channels: ChannelsService) {}

  async recipientCap(accountId: string, channelId: string): Promise<number> {
    const key = `${accountId}\u0000${channelId}`;
    const hit = this.cache.get(key);
    if (hit && hit.until > this.now()) return hit.cap;
    const pending = this.inFlight.get(key);
    if (pending) return pending;
    const read = this.read(accountId, channelId, key).finally(() => this.inFlight.delete(key));
    this.inFlight.set(key, read);
    return read;
  }

  private async read(accountId: string, channelId: string, key: string): Promise<number> {
    let raw: string | undefined;
    try {
      const channel = await this.channels.findById(accountId, channelId); // con la cuenta: un canal ajeno no existe
      if (!channel) return DEFAULT_RECIPIENT_CAP;
      raw = await this.channels.messagingLimit(channel);
    } catch {
      raw = undefined;
    }
    const known = typeof raw === 'string' && TIERS[raw.trim().toUpperCase()] !== undefined;
    // Sin lectura (error, tiempo agotado, sin dato): el último valor bueno de esta cuenta y canal, aunque haya caducado; los 5 000
    // solo si nunca hubo una lectura buena.
    const cap = raw === undefined ? (this.lastGood.get(key) ?? DEFAULT_RECIPIENT_CAP) : recipientCapFromTier(raw);
    if (known) this.lastGood.set(key, cap);
    if (this.cache.size > 1_000) for (const [k, v] of this.cache) if (v.until <= this.now()) this.cache.delete(k);
    this.cache.set(key, { cap, until: this.now() + (raw === undefined ? FAILED_READ_CACHE_MS : MESSAGING_LIMIT_CACHE_MS) });
    return cap;
  }
}
