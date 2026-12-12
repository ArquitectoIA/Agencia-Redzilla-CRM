import type { IdentifierType } from '../../../generated/prisma/client.js';
import type { WhatsAppWebhook } from './whatsapp-cloud.adapter.js';

/** Quién llama, en la misma forma que un mensaje entrante (el teléfono puede faltar si la persona usa nombre de usuario). */
export interface QuienLlama {
  identifiers: { type: IdentifierType; value: string; scope?: string }[];
  name?: string;
  username?: string;
}

/** Lo que Meta avisa de una llamada que entra (campo `calls` del webhook), ya normalizado. */
export type CallEvent =
  | {
      tipo: 'connect';
      accountId: string;
      channelId: string;
      callId: string;
      from: QuienLlama;
      timestamp: string;
      /** Oferta de audio (SDP) de Meta: el navegador arma la respuesta con ella. */
      sdpOffer: string;
    }
  | {
      tipo: 'terminate';
      accountId: string;
      channelId: string;
      callId: string;
      status: 'COMPLETED' | 'FAILED';
      /** Solo vienen si alguien contestó. */
      durationSec?: number;
      startedAt?: string;
      endedAt?: string;
      errorMessage?: string;
    };

const esObjeto = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const texto = (v: unknown): string | undefined => (typeof v === 'string' && v ? v : undefined);
const lista = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

/** Meta manda las horas como segundos Unix en texto; algo que no sea un número válido se descarta. */
function aFecha(v: unknown): string | undefined {
  const n = typeof v === 'string' || typeof v === 'number' ? Number(v) : NaN;
  if (!Number.isFinite(n) || n <= 0) return undefined;
  return new Date(n * 1000).toISOString();
}

/**
 * Llamadas de WhatsApp que entran. Solo las que inicia el cliente (`USER_INITIATED`): las que sale el negocio son de otra fase.
 * Nunca lanza: un aviso que no se entiende simplemente no produce evento.
 */
export function parseCalls(body: WhatsAppWebhook, resolveChannel: (phoneNumberId: string) => { accountId: string; channelId: string } | undefined): CallEvent[] {
  const eventos: CallEvent[] = [];
  const entradas = esObjeto(body) ? lista(body.entry) : [];
  for (const entry of entradas) {
    if (!esObjeto(entry)) continue;
    for (const change of lista(entry.changes)) {
      if (!esObjeto(change) || change.field !== 'calls' || !esObjeto(change.value)) continue;
      const value = change.value;
      const phoneNumberId = esObjeto(value.metadata) ? texto(value.metadata.phone_number_id) : undefined;
      const canal = phoneNumberId ? resolveChannel(phoneNumberId) : undefined;
      if (!canal) continue;
      const contactos = lista(value.contacts).filter(esObjeto);
      for (const call of lista(value.calls)) {
        if (!esObjeto(call) || call.direction !== 'USER_INITIATED') continue;
        const callId = texto(call.id);
        if (!callId) continue;
        if (call.event === 'connect') {
          const sdp = esObjeto(call.session) ? texto(call.session.sdp) : undefined;
          const timestamp = aFecha(call.timestamp);
          if (!sdp || !timestamp) continue;
          const telefono = texto(call.from);
          const usuarioId = texto(call.from_user_id);
          const contacto =
            contactos.find((c) => (!!telefono && c.wa_id === telefono) || (!!usuarioId && c.user_id === usuarioId)) ?? contactos[0];
          const perfil = contacto && esObjeto(contacto.profile) ? contacto.profile : undefined;
          const identifiers: QuienLlama['identifiers'] = [];
          if (telefono) identifiers.push({ type: 'PHONE', value: telefono });
          const bsuid = usuarioId ?? (contacto ? texto(contacto.user_id) : undefined);
          if (bsuid && texto(entry.id)) identifiers.push({ type: 'BSUID', value: bsuid, scope: texto(entry.id) });
          if (identifiers.length === 0) continue;
          const nombre = perfil ? texto(perfil.name) : undefined;
          const usuario = perfil ? texto(perfil.username) : undefined;
          eventos.push({
            tipo: 'connect',
            ...canal,
            callId,
            from: { identifiers, ...(nombre ? { name: nombre } : {}), ...(usuario ? { username: usuario } : {}) },
            timestamp,
            sdpOffer: sdp,
          });
        } else if (call.event === 'terminate') {
          const duracion = typeof call.duration === 'number' && Number.isFinite(call.duration) && call.duration > 0 ? Math.round(call.duration) : undefined;
          const inicio = duracion ? aFecha(call.start_time) : undefined;
          const fin = duracion ? aFecha(call.end_time) : undefined;
          const fallo = lista(call.errors).find(esObjeto);
          const mensaje = fallo ? texto(fallo.message) ?? texto(fallo.title) : undefined;
          eventos.push({
            tipo: 'terminate',
            ...canal,
            callId,
            status: String(call.status).toUpperCase() === 'FAILED' ? 'FAILED' : 'COMPLETED',
            ...(duracion ? { durationSec: duracion } : {}),
            ...(inicio ? { startedAt: inicio } : {}),
            ...(fin ? { endedAt: fin } : {}),
            ...(mensaje ? { errorMessage: mensaje.slice(0, 200) } : {}),
          });
        }
      }
    }
  }
  return eventos;
}

export type DiaDeLlamada = 'MONDAY' | 'TUESDAY' | 'WEDNESDAY' | 'THURSDAY' | 'FRIDAY' | 'SATURDAY' | 'SUNDAY';

/** Si el número recibe llamadas y en qué horario (horas en HHMM, un tramo por día). */
export interface AjustesLlamada {
  activo: boolean;
  zonaHoraria: string;
  dias: { dia: DiaDeLlamada; abre: string; cierra: string }[];
}
