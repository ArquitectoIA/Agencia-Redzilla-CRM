import type { WhatsAppWebhook } from '../channels/adapters/whatsapp-cloud.adapter.js';

const esObjeto = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const lista = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

/** Solo letras minúsculas y guion bajo, corto: el tipo de mensaje de Meta sin nada que se pueda colar al registro. */
const limpiaTipo = (t: string) => t.toLowerCase().replace(/[^a-z_]/g, '').slice(0, 20) || 'otro';
const MAX_TIPOS = 10;

/**
 * Una línea para el registro del servidor con lo que llegó de Meta: cuántos mensajes y de qué tipo (p. ej. «video×1»).
 * Sirve para saber si Meta mandó algo cuando un cliente envía un archivo pesado. Solo tipos y cantidades: nunca teléfonos,
 * nombres ni ids. Un webhook solo de estados (enviado, entregado, leído) no deja línea: sería ruido. Nunca lanza.
 */
export function resumenDelWebhook(body: WhatsAppWebhook): string | null {
  const tipos = new Map<string, number>();
  for (const entry of esObjeto(body) ? lista(body.entry) : []) {
    if (!esObjeto(entry)) continue;
    for (const change of lista(entry.changes)) {
      if (!esObjeto(change) || !esObjeto(change.value)) continue;
      for (const msg of lista(change.value.messages)) {
        if (!esObjeto(msg) || typeof msg.type !== 'string') continue;
        const tipo = limpiaTipo(msg.type);
        tipos.set(tipo, (tipos.get(tipo) ?? 0) + 1);
      }
    }
  }
  if (tipos.size === 0) return null;
  const total = [...tipos.values()].reduce((a, b) => a + b, 0);
  const entradas = [...tipos.entries()];
  const detalle = entradas.slice(0, MAX_TIPOS).map(([t, n]) => `${t}×${n}`).join(', ');
  const resto = entradas.length - MAX_TIPOS;
  return `Meta mandó ${total} mensaje(s): ${detalle}${resto > 0 ? ` (+${resto} tipos más)` : ''}`;
}
