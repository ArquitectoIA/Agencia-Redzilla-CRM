import type { AvisoDeHistorial, PhoneMessage } from '../channel-adapter.js';
import type { WhatsAppWebhook } from './whatsapp-cloud.adapter.js';

/**
 * B2 · Coexistencia con la app WhatsApp Business del teléfono (solo lo oficial de Meta).
 *
 * Lee dos campos del webhook:
 * - `smb_message_echoes`: lo que la persona envía (o edita o borra) desde la app del teléfono. El contacto es el DESTINATARIO.
 * - `history`: el historial de hasta 180 días que Meta entrega una vez al conectar, en lotes que pueden llegar sin orden.
 */

type Canal = { accountId: string; channelId: string };
type Identificadores = PhoneMessage['contact']['identifiers'];
type Archivo = { id?: string; mime_type?: string; caption?: string; filename?: string };
type MensajeLibre = {
  id?: string;
  from?: string;
  from_user_id?: string;
  to?: string;
  to_user_id?: string;
  timestamp?: string | number;
  type?: string;
  text?: { body?: string };
  image?: Archivo;
  video?: Archivo;
  audio?: Archivo;
  document?: Archivo;
  sticker?: Archivo;
  edit?: { original_message_id?: string; message?: { type?: string; text?: { body?: string }; image?: Archivo; video?: Archivo; document?: Archivo } };
  revoke?: { original_message_id?: string };
  history_context?: { status?: string };
};
type Contacto = { wa_id?: string; user_id?: string; profile?: { name?: string; username?: string } };

const TIPOS: Record<string, PhoneMessage['type']> = { text: 'TEXT', image: 'IMAGE', video: 'VIDEO', audio: 'AUDIO', document: 'DOCUMENT', sticker: 'IMAGE' };
const ARCHIVOS = { image: 'IMAGE', sticker: 'IMAGE', video: 'VIDEO', audio: 'AUDIO', document: 'DOCUMENT' } as const;
const ESTADOS: Record<string, NonNullable<PhoneMessage['status']>> = { SENT: 'SENT', DELIVERED: 'DELIVERED', READ: 'READ', PLAYED: 'READ', ERROR: 'FAILED' };

const solo = (v: string | undefined) => (v ?? '').replace(/\D/g, '');

/** Fecha de Meta (segundos, como texto o número) a ISO. */
function fecha(t: string | number | undefined): string {
  const n = Number(t);
  return new Date((Number.isFinite(n) && n > 0 ? n : Date.now() / 1000) * 1000).toISOString();
}

/** Teléfono y BSUID del cliente. Sin ninguno de los dos no hay a quién asignar el mensaje. */
function identificadores(telefono: string | undefined, bsuid: string | undefined, scope: string): Identificadores {
  const ids: Identificadores = [];
  if (telefono) ids.push({ type: 'PHONE', value: telefono });
  if (bsuid) ids.push({ type: 'BSUID', value: bsuid, scope });
  return ids;
}

/** Texto, archivo y tipo de un mensaje de Meta (el eco y el historial comparten la forma). */
function contenido(m: MensajeLibre): Pick<PhoneMessage, 'type' | 'body' | 'payload' | 'media'> {
  const tipo = m.type ?? '';
  const mapeado = TIPOS[tipo];
  if (!mapeado) {
    // Contactos, ubicaciones, marcadores de archivos viejos…: se guarda que hubo algo, sin perderlo.
    return { type: 'UNSUPPORTED', payload: { kind: 'unsupported', originalType: tipo || 'desconocido' } };
  }
  const clave = tipo as keyof typeof ARCHIVOS;
  const archivo = clave in ARCHIVOS ? (m[clave] as Archivo | undefined) : undefined;
  const media = archivo?.id ? { kind: ARCHIVOS[clave], providerMediaId: archivo.id, mimeType: archivo.mime_type ?? 'application/octet-stream', ...(archivo.filename ? { fileName: archivo.filename } : {}) } : undefined;
  return {
    type: mapeado,
    body: m.text?.body ?? archivo?.caption,
    ...(tipo === 'sticker' ? { payload: { kind: 'sticker' } } : {}),
    ...(media ? { media } : {}),
  };
}

export function parseCoexistence(
  body: WhatsAppWebhook,
  resolveChannel: (phoneNumberId: string) => Canal | undefined,
): { messages: PhoneMessage[]; historia: AvisoDeHistorial[] } {
  const messages: PhoneMessage[] = [];
  const historia: AvisoDeHistorial[] = [];
  for (const entry of body.entry ?? []) {
    for (const change of entry.changes ?? []) {
      const value = change.value;
      const phoneNumberId = value?.metadata?.phone_number_id;
      if (!value || !phoneNumberId) continue;
      if (change.field !== 'smb_message_echoes' && change.field !== 'history') continue;
      const canal = resolveChannel(phoneNumberId);
      if (!canal) continue;

      if (change.field === 'smb_message_echoes') {
        const contactos = (value.contacts ?? []) as Contacto[];
        for (const echo of (value.message_echoes ?? []) as MensajeLibre[]) {
          if (!echo.id) continue;
          // El destinatario es el cliente. `from` es el número del negocio: nunca se usa para ubicar el chat.
          const identifiers = identificadores(solo(echo.to) || undefined, echo.to_user_id, entry.id);
          if (identifiers.length === 0) continue;
          const ficha = contactos.find((c) => (!!echo.to_user_id && c.user_id === echo.to_user_id) || (!!echo.to && c.wa_id === echo.to));
          const base = { ...canal, externalMessageId: echo.id, contact: { identifiers, ...(ficha?.profile?.name ? { name: ficha.profile.name } : {}), ...(ficha?.profile?.username ? { username: ficha.profile.username } : {}) }, direction: 'OUTBOUND' as const, timestamp: fecha(echo.timestamp), imported: false };
          if (echo.type === 'edit' && echo.edit?.original_message_id) {
            const nuevo = echo.edit.message;
            const texto = nuevo?.text?.body ?? nuevo?.image?.caption ?? nuevo?.video?.caption ?? nuevo?.document?.caption;
            messages.push({ ...base, type: 'TEXT', edit: { originalExternalId: echo.edit.original_message_id, ...(texto !== undefined ? { body: texto } : {}) } });
          } else if (echo.type === 'revoke' && echo.revoke?.original_message_id) {
            messages.push({ ...base, type: 'TEXT', revoke: { originalExternalId: echo.revoke.original_message_id } });
          } else {
            messages.push({ ...base, ...contenido(echo) });
          }
        }
        continue;
      }

      // Historial. Una variante sin `entry` completa trae solo el rechazo del negocio (error 2593109).
      for (const lote of (value.history ?? []) as {
        metadata?: { progress?: number };
        errors?: { code?: number }[];
        threads?: { id?: string; context?: { wa_id?: string; user_id?: string; username?: string }; messages?: MensajeLibre[] }[];
      }[]) {
        if (lote.errors?.some((e) => e.code === 2593109)) {
          historia.push({ ...canal, tipo: 'no_compartido' });
          continue;
        }
        if (typeof lote.metadata?.progress === 'number') historia.push({ ...canal, tipo: 'avance', progreso: lote.metadata.progress });
        for (const hilo of lote.threads ?? []) {
          const telefono = solo(hilo.context?.wa_id ?? hilo.id) || undefined;
          const bsuid = hilo.context?.user_id;
          const identifiers = identificadores(telefono, bsuid, entry.id);
          // Sin saber quién es el cliente no hay a qué chat llevar los mensajes: se salta el hilo, no el lote entero.
          if (identifiers.length === 0) continue;
          for (const m of hilo.messages ?? []) {
            if (!m.id) continue;
            // Meta pone en `from` al negocio o al cliente: es del cliente si coincide con el teléfono o el BSUID del hilo.
            const delCliente = (!!m.from && !!telefono && solo(m.from) === telefono) || (!!m.from_user_id && !!bsuid && m.from_user_id === bsuid);
            const estado = ESTADOS[(m.history_context?.status ?? '').toUpperCase()];
            messages.push({
              ...canal,
              externalMessageId: m.id,
              contact: { identifiers, ...(hilo.context?.username ? { username: hilo.context.username } : {}) },
              direction: delCliente ? 'INBOUND' : 'OUTBOUND',
              ...contenido(m),
              ...(!delCliente && estado ? { status: estado } : {}),
              timestamp: fecha(m.timestamp),
              imported: true,
            });
          }
        }
      }
    }
  }
  return { messages, historia };
}
