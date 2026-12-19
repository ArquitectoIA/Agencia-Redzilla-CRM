import { Injectable, Logger } from '@nestjs/common';
import type { ChannelConnection, IdentifierType } from '../../../generated/prisma/client.js';
import { CryptoService } from '../../../infrastructure/crypto/crypto.service.js';
import { env } from '../../../config/env.js';
import { ChannelSendError, codigoDeError } from '../channel-adapter.js';
import type { ChannelAdapter, InboundMessage, MessageStatusUpdate, OutboundMessage, OutboundTarget, RemoteFile, RemoteTemplate, SendResult, TemplateDefinition } from '../channel-adapter.js';
import * as templateApi from './whatsapp-template-api.js';
import { parseCalls, type AjustesLlamada, type CallEvent, type DiaDeLlamada } from './whatsapp-llamadas.js';

/**
 * Lo máximo que se descarga de Meta para mostrarlo: 100 MB, que es también lo máximo que Meta entrega a una app.
 * Un video de un cliente puede pesar bastante más de los 16 MB que WhatsApp admite al enviar. Lo que pasa de 100 MB
 * ni siquiera llega: Meta no avisa.
 */
export const MAX_ARCHIVO_BYTES = 100 * 1024 * 1024;
/** Tiempo para bajar el archivo entero. Un video grande no cabe en los 30 s que bastan para una foto. */
const MAX_DESCARGA_MS = 120_000;

/**
 * Lee el cuerpo por trozos y corta en cuanto pasa del tope. Así un archivo que no declara su tamaño (o lo declara mal)
 * no se baja entero a la memoria antes de rechazarlo.
 */
async function leerConTope(res: Response, demasiadoGrande: () => Error): Promise<Uint8Array> {
  if (!res.body) {
    const todo = new Uint8Array(await res.arrayBuffer());
    if (todo.byteLength > MAX_ARCHIVO_BYTES) throw demasiadoGrande();
    return todo;
  }
  const reader = res.body.getReader();
  const trozos: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_ARCHIVO_BYTES) throw demasiadoGrande();
      trozos.push(value);
    }
  } catch (err) {
    await reader.cancel().catch(() => undefined);
    throw err;
  }
  const data = new Uint8Array(total);
  let pos = 0;
  for (const t of trozos) {
    data.set(t, pos);
    pos += t.byteLength;
  }
  return data;
}

interface WhatsAppCredentials {
  accessToken: string;
  wabaId?: string;
}

const MAX_TEMPLATE_PAGES = 50;

interface TemplatesPage {
  data?: { id?: string; name: string; language: string; status: string; category: string; components?: unknown[]; parameter_format?: string }[];
  paging?: { cursors?: { after?: string }; next?: string };
  error?: MetaError;
}

interface MetaError {
  message?: string;
  code?: number;
  error_subcode?: number;
  error_user_title?: string;
  error_user_msg?: string;
  error_data?: { details?: string };
}

/**
 * El motivo de un envío rechazado, completo: el motivo corto de Meta («Media upload error») casi nunca dice qué falló; la explicación
 * viene en `error_user_msg` y `error_data.details`. Va en una línea, con el código y sin el token, y acotado para que quepa en el mensaje fallido.
 */
export function motivoDeRechazo(status: number, error: MetaError | undefined, token: string): string {
  const limpiar = (texto: string) => (token ? texto.replaceAll(token, '***') : texto).replace(/\s+/g, ' ').trim();
  const partes = [error?.message, error?.error_user_title, error?.error_user_msg, error?.error_data?.details].filter((p): p is string => typeof p === 'string' && p.trim() !== '').map(limpiar);
  const detalle = [...new Set(partes)].join(' · ').slice(0, 440);
  const codigo = [error?.code, error?.error_subcode].filter(Boolean).join('/');
  return detalle ? `${detalle}${codigo ? ` (código ${codigo})` : ''}` : `WhatsApp respondió ${status}`;
}

function templatesError(status: number, error: TemplatesPage['error']) {
  if (error?.code === 190) return 'Meta rechazó el token de acceso del canal (vencido o inválido).';
  if (error?.code === 10 || error?.code === 200) return 'El token del canal no tiene permiso sobre esta cuenta de WhatsApp.';
  // El motivo corto de Meta («Invalid parameter») no dice qué falló: la explicación viene en los otros campos.
  const detail = [...new Set([error?.message, error?.error_user_title, error?.error_user_msg, error?.error_data?.details].filter(Boolean))].join(' · ');
  const code = [error?.code, error?.error_subcode].filter(Boolean).join('/');
  return `Meta no entregó las plantillas: ${detail || `respondió ${status}`}${code ? ` (código ${code})` : ''}`;
}

/**
 * WhatsApp Business Cloud API oficial (sin coexistencia, sin Baileys).
 * Envía texto dentro de la ventana de 24 h y plantillas fuera de ella.
 */
@Injectable()
export class WhatsAppCloudAdapter implements ChannelAdapter {
  readonly type = 'WHATSAPP' as const;
  readonly hasServiceWindow = true;
  readonly canReact = true;
  readonly recipientIdentifier: IdentifierType[] = ['PHONE', 'BSUID'];
  private readonly logger = new Logger(WhatsAppCloudAdapter.name);

  constructor(private readonly crypto: CryptoService) {}

  async send(channel: ChannelConnection, target: OutboundTarget, message: OutboundMessage): Promise<SendResult> {
    if (!channel.credentials) throw new Error('El número no tiene token de acceso configurado');
    const creds = JSON.parse(this.crypto.decrypt(channel.credentials)) as WhatsAppCredentials;
    const payload = WhatsAppCloudAdapter.buildPayload(target.recipient, message, target.recipientType);

    const res = await fetch(`https://graph.facebook.com/${env().META_GRAPH_VERSION}/${channel.externalId}/messages`, {
      method: 'POST',
      headers: { authorization: `Bearer ${creds.accessToken}`, 'content-type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(15_000),
    }).catch(() => {
      // El error original puede repetir la cabecera con el token: no se guarda ni se muestra.
      throw new Error('No se pudo contactar a WhatsApp. Inténtalo de nuevo en unos minutos.');
    });
    const data = (await res.json().catch(() => ({}))) as { messages?: { id: string }[]; error?: MetaError };
    if (!res.ok || !data.messages?.[0]?.id) {
      const reason = motivoDeRechazo(res.status, data.error, creds.accessToken);
      this.logger.warn(`WhatsApp rechazó el envío de ${message.type} (HTTP ${res.status}): ${reason}`);
      throw new ChannelSendError(reason, codigoDeError(data.error?.code));
    }
    return { externalId: data.messages[0].id };
  }

  /**
   * Bloquea o desbloquea a un número en WhatsApp (API «Block Users»). Meta solo deja bloquear a quien escribió al negocio
   * en las últimas 24 h; en otro caso responde con error y se explica con palabras claras.
   */
  async blockContact(channel: ChannelConnection, recipient: string, blocked: boolean): Promise<void> {
    if (!channel.credentials) throw new Error('El número no tiene token de acceso configurado');
    const creds = JSON.parse(this.crypto.decrypt(channel.credentials)) as WhatsAppCredentials;
    const res = await fetch(`https://graph.facebook.com/${env().META_GRAPH_VERSION}/${channel.externalId}/block_users`, {
      method: blocked ? 'POST' : 'DELETE',
      headers: { authorization: `Bearer ${creds.accessToken}`, 'content-type': 'application/json' },
      body: JSON.stringify({ messaging_product: 'whatsapp', block_users: [{ user: recipient }] }),
      signal: AbortSignal.timeout(15_000),
    }).catch(() => {
      throw new Error('No se pudo contactar a WhatsApp.');
    });
    const data = (await res.json().catch(() => ({}))) as { block_users?: { added_users?: unknown[]; removed_users?: unknown[]; failed_users?: { errors?: { message?: string }[] }[] }; error?: MetaError };
    const failed = data.block_users?.failed_users?.[0];
    if (res.ok && !failed) return;
    const code = data.error?.code;
    const detail = (failed?.errors?.[0]?.message ?? data.error?.error_user_msg ?? data.error?.message ?? `WhatsApp respondió ${res.status}`).replaceAll(creds.accessToken, '***').replace(/\s+/g, ' ').slice(0, 200);
    this.logger.warn(`WhatsApp no bloqueó al contacto (HTTP ${res.status}, código ${code ?? '-'}): ${detail}`);
    if (code === 190) throw new Error('WhatsApp rechazó el token de acceso del canal.');
    throw new Error(blocked ? `WhatsApp no dejó bloquearlo (suele pasar si no escribió en las últimas 24 h): ${detail}` : `WhatsApp no lo desbloqueó: ${detail}`);
  }

  /** Contestar en dos pasos: primero se manda la respuesta de audio (pre_accept)… */
  responderLlamada(channel: ChannelConnection, callId: string, sdp: string): Promise<void> {
    return this.accionDeLlamada(channel, callId, 'pre_accept', sdp);
  }

  /** …y cuando el audio del navegador ya está conectado se confirma (accept) con el MISMO audio (SDP). */
  confirmarLlamada(channel: ChannelConnection, callId: string, sdp: string): Promise<void> {
    return this.accionDeLlamada(channel, callId, 'accept', sdp);
  }

  rechazarLlamada(channel: ChannelConnection, callId: string): Promise<void> {
    return this.accionDeLlamada(channel, callId, 'reject');
  }

  terminarLlamada(channel: ChannelConnection, callId: string): Promise<void> {
    return this.accionDeLlamada(channel, callId, 'terminate');
  }

  /**
   * Una acción sobre una llamada que entra (API de llamadas de Meta). Los errores salen en español y sin el token ni el audio (SDP).
   * Si la llamada ya no existe o ya terminó, el error lleva `llamadaTerminada` para que quien llama la cierre sin alarma.
   */
  private async accionDeLlamada(channel: ChannelConnection, callId: string, action: 'pre_accept' | 'accept' | 'reject' | 'terminate', sdp?: string): Promise<void> {
    if (!channel.credentials) throw new Error('El número no tiene token de acceso configurado');
    const creds = JSON.parse(this.crypto.decrypt(channel.credentials)) as WhatsAppCredentials;
    const res = await fetch(`https://graph.facebook.com/${env().META_GRAPH_VERSION}/${channel.externalId}/calls`, {
      method: 'POST',
      headers: { authorization: `Bearer ${creds.accessToken}`, 'content-type': 'application/json' },
      body: JSON.stringify({ messaging_product: 'whatsapp', call_id: callId, action, ...(sdp ? { session: { sdp_type: 'answer', sdp } } : {}) }),
      signal: AbortSignal.timeout(15_000),
    }).catch(() => {
      throw new Error('No se pudo contactar a WhatsApp.');
    });
    if (res.ok) return;
    const data = (await res.json().catch(() => ({}))) as { error?: MetaError };
    const code = data.error?.code;
    const detail = (data.error?.error_user_msg ?? data.error?.message ?? `WhatsApp respondió ${res.status}`).replaceAll(creds.accessToken, '***').replace(/\s+/g, ' ').slice(0, 160);
    this.logger.warn(`WhatsApp no aceptó la acción ${action} de la llamada (HTTP ${res.status}, código ${code ?? '-'}): ${detail}`);
    if (code === 190) throw new Error('WhatsApp rechazó el token de acceso del canal.');
    const error = new Error(`WhatsApp no pudo completar la llamada (${action}).`) as Error & { llamadaTerminada?: boolean };
    if (/not found|no longer|ended|terminated|expired|does not exist/i.test(detail)) error.llamadaTerminada = true;
    throw error;
  }

  /** El horario de llamadas que tiene el número en Meta (el horario vive allá: Meta decide si la llamada suena o no). */
  async leerAjustesLlamada(channel: ChannelConnection): Promise<AjustesLlamada> {
    const creds = this.credencialesDe(channel);
    const url = new URL(`https://graph.facebook.com/${env().META_GRAPH_VERSION}/${encodeURIComponent(channel.externalId)}/settings`);
    const res = await fetch(url, { headers: { authorization: `Bearer ${creds.accessToken}` }, signal: AbortSignal.timeout(15_000) }).catch(() => {
      throw new Error('No se pudo contactar a WhatsApp.');
    });
    if (!res.ok) throw await this.errorDeAjustes(res, creds.accessToken, 'leer');
    const data = (await res.json().catch(() => ({}))) as {
      calling?: { status?: string; call_hours?: { timezone_id?: string; weekly_operating_hours?: { day_of_week: DiaDeLlamada; open_time: string; close_time: string }[] } };
    };
    const horas = data.calling?.call_hours;
    return {
      activo: data.calling?.status === 'ENABLED',
      zonaHoraria: horas?.timezone_id ?? 'America/Bogota',
      dias: (horas?.weekly_operating_hours ?? []).map((d) => ({ dia: d.day_of_week, abre: d.open_time, cierra: d.close_time })),
    };
  }

  /** Guarda en Meta si el número recibe llamadas y en qué horario. */
  async guardarAjustesLlamada(channel: ChannelConnection, ajustes: AjustesLlamada): Promise<void> {
    const creds = this.credencialesDe(channel);
    const res = await fetch(`https://graph.facebook.com/${env().META_GRAPH_VERSION}/${encodeURIComponent(channel.externalId)}/settings`, {
      method: 'POST',
      headers: { authorization: `Bearer ${creds.accessToken}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        calling: {
          status: ajustes.activo ? 'ENABLED' : 'DISABLED',
          call_hours: {
            status: 'ENABLED',
            timezone_id: ajustes.zonaHoraria,
            weekly_operating_hours: ajustes.dias.map((d) => ({ day_of_week: d.dia, open_time: d.abre, close_time: d.cierra })),
          },
        },
      }),
      signal: AbortSignal.timeout(15_000),
    }).catch(() => {
      throw new Error('No se pudo contactar a WhatsApp.');
    });
    if (!res.ok) throw await this.errorDeAjustes(res, creds.accessToken, 'guardar');
  }

  private credencialesDe(channel: ChannelConnection): WhatsAppCredentials {
    if (!channel.credentials) throw new Error('El número no tiene token de acceso configurado');
    return JSON.parse(this.crypto.decrypt(channel.credentials)) as WhatsAppCredentials;
  }

  private async errorDeAjustes(res: Response, token: string, accion: 'leer' | 'guardar'): Promise<Error> {
    const data = (await res.json().catch(() => ({}))) as { error?: MetaError };
    const detail = (data.error?.error_user_msg ?? data.error?.message ?? `WhatsApp respondió ${res.status}`).replaceAll(token, '***').replace(/\s+/g, ' ').slice(0, 160);
    this.logger.warn(`WhatsApp no dejó ${accion} los ajustes de llamada (HTTP ${res.status}, código ${data.error?.code ?? '-'}): ${detail}`);
    if (data.error?.code === 190) return new Error('WhatsApp rechazó el token de acceso del canal.');
    return new Error(`WhatsApp no pudo ${accion} el horario de llamadas.`);
  }

  /** Todas las plantillas de la cuenta de WhatsApp (WABA) del canal. Los errores salen en español y sin el token. */
  async listTemplates(channel: ChannelConnection): Promise<RemoteTemplate[]> {
    const creds = JSON.parse(this.crypto.decrypt(channel.credentials!)) as WhatsAppCredentials;
    const templates: RemoteTemplate[] = [];
    let after: string | undefined;
    // La página siguiente se pide con el cursor, nunca siguiendo una URL recibida: el token solo va a Meta.
    for (let page = 0; page < MAX_TEMPLATE_PAGES; page++) {
      const url = new URL(`https://graph.facebook.com/${env().META_GRAPH_VERSION}/${encodeURIComponent(creds.wabaId!)}/message_templates`);
      // Sin `fields`: Meta rechazó la lista de campos, y por defecto ya entrega los que se usan.
      url.searchParams.set('limit', '100');
      if (after) url.searchParams.set('after', after);
      const res = await fetch(url.toString(), { headers: { authorization: `Bearer ${creds.accessToken}` }, signal: AbortSignal.timeout(15_000) }).catch(() => {
        throw new Error('Meta no respondió. Inténtalo de nuevo en unos minutos.');
      });
      const data = (await res.json().catch(() => ({}))) as TemplatesPage;
      if (!res.ok || !Array.isArray(data.data)) {
        // Texto libre de Meta: primero se tapa el token, luego se deja en una línea y se acota.
        const message = templatesError(res.status, data.error).replaceAll(creds.accessToken, '***').replace(/\s+/g, ' ').slice(0, 500);
        const code = [data.error?.code, data.error?.error_subcode].filter(Boolean).join('/') || '-';
        this.logger.warn(`No se pudieron leer las plantillas (HTTP ${res.status}, código ${code}). ${message}`);
        throw new Error(message);
      }
      for (const t of data.data) {
        templates.push({ name: t.name, language: t.language, status: t.status, category: t.category, components: t.components ?? [], parameterFormat: t.parameter_format?.toUpperCase() === 'NAMED' ? 'NAMED' : 'POSITIONAL', ...(t.id ? { id: String(t.id) } : {}) });
      }
      if (!data.paging?.next) return templates;
      after = data.paging.cursors?.after;
      // Una lista a medias borraría plantillas que sí existen.
      if (!after) throw new Error('Meta devolvió una lista incompleta de plantillas; no se actualizó la lista.');
    }
    // Una lista a medias borraría plantillas que sí existen.
    throw new Error('Meta devolvió demasiadas páginas de plantillas; no se actualizó la lista.');
  }

  private credentials(channel: ChannelConnection): WhatsAppCredentials {
    if (!channel.credentials) throw new Error('El número no tiene token de acceso configurado');
    return JSON.parse(this.crypto.decrypt(channel.credentials)) as WhatsAppCredentials;
  }

  createTemplate(channel: ChannelConnection, definition: TemplateDefinition & { name: string; language: string }) {
    return templateApi.createTemplate(this.credentials(channel), definition);
  }

  editTemplate(channel: ChannelConnection, templateId: string, definition: { components: unknown[]; category?: string }) {
    return templateApi.editTemplate(this.credentials(channel), templateId, definition);
  }

  deleteTemplate(channel: ChannelConnection, templateId: string, name: string) {
    return templateApi.deleteTemplate(this.credentials(channel), templateId, name);
  }

  async templateRejection(channel: ChannelConnection, templateId: string) {
    try {
      return await templateApi.templateRejection(this.credentials(channel), templateId);
    } catch {
      return undefined;
    }
  }

  uploadTemplateSample(channel: ChannelConnection, file: RemoteFile) {
    return templateApi.uploadTemplateSample(this.credentials(channel), file);
  }

  /** Límite de mensajes del negocio según Meta (texto, p. ej. `TIER_250`). Nunca lanza: sin dato, `undefined`. */
  async messagingLimit(channel: ChannelConnection): Promise<string | undefined> {
    if (!channel.credentials) return undefined;
    try {
      return await templateApi.messagingLimit(this.credentials(channel), channel.externalId);
    } catch {
      return undefined; // credenciales ilegibles
    }
  }

  uploadMedia(channel: ChannelConnection, file: RemoteFile) {
    return templateApi.uploadMedia(this.credentials(channel), channel.externalId, file);
  }

  /**
   * Pide a Meta un archivo recibido: primero el enlace (por el id del archivo) y luego el archivo mismo, los dos con el
   * token del número. Meta lo conserva unos 30 días; pasado ese tiempo ya no está disponible.
   */
  async fetchMedia(channel: ChannelConnection, providerMediaId: string): Promise<{ data: Uint8Array; mimeType: string }> {
    if (!channel.credentials) throw new Error('El número no tiene token de acceso configurado');
    const creds = JSON.parse(this.crypto.decrypt(channel.credentials)) as WhatsAppCredentials;
    const headers = { authorization: `Bearer ${creds.accessToken}` };
    const noDisponible = () => new Error('El archivo ya no está disponible en WhatsApp');

    const info = await fetch(`https://graph.facebook.com/${env().META_GRAPH_VERSION}/${encodeURIComponent(providerMediaId)}`, { headers, signal: AbortSignal.timeout(15_000) });
    const meta = (await info.json().catch(() => ({}))) as { url?: string; mime_type?: string };
    if (!info.ok || !meta.url) throw noDisponible();
    if (!esEnlaceDeMeta(meta.url)) throw new Error('Meta devolvió un enlace de descarga que no es suyo');

    const res = await fetch(meta.url, { headers, signal: AbortSignal.timeout(MAX_DESCARGA_MS) });
    if (!res.ok) throw noDisponible();
    const demasiadoGrande = () => new Error('El archivo es demasiado grande para mostrarlo aquí');
    // Se avisa por el tamaño declarado antes de leerlo entero, y se comprueba otra vez con lo leído.
    if (Number(res.headers.get('content-length') ?? 0) > MAX_ARCHIVO_BYTES) throw demasiadoGrande();
    const data = await leerConTope(res, demasiadoGrande);
    return { data, mimeType: meta.mime_type ?? res.headers.get('content-type') ?? 'application/octet-stream' };
  }

  /** Arma lo que se le manda a Meta: plantilla, reacción, archivo o texto (con cita si responde a un mensaje). */
  static buildPayload(recipient: string, message: OutboundMessage, recipientType: IdentifierType = 'PHONE'): Record<string, unknown> {
    // Quien escribe con nombre de usuario no trae teléfono, solo un código de Meta (BSUID): ese código va en `recipient`.
    // Si va en `to`, Meta lo busca como teléfono y responde 131030 (número no incluido en la lista de autorizados).
    const base = { messaging_product: 'whatsapp', ...(recipientType === 'BSUID' ? { recipient } : { to: recipient }) };
    if (message.type === 'TEMPLATE') {
      return {
        ...base,
        type: 'template',
        template: {
          name: message.templateName,
          language: { code: message.templateLanguage ?? 'es' },
          components: message.templateComponents,
        },
      };
    }
    if (message.type === 'INTERACTIVE' && message.buttons?.length) {
      return {
        ...base,
        type: 'interactive',
        interactive: {
          type: 'button',
          body: { text: message.body ?? '' },
          action: { buttons: message.buttons.map((b) => ({ type: 'reply', reply: { id: b.id, title: b.title } })) },
        },
      };
    }
    if (message.type === 'REACTION' && message.reaction) {
      return { ...base, type: 'reaction', reaction: { message_id: message.reaction.targetExternalId, emoji: message.reaction.emoji ?? '' } };
    }
    if (message.type === 'LOCATION' && message.location) {
      const { latitude, longitude } = message.location;
      const nombre = message.location.name?.trim();
      const direccion = message.location.address?.trim();
      return {
        ...base,
        type: 'location',
        location: { latitude, longitude, ...(nombre ? { name: nombre } : {}), ...(direccion ? { address: direccion } : {}) },
        ...(message.replyToExternalId ? { context: { message_id: message.replyToExternalId } } : {}),
      };
    }
    // Un sticker (WebP ya subido a WhatsApp): sin texto de pie, que WhatsApp no admite en los stickers.
    if (message.media && message.type === 'STICKER') {
      return {
        ...base,
        type: 'sticker',
        sticker: { id: message.media.providerMediaId },
        ...(message.replyToExternalId ? { context: { message_id: message.replyToExternalId } } : {}),
      };
    }
    if (message.media && (message.type === 'IMAGE' || message.type === 'VIDEO' || message.type === 'AUDIO' || message.type === 'DOCUMENT')) {
      const clave = message.type.toLowerCase();
      const pie = message.body?.trim();
      return {
        ...base,
        type: clave,
        [clave]: {
          id: message.media.providerMediaId,
          // WhatsApp no admite texto de pie en los audios.
          ...(message.type === 'DOCUMENT' && message.media.fileName ? { filename: message.media.fileName } : {}),
          ...(pie && message.type !== 'AUDIO' ? { caption: pie } : {}),
        },
        ...(message.replyToExternalId ? { context: { message_id: message.replyToExternalId } } : {}),
      };
    }
    return {
      ...base,
      type: 'text',
      text: { body: message.body, preview_url: true },
      ...(message.replyToExternalId ? { context: { message_id: message.replyToExternalId } } : {}),
    };
  }

  /** Traduce el webhook de Meta a mensajes y estados normalizados. */
  /** Llamadas que entran avisadas por Meta (campo `calls`). */
  static parseCalls(body: WhatsAppWebhook, resolveChannel: (phoneNumberId: string) => { accountId: string; channelId: string } | undefined): CallEvent[] {
    return parseCalls(body, resolveChannel);
  }

  static parseWebhook(
    body: WhatsAppWebhook,
    resolveChannel: (phoneNumberId: string) => { accountId: string; channelId: string } | undefined,
  ): { messages: InboundMessage[]; statuses: MessageStatusUpdate[] } {
    const messages: InboundMessage[] = [];
    const statuses: MessageStatusUpdate[] = [];
    for (const entry of body.entry ?? []) {
      for (const change of entry.changes ?? []) {
        const value = change.value;
        const phoneNumberId = value?.metadata?.phone_number_id;
        if (!value || !phoneNumberId) continue;
        const channel = resolveChannel(phoneNumberId);
        if (!channel) continue;
        const contacts = value.contacts ?? [];
        for (const msg of value.messages ?? []) {
          // Solo coincide si el dato existe en los dos lados: sin teléfono (usuario de WhatsApp) `undefined === undefined` daría
          // por buena la ficha de otro cliente del mismo envío.
          const emparejado = contacts.find((c) => (!!msg.from && c.wa_id === msg.from) || (!!msg.from_user_id && c.user_id === msg.from_user_id));
          const contact = emparejado ?? contacts[0];
          const identifiers: InboundMessage['from']['identifiers'] = [];
          // El teléfono puede faltar si la persona usa nombre de usuario: el BSUID se guarda siempre.
          if (msg.from) identifiers.push({ type: 'PHONE', value: msg.from });
          const bsuid = msg.from_user_id ?? contact?.user_id;
          if (bsuid) identifiers.push({ type: 'BSUID', value: bsuid, scope: entry.id });
          const reply = msg.interactive?.button_reply ?? msg.interactive?.list_reply;
          const location = msg.location;
          messages.push({
            ...channel,
            externalMessageId: msg.id,
            from: { identifiers, name: contact?.profile?.name, ...(emparejado?.profile?.username ? { username: emparejado.profile.username } : {}) },
            type: mapType(msg.type),
            body:
              msg.text?.body ??
              msg.button?.text ??
              reply?.title ??
              msg.image?.caption ??
              msg.video?.caption ??
              msg.document?.caption ??
              (location ? ([location.name, location.address].filter(Boolean).join(' · ') || undefined) : undefined),
            payload: location
              ? { lat: location.latitude, lng: location.longitude, ...(location.name ? { name: location.name } : {}), ...(location.address ? { address: location.address } : {}) }
              : msg.type === 'sticker'
                ? { kind: 'sticker' }
                : msg.type === 'audio'
                  ? // Meta marca con voice: true las notas de voz grabadas en WhatsApp; el resto son archivos de audio (mp3, etc.).
                    { kind: 'audio', voice: msg.audio?.voice === true }
                  : reply
                  ? { kind: 'reply', chosenId: reply.id }
                  : mapType(msg.type) === 'UNSUPPORTED'
                    ? // Lo que Meta no entrega (p. ej. stickers con sonido): se guarda el tipo y el aviso de Meta para saber qué fue.
                      { kind: 'unsupported', originalType: msg.type, ...(msg.errors?.[0]?.code ? { errorCode: msg.errors[0].code } : {}), ...(msg.errors?.[0]?.title ? { errorTitle: msg.errors[0].title } : {}) }
                    : undefined,
            media: mediaDe(msg),
            reaction: msg.type === 'reaction' && msg.reaction ? { targetExternalId: msg.reaction.message_id, emoji: msg.reaction.emoji || null } : undefined,
            referral: msg.referral as Record<string, unknown> | undefined,
            timestamp: new Date(Number(msg.timestamp) * 1000).toISOString(),
          });
        }
        for (const st of value.statuses ?? []) {
          const status = ({ sent: 'SENT', delivered: 'DELIVERED', read: 'READ', failed: 'FAILED' } as const)[st.status];
          if (!status) continue;
          // El aviso de fallo trae título, código, explicación y detalle: se guarda todo (el aviso no lleva el token).
          const fallo = st.errors?.[0];
          const error = fallo && (fallo.title || fallo.message) ? motivoDeRechazo(0, { message: fallo.title, code: fallo.code, error_user_msg: fallo.message, error_data: fallo.error_data }, '') : undefined;
          statuses.push({ accountId: channel.accountId, externalMessageId: st.id, status, error, ...(status === 'FAILED' && codigoDeError(fallo?.code) !== undefined ? { errorCode: codigoDeError(fallo?.code) } : {}) });
        }
      }
    }
    return { messages, statuses };
  }
}

type MensajeDeMeta = NonNullable<NonNullable<NonNullable<WhatsAppWebhook['entry']>[number]['changes']>[number]['value']>['messages'] extends (infer M)[] | undefined ? M : never;

/** El archivo que trae un mensaje de imagen, sticker, audio, video o documento (si trae id). */
function mediaDe(msg: MensajeDeMeta): InboundMessage['media'] {
  const origen = ({ image: ['IMAGE', msg.image], sticker: ['IMAGE', msg.sticker], audio: ['AUDIO', msg.audio], video: ['VIDEO', msg.video], document: ['DOCUMENT', msg.document] } as const)[
    msg.type as 'image'
  ];
  if (!origen) return undefined;
  const [kind, file] = origen;
  if (!file?.id) return undefined;
  const filename = 'filename' in file && typeof file.filename === 'string' ? file.filename : undefined;
  return { kind, providerMediaId: file.id, mimeType: file.mime_type ?? 'application/octet-stream', ...(filename ? { fileName: filename } : {}) };
}

/** Los archivos de Meta se descargan solo de sus propios servidores (con https), nunca de un enlace cualquiera. */
const SERVIDORES_DE_ARCHIVOS = ['fbsbx.com', 'whatsapp.net', 'fbcdn.net', 'facebook.com'];
function esEnlaceDeMeta(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && SERVIDORES_DE_ARCHIVOS.some((d) => u.hostname === d || u.hostname.endsWith(`.${d}`));
  } catch {
    return false;
  }
}

function mapType(t: string): InboundMessage['type'] {
  switch (t) {
    case 'image':
      return 'IMAGE';
    case 'audio':
      return 'AUDIO';
    case 'video':
      return 'VIDEO';
    case 'document':
      return 'DOCUMENT';
    case 'sticker':
      return 'IMAGE';
    case 'location':
      return 'LOCATION';
    case 'interactive':
      return 'INTERACTIVE';
    case 'text':
    case 'button':
    case 'reaction':
      return 'TEXT';
    default:
      // Contactos, pedidos, mensajes de sistema…: se guarda que llegó algo, sin perderlo.
      return 'UNSUPPORTED';
  }
}

export interface WhatsAppWebhook {
  object?: string;
  entry?: {
    id: string;
    changes?: {
      field: string;
      value?: {
        metadata?: { phone_number_id: string; display_phone_number?: string };
        contacts?: { wa_id?: string; user_id?: string; profile?: { name?: string; username?: string } }[];
        /** Errores de nivel superior que Meta manda aparte de los mensajes (p. ej. un archivo que no pudo entregar). */
        errors?: { code?: number; title?: string; message?: string; error_data?: { details?: string } }[];
        messages?: {
          id: string;
          from?: string;
          from_user_id?: string;
          timestamp: string;
          type: string;
          text?: { body: string };
          button?: { text: string };
          interactive?: { type?: string; button_reply?: { id: string; title: string }; list_reply?: { id: string; title: string } };
          image?: { id?: string; mime_type?: string; caption?: string };
          sticker?: { id?: string; mime_type?: string };
          audio?: { id?: string; mime_type?: string; voice?: boolean };
          video?: { id?: string; mime_type?: string; caption?: string };
          document?: { id?: string; mime_type?: string; filename?: string; caption?: string };
          location?: { latitude: number; longitude: number; name?: string; address?: string };
          reaction?: { message_id: string; emoji?: string };
          referral?: unknown;
          errors?: { code?: number; title?: string }[];
        }[];
        /** Llamadas (campo `calls`): se leen con `parseCalls`. */
        calls?: unknown[];
        /** B2 · Lo enviado desde la app del teléfono (campo `smb_message_echoes`) y el historial (campo `history`): se leen con `parseCoexistence`. */
        message_echoes?: unknown[];
        history?: unknown[];
        statuses?: { id: string; status: 'sent' | 'delivered' | 'read' | 'failed'; errors?: { code?: number; title?: string; message?: string; error_data?: { details?: string } }[] }[];
      };
    }[];
  }[];
}
