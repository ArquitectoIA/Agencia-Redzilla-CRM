/**
 * Costo estimado de una difusión (spec difusiones D19, D20): destinatarios por la tarifa de su país y categoría.
 * Quien no tiene tarifa cargada no suma y se cuenta aparte, para avisarlo en vez de mostrar un total engañoso.
 */

export type RateCategory = 'MARKETING' | 'UTILITY' | 'AUTHENTICATION';

export type Rate = {
  /** País del destinatario, ISO 3166-1 alfa-2. */
  countryCode: string;
  category: RateCategory;
  /** Precio por mensaje; admite el decimal de la base de datos. */
  price: number | string | { toString(): string };
  currency: string;
};

export type CostEstimate = { total: number; currency: string; withoutRate: number };

/** Las tarifas de Meta se cargan en dólares; una tarifa en otra moneda no se suma. */
const CURRENCY = 'USD';
/** Las tarifas tienen hasta seis decimales: se suma en millonésimas para no arrastrar errores de decimales. */
const MICROS = 1_000_000;

const key = (countryCode: string, category: RateCategory) => `${countryCode.toUpperCase()}|${category}`;

/** Recibe las tarifas ya vigentes (ver `currentRates`). */
export function costFor(recipients: { countryCode?: string | null }[], category: RateCategory, rates: Rate[]): CostEstimate {
  const micros = new Map<string, number>();
  for (const rate of rates) {
    const text = String(rate.price).trim();
    // Solo un decimal corriente: vacío, letras u otras notaciones no son un precio.
    const value = /^\d+(\.\d+)?$/.test(text) ? Math.round(Number(text) * MICROS) : Number.NaN;
    if (rate.currency === CURRENCY && Number.isFinite(value) && value >= 0) micros.set(key(rate.countryCode, rate.category), value);
  }
  let total = 0;
  let withoutRate = 0;
  for (const recipient of recipients) {
    const price = recipient.countryCode ? micros.get(key(recipient.countryCode, category)) : undefined;
    if (price === undefined) withoutRate++;
    else total += price;
  }
  return { total: total / MICROS, currency: CURRENCY, withoutRate };
}

/** De cada país y categoría, la tarifa más reciente que ya rige en esa fecha. */
export function currentRates<T extends Rate & { effectiveFrom: Date }>(rates: T[], at: Date): T[] {
  const latest = new Map<string, T>();
  for (const rate of rates) {
    if (rate.effectiveFrom.getTime() > at.getTime()) continue;
    const k = key(rate.countryCode, rate.category);
    const seen = latest.get(k);
    if (!seen || rate.effectiveFrom.getTime() > seen.effectiveFrom.getTime()) latest.set(k, rate);
  }
  return [...latest.values()];
}
