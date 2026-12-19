import type { WhatsAppWebhook } from '../channels/adapters/whatsapp-cloud.adapter.js';

const MAX = 200;
/** Tope de avisos por petición: un cuerpo enorme no puede llenar el registro. */
const MAX_AVISOS = 20;
const TIPOS_CON_ARCHIVO = new Set(['image', 'audio', 'video', 'document', 'sticker']);

const esObjeto = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const lista = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

/**
 * Texto de Meta apto para el registro: una sola línea, recortado, sin caracteres de control y con los números largos
 * y los ids (teléfonos, ids de mensaje o de archivo) tapados. Lo que no sea texto o número se ignora.
 */
const recorta = (t: unknown): string => {
  if (typeof t !== 'string' && typeof t !== 'number') return '';
  return String(t)
    .replace(/\p{Cc}+/gu, ' ')
    .replace(/\d{7,}/g, '[número]')
    .replace(/wamid\.[A-Za-z0-9+/_=-]+/g, '[id]')
    .replace(/[A-Za-z0-9+/_=-]{24,}/g, '[id]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX);
};

const describeFallo = (e: unknown): string => {
  if (!esObjeto(e)) return '';
  const detalles = esObjeto(e.error_data) ? e.error_data.details : undefined;
  return [typeof e.code === 'number' ? `código ${e.code}` : '', recorta(e.title), recorta(e.message), recorta(detalles)].filter(Boolean).join(' · ');
};

/**
 * Lo que Meta manda y que NO acaba en un mensaje normal del chat: errores de nivel superior, mensajes «no soportados»,
 * archivos sin id, cambios de un número sin canal u otro tipo de aviso. Sirve para ver en el registro del servidor por qué
 * algo (p. ej. un video pesado) no llega. Solo texto de aviso: nunca teléfonos, nombres ni ids. Nunca lanza.
 */
export function avisosDeMeta(body: WhatsAppWebhook, canalConocido: (phoneNumberId: string) => boolean): string[] {
  const avisos: string[] = [];
  const anota = (texto: string) => {
    if (avisos.length < MAX_AVISOS) avisos.push(texto);
  };
  const entradas = esObjeto(body) ? lista(body.entry) : [];
  for (const entry of entradas) {
    if (!esObjeto(entry)) continue;
    for (const change of lista(entry.changes)) {
      if (!esObjeto(change)) continue;
      const campo = typeof change.field === 'string' ? change.field.replace(/[^a-z_]/g, '').slice(0, 60) : '';
      if (campo && campo !== 'messages' && campo !== 'calls' && campo !== 'smb_message_echoes' && campo !== 'history') anota(`Aviso de Meta de otro tipo (campo ${campo})`);
      const value = change.value;
      if (!esObjeto(value)) continue;
      const phoneNumberId = esObjeto(value.metadata) ? value.metadata.phone_number_id : undefined;
      if (typeof phoneNumberId === 'string' && phoneNumberId && !canalConocido(phoneNumberId)) {
        anota('Meta mandó un cambio de un número que no está conectado como canal: se descarta');
        continue;
      }
      for (const e of lista(value.errors)) anota(`Meta avisó de un error: ${describeFallo(e) || 'sin detalle'}`);
      for (const msg of lista(value.messages)) {
        if (!esObjeto(msg) || typeof msg.type !== 'string') continue;
        if (msg.type === 'unsupported') {
          const detalle = describeFallo(lista(msg.errors)[0]);
          anota(`Mensaje «no soportado»${detalle ? `: ${detalle}` : ''}`);
          continue;
        }
        if (TIPOS_CON_ARCHIVO.has(msg.type)) {
          const archivo = msg[msg.type];
          if (!esObjeto(archivo) || typeof archivo.id !== 'string' || !archivo.id) anota(`Llegó un ${msg.type} sin archivo descargable`);
        }
      }
    }
  }
  return avisos;
}
