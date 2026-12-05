import { Logger } from '@nestjs/common';
import { env } from '../../../config/env.js';
import type { RemoteFile, TemplateDefinition } from '../channel-adapter.js';

/** Llamadas a Meta para gestionar plantillas: crear, editar, borrar y subir archivos. Los errores salen en español y sin el token. */
export interface MetaCredentials {
  accessToken: string;
  wabaId?: string;
}

interface MetaError {
  message?: string;
  code?: number;
  error_subcode?: number;
  error_user_title?: string;
  error_user_msg?: string;
  error_data?: { details?: string };
}

const logger = new Logger('WhatsAppTemplateApi');
const graph = (path: string) => `https://graph.facebook.com/${env().META_GRAPH_VERSION}/${path}`;

/** Texto libre de Meta: se tapa el token, se deja en una línea y se acota. */
export function cleanMetaText(text: string, token: string) {
  return text.replaceAll(token, '***').replace(/\s+/g, ' ').trim().slice(0, 500);
}

/** La explicación de Meta completa: el motivo corto («Invalid parameter») casi nunca dice qué falló. */
export function metaErrorMessage(prefix: string, status: number, error: MetaError | undefined, token: string) {
  if (error?.code === 190) return 'Meta rechazó el token de acceso del canal (vencido o inválido).';
  if (error?.code === 10 || error?.code === 200) return 'El token del canal no tiene permiso para gestionar plantillas en esta cuenta de WhatsApp.';
  const detail = [...new Set([error?.message, error?.error_user_title, error?.error_user_msg, error?.error_data?.details].filter(Boolean))].join(' · ');
  const code = [error?.code, error?.error_subcode].filter(Boolean).join('/');
  return cleanMetaText(`${prefix}: ${detail || `respondió ${status}`}${code ? ` (código ${code})` : ''}`, token);
}

/**
 * Un fallo ya redactado para mostrarse a la persona: en español y sin el token. `status` es el código HTTP de la respuesta de
 * Meta; sin él, Meta no llegó a responder (red, tiempo agotado): un fallo pasajero.
 */
export class MetaApiError extends Error {
  constructor(message: string, readonly status?: number) {
    super(message);
    this.name = 'MetaApiError';
  }
}

/** Una llamada a Meta. Devuelve el cuerpo ya leído o lanza el motivo, sin el token. */
async function call<T>(creds: MetaCredentials, prefix: string, url: string, init: Omit<RequestInit, 'headers'> & { headers?: Record<string, string>; timeoutMs?: number; scheme?: 'Bearer' | 'OAuth' } = {}): Promise<T> {
  const { timeoutMs = 20_000, scheme = 'Bearer', headers, ...rest } = init;
  const res = await fetch(url, { ...rest, headers: { ...headers, authorization: `${scheme} ${creds.accessToken}` }, signal: AbortSignal.timeout(timeoutMs) }).catch(() => {
    // El error original puede repetir la cabecera con el token: no se guarda ni se muestra.
    throw new MetaApiError('Meta no respondió. Inténtalo de nuevo en unos minutos.');
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: MetaError };
  if (!res.ok || data.error) {
    const message = metaErrorMessage(prefix, res.status, data.error, creds.accessToken);
    const code = [data.error?.code, data.error?.error_subcode].filter(Boolean).join('/') || '-';
    logger.warn(`${prefix} (HTTP ${res.status}, código ${code}). ${message}`);
    throw new MetaApiError(message, res.status);
  }
  return data;
}

const json = (body: unknown) => ({ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

/** Los identificadores de Meta son números: nada más entra en una dirección. */
function numericId(value: string | undefined, what: string) {
  if (!value || !/^\d{1,32}$/.test(value)) throw new MetaApiError(`Falta ${what} o no es válido`);
  return value;
}

export async function createTemplate(creds: MetaCredentials, definition: TemplateDefinition & { name: string; language: string }) {
  const waba = numericId(creds.wabaId, 'el ID de la cuenta de mensajes del canal');
  const data = await call<{ id?: string; status?: string; category?: string }>(
    creds,
    'Meta no creó la plantilla',
    graph(`${waba}/message_templates`),
    json({ name: definition.name, language: definition.language, category: definition.category, parameter_format: 'POSITIONAL', components: definition.components }),
  );
  if (!data.id) throw new MetaApiError('Meta no devolvió el identificador de la plantilla. Pulsa «Actualizar plantillas» para comprobar si se creó.');
  return { id: String(data.id), status: (data.status ?? 'PENDING').toUpperCase(), category: (data.category ?? definition.category).toUpperCase() };
}

export async function editTemplate(creds: MetaCredentials, metaId: string, definition: { components: unknown[]; category?: string }) {
  await call(creds, 'Meta no aceptó los cambios', graph(numericId(metaId, 'el identificador de la plantilla en Meta')), json({ components: definition.components, ...(definition.category ? { category: definition.category } : {}) }));
}

/** Borra solo esa plantilla (ese idioma): por identificador y nombre. */
export async function deleteTemplate(creds: MetaCredentials, metaId: string, name: string) {
  const url = new URL(graph(`${numericId(creds.wabaId, 'el ID de la cuenta de mensajes del canal')}/message_templates`));
  url.searchParams.set('hsm_id', numericId(metaId, 'el identificador de la plantilla en Meta'));
  url.searchParams.set('name', name);
  await call(creds, 'Meta no borró la plantilla', url.toString(), { method: 'DELETE' });
}

/** El motivo de rechazo de una plantilla. Es un dato de apoyo: si Meta no lo da, no pasa nada. */
export async function templateRejection(creds: MetaCredentials, metaId: string): Promise<string | undefined> {
  try {
    const data = await call<{ rejected_reason?: string }>(creds, 'Meta no dio el motivo del rechazo', `${graph(numericId(metaId, 'el identificador'))}?fields=rejected_reason`);
    const reason = data.rejected_reason?.toUpperCase();
    return reason && reason !== 'NONE' ? reason : undefined;
  } catch {
    return undefined;
  }
}

/** La app de Meta dueña del token: la carga de muestras se hace a su nombre. */
async function appId(creds: MetaCredentials) {
  const configured = env().META_APP_ID;
  if (configured) return configured;
  const data = await call<{ id?: string }>(creds, 'Meta no dijo a qué app pertenece el token', graph('app'));
  return numericId(data.id, 'el identificador de la app de Meta');
}

/**
 * Sube el archivo de muestra del encabezado (carga reanudable de Meta) y devuelve el identificador que se le pasa al
 * crear o editar la plantilla.
 */
export async function uploadTemplateSample(creds: MetaCredentials, file: RemoteFile): Promise<string> {
  const prefix = 'Meta no recibió el archivo de muestra';
  const session = new URL(graph(`${await appId(creds)}/uploads`));
  session.searchParams.set('file_name', file.fileName);
  session.searchParams.set('file_length', String(file.data.byteLength));
  session.searchParams.set('file_type', file.mimeType);
  const { id } = await call<{ id?: string }>(creds, prefix, session.toString(), { method: 'POST', scheme: 'OAuth' });
  // El identificador de la sesión entra en la dirección: solo se acepta con la forma que Meta documenta.
  if (!id || !/^upload:[A-Za-z0-9_\-=?&.%:]+$/.test(id)) throw new MetaApiError(`${prefix}: la respuesta no trae una sesión de carga válida`);
  const { h } = await call<{ h?: string }>(creds, prefix, graph(id), { method: 'POST', scheme: 'OAuth', headers: { file_offset: '0' }, body: file.data as BodyInit, timeoutMs: 120_000 });
  if (!h) throw new MetaApiError(`${prefix}: la respuesta no trae el identificador del archivo`);
  return h;
}

/**
 * El tipo con el que se entrega el archivo a Meta. Meta no admite `text/csv` entre sus tipos de documento y lo trata como texto
 * plano (al cliente le llega como «.txt»). Un CSV se entrega con el tipo de las hojas de cálculo, que Meta sí admite; el nombre
 * conserva su «.csv» y el archivo no cambia, así que se abre en Excel y similares.
 */
export const tipoParaMeta = (mimeType: string) => (mimeType.split(';')[0]!.trim().toLowerCase() === 'text/csv' ? 'application/vnd.ms-excel' : mimeType);

/** Entrega un archivo a WhatsApp por un número y devuelve su id, que se usa al enviar (Meta lo conserva unos 30 días). */
export async function uploadMedia(creds: MetaCredentials, phoneNumberId: string, file: RemoteFile): Promise<string> {
  const tipo = tipoParaMeta(file.mimeType);
  const form = new FormData();
  form.set('messaging_product', 'whatsapp');
  form.set('type', tipo);
  form.set('file', new Blob([file.data as BlobPart], { type: tipo }), file.fileName);
  const data = await call<{ id?: string }>(creds, 'WhatsApp no recibió el archivo', graph(`${encodeURIComponent(phoneNumberId)}/media`), { method: 'POST', body: form, timeoutMs: 120_000 });
  if (!data.id) throw new MetaApiError('WhatsApp no recibió el archivo: la respuesta no trae su identificador');
  return String(data.id);
}

/**
 * Límite de mensajes del negocio que informa Meta para el número (`whatsapp_business_manager_messaging_limit`), como texto
 * (p. ej. `TIER_250`). Un dato de apoyo para el tope de una difusión: NUNCA lanza (sin credenciales, error de Meta, red,
 * tiempo agotado o respuesta rara devuelven `undefined`) y no registra ni el token ni la respuesta.
 */
export async function messagingLimit(creds: MetaCredentials, phoneNumberId: string): Promise<string | undefined> {
  try {
    // Como en las demás llamadas: un id que no sea numérico (p. ej. `..`) no llega a la dirección.
    const url = new URL(graph(numericId(phoneNumberId, 'el identificador del número')));
    url.searchParams.set('fields', 'whatsapp_business_manager_messaging_limit');
    const res = await fetch(url.toString(), { headers: { authorization: `Bearer ${creds.accessToken}` }, signal: AbortSignal.timeout(5_000) });
    if (!res.ok) return undefined;
    const data = (await res.json()) as { whatsapp_business_manager_messaging_limit?: unknown };
    const value = data.whatsapp_business_manager_messaging_limit;
    return typeof value === 'string' ? value : undefined;
  } catch {
    return undefined;
  }
}
