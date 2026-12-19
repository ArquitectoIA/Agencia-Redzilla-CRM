import { BadRequestException, ConflictException, ForbiddenException, HttpException, Injectable, Logger, NotFoundException, PayloadTooLargeException, UnprocessableEntityException } from '@nestjs/common';
import { EventEmitter2, OnEvent } from '@nestjs/event-emitter';
import { PrismaService } from '../../infrastructure/prisma/prisma.service.js';
import { RealtimeService } from '../../infrastructure/realtime/realtime.service.js';
import { EventsService } from '../events/events.service.js';
import { ChannelsService } from '../channels/channels.service.js';
import type { UploadedMedia } from '../channels/template-draft.js';
import { TemplatesService, type PreparedTemplate, type SentMedia } from './templates.service.js';
import { IDENTITY_MERGING, type IdentityMergingEvent } from '../identity/identity.service.js';
import { TenantContext, isAdvisorScoped, type TenantScope } from '../../common/context/tenant-context.js';
import { Prisma } from '../../generated/prisma/client.js';
import type { AccountRole, AiState, ChannelType, ConversationStatus, Message, SenderType } from '../../generated/prisma/client.js';
import { codigoDeError, type InboundMessage, type PhoneMessage } from '../channels/channel-adapter.js';
import { resolutionDueAt } from './sla-policy.js';
import { acceptMediaFile } from '../channels/template-draft.js';
import { DIFUSION_ENTREGABLE, DIFUSION_VENTANA_MS, INBOX_VIEWS, MESSAGE_STATUS_EVENT, SERVICE_WINDOW_MS, EchoBeforeMessageError, StatusBeforeMessageError, broadcastMark, claveChatSilencioso, TX_CON_CANDADO, type BroadcastMedia, type BroadcastSendResult, type InboxView, type MessageStatusEvent } from './inbox.types.js';
import { pickRecipient } from './recipient.js';
import { SEND_BLOCK_MESSAGES, sendState, type SendBlock } from './send-state.js';
import { vistaPreviaDelTipo } from './message-preview.js';
import { textoDeLlamada, type EstadoDeLlamada } from './llamada-texto.js';
import { condicionesDeBusqueda, fragmentoAlrededor, MIN_BUSQUEDA_EN_MENSAJES } from './inbox-search.js';
import { mensajeSinRespuestaDeIa } from './unread-rules.js';
import { enMB, limiteDeClase, MAX_PESO_POR_REENVIO, MAX_VIDEO_A_COMPRIMIR, nombreSeguro, validarGrabacion, validarSubida, type ClaseDeArchivo } from './attachment-rules.js';
import { aNotaDeVoz } from './audio-converter.js';
import { avisoDeTamano, dimensionesWebp, LADO_STICKER } from './sticker-rules.js';
import { comprimirVideo } from './video-converter.js';
import { MediaStorageService } from './media-storage.service.js';
import { UploadGate } from './upload-gate.js';
import { noEsChatSilencioso } from './silent-chat.js';
import { clientIdDeReenvio, esReenviable, esSticker, MAX_CHATS_REENVIO, MAX_MENSAJES_REENVIO } from './forward-rules.js';

/** Espacio máximo de archivos guardados por cuenta (1 GB). Al llegar, hay que borrar para seguir enviando archivos. */
export const MAX_ALMACENADO_POR_CUENTA = 1024 * 1024 * 1024;

/** Cuántas conversaciones puede fijar cada persona (como en WhatsApp, pocas: las fijadas siempre van arriba). */
export const MAX_PINNED = 5;

/** Cuánto dura cada silencio. «always» no tiene fin. */
/** Tope de valores a la vez en un filtro de la Bandeja (etiquetas, canales, responsables): la pantalla nunca manda tantos. */
const MAX_ETIQUETAS_FILTRO = 20;

/** «a,b,c» → ['a','b','c'], sin espacios ni vacíos y con tope. Sirve para etiquetas, canales y responsables. */
function etiquetasDelFiltro(valor: string | undefined): string[] {
  return (valor ?? '')
    .split(',')
    .map((id) => id.trim())
    .filter(Boolean)
    .slice(0, MAX_ETIQUETAS_FILTRO);
}

export const MUTE_DURATIONS = ['8h', '1w', 'always'] as const;
export type MuteDuration = (typeof MUTE_DURATIONS)[number] | { hours: number };
/** Lo más que se puede silenciar por horas (un año). Para más, «siempre». */
export const MUTE_MAX_HORAS = 24 * 365;
const MUTE_MS: Record<'8h' | '1w', number> = { '8h': 8 * 3_600_000, '1w': 7 * 24 * 3_600_000 };

/** ¿Está silenciada ahora? Siempre, o por tiempo si la hora de fin aún no llegó. */
export function isMuted(state: { mutedUntil?: Date | null; mutedForever?: boolean } | undefined, now: Date): boolean {
  return !!state && (state.mutedForever === true || (!!state.mutedUntil && state.mutedUntil > now));
}

/** Del archivo de un mensaje, al cliente solo le llega esto (nunca el id interno de Meta). */
const ADJUNTO_VISIBLE = { select: { id: true, kind: true, mimeType: true, fileName: true } } as const;
/**
 * Tipos de archivo que se sirven tal cual, por clase. SVG queda fuera a propósito (puede llevar código); de los documentos entran solo los formatos de oficina. Lo que llega tiene que corresponder a la clase anunciada: un «audio» que llega como imagen no pasa.
 */
const TIPOS_SEGUROS: Partial<Record<'IMAGE' | 'AUDIO' | 'VIDEO' | 'DOCUMENT', string[]>> = {
  IMAGE: ['image/jpeg', 'image/png', 'image/webp', 'image/gif'],
  AUDIO: ['audio/ogg', 'audio/mpeg', 'audio/mp4', 'audio/aac', 'audio/amr', 'audio/webm', 'audio/wav'],
  VIDEO: ['video/mp4', 'video/3gpp', 'video/webm', 'video/quicktime'],
  // Documentos: solo formatos de oficina y texto plano, que la pantalla descarga y nunca abre dentro de la página.
  DOCUMENT: [
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.ms-powerpoint',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'text/plain',
    'text/csv',
    'application/rtf',
    'application/zip',
  ],
};

/** Archivo ya guardado en la cuenta que se envía con un mensaje. */
/** Lo que pasó con un reenvío en un chat de destino. `blocked` aparece cuando el chat entero no pudo recibir nada. */
export interface ResultadoDeReenvio {
  conversationId: string;
  sent: number;
  failed: { messageId: string; reason: string }[];
  blocked?: { code: string; message: string };
}

interface MediaParaEnviar {
  storageRef: string;
  mimeType: string;
  fileName: string;
  sizeBytes: number;
  data: Uint8Array;
}

/** Mensaje al que se responde citándolo: id propio, id del canal (para que WhatsApp lo muestre citado) y un resumen. */
interface ReplyTo {
  id: string;
  externalId: string | null;
  preview: string;
  fromContact: boolean;
}

export interface ListConversationsParams {
  view?: InboxView;
  /** Uno o varios canales separados por coma: pasa quien esté en cualquiera de ellos. */
  channelId?: string;
  /** Uno o varios responsables separados por coma: pasa quien tenga cualquiera de ellos. */
  assigneeId?: string;
  /** Una o varias etiquetas separadas por coma: pasa quien tenga cualquiera de ellas. */
  tagId?: string;
  /** Una o varias etapas de embudo separadas por coma: pasa el chat de quien tenga una oportunidad en cualquiera de ellas. */
  stageId?: string;
  search?: string;
  personId?: string;
  sort?: 'recent' | 'sla';
  /** Ver solo las conversaciones que esta persona archivó (por defecto no salen en la lista). */
  archived?: boolean;
  /** Ver solo las conversaciones de personas bloqueadas (por defecto no salen en la lista). */
  blocked?: boolean;
  /** Ver solo los favoritos de esta persona. */
  favorite?: boolean;
  cursor?: string;
}

const conversationInclude = {
  person: {
    select: {
      id: true,
      name: true,
      avatarUrl: true,
      score: true,
      blockedAt: true,
      identifiers: { select: { type: true, value: true }, where: { retiredAt: null }, orderBy: { createdAt: 'desc' } },
      tags: { select: { source: true, tag: { select: { id: true, name: true, color: true } } } },
    },
  },
  channel: { select: { id: true, type: true, name: true, displayIdentifier: true, status: true } },
} satisfies Prisma.ConversationInclude;

/** Lo mínimo de un mensaje que lee la API pública: el texto, sin archivos, ubicación, plantilla, canal, error ni modelo de IA. */
const publicMessageSelect = {
  id: true,
  direction: true,
  senderType: true,
  senderUserId: true,
  type: true,
  body: true,
  status: true,
  createdAt: true,
} satisfies Prisma.MessageSelect;

/** Lo mínimo de una conversación que lee la API pública. */
const publicConversationSelect = {
  id: true,
  personId: true,
  assigneeId: true,
  status: true,
  lastMessageAt: true,
  lastInboundAt: true,
  createdAt: true,
  channel: { select: { type: true } },
} satisfies Prisma.ConversationSelect;

/** Recordatorios programados de una conversación: cuántos esperan, cuántos fallaron y cuándo es el próximo. */
export interface ReminderSummary {
  pending: number;
  failed: number;
  nextAt: Date | null;
}

/** Cómo se nombra cada canal en los avisos. */
const CANAL_NOMBRE: Partial<Record<ChannelType, string>> = { WHATSAPP: 'WhatsApp', INSTAGRAM: 'Instagram', MESSENGER: 'Messenger', TELEGRAM: 'Telegram', TIKTOK: 'TikTok', WEBCHAT: 'el chat web' };

/** Estados desde los que un estado de Meta puede avanzar un mensaje (un fallo solo llega a un mensaje sin entregar). */
const ESTADOS_PREVIOS = {
  SENT: ['PENDING'],
  DELIVERED: ['PENDING', 'SENT'],
  READ: ['PENDING', 'SENT', 'DELIVERED'],
  FAILED: ['PENDING', 'SENT'],
} as const satisfies Record<'SENT' | 'DELIVERED' | 'READ' | 'FAILED', readonly ('PENDING' | 'SENT' | 'DELIVERED' | 'READ')[]>;

/** Cuánto tiempo un mensaje PENDING sin identificador se considera «envío en curso» (el envío a Meta tiene tope de 15 s). */
const ENVIO_EN_CURSO_MS = 2 * 60_000;

@Injectable()
export class InboxService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly realtime: RealtimeService,
    private readonly events: EventsService,
    private readonly channels: ChannelsService,
    private readonly templates: TemplatesService,
    private readonly storage: MediaStorageService,
    // Con valor por defecto: las pruebas que arman el servicio a mano no necesitan pasarlo; Nest inyecta el de la app.
    private readonly emitter: EventEmitter2 = new EventEmitter2(),
  ) {}

  /** C2 · ¿Alguien del equipo ya escribió un mensaje en esta cuenta? Solo cuenta lo que envía una persona; las notas internas no. */
  async hayMensajeDePersona(accountId: string): Promise<boolean> {
    const m = await this.prisma.message.findFirst({ where: { accountId, senderType: 'USER', type: { not: 'NOTE' } }, select: { id: true } });
    return m !== null;
  }

  /** Aviso interno del estado de un mensaje de difusión (no pasa por el outbox). Los demás mensajes no avisan. */
  private avisarEstadoDeDifusion(message: Message, status: MessageStatusEvent['status'], errorCode?: number, reason?: string) {
    const marca = broadcastMark(message);
    if (!marca) return;
    const aviso: MessageStatusEvent = { accountId: message.accountId, messageId: message.id, recipientId: marca.recipientId, status, ...(errorCode !== undefined ? { errorCode } : {}), ...(reason ? { reason } : {}), broadcastId: marca.broadcastId };
    // Un oyente roto no puede cambiar el estado de un mensaje ni tumbar el envío o el trabajo que lo avisa.
    try {
      this.emitter.emit(MESSAGE_STATUS_EVENT, aviso);
    } catch (e) {
      this.logger.warn(`No se pudo avisar el estado ${status} de un mensaje de difusión (cuenta ${message.accountId}): ${(e as Error).message}`);
    }
  }

  /**
   * Personas de la cuenta con chat en alguno de esos canales cuyo último mensaje (el más reciente entre sus chats de
   * esos canales) es posterior a `after` y anterior a `before`. Es una consulta de solo lectura para audiencias.
   */
  async personIdsByConversation(accountId: string, f: { channelIds?: string[]; lastMessage?: { before?: Date; after?: Date } }): Promise<string[]> {
    const { before, after } = f.lastMessage ?? {};
    const rows = await this.prisma.conversation.groupBy({
      by: ['personId'],
      where: { accountId, ...(f.channelIds?.length ? { channelId: { in: f.channelIds } } : {}) },
      _max: { lastMessageAt: true },
      ...(before || after ? { having: { lastMessageAt: { _max: { ...(after ? { gt: after } : {}), ...(before ? { lt: before } : {}) } } } } : {}),
    });
    return rows.map((r) => r.personId);
  }

  // ───────────── Lectura (bandeja) ─────────────

  private viewWhere(view: InboxView, scope: TenantScope, resolutionHours: number | null = null): Prisma.ConversationWhereInput {
    const notResolved: Prisma.ConversationWhereInput = { status: { not: 'RESOLVED' } };
    switch (view) {
      case 'unanswered':
        return { ...notResolved, awaitingSince: { not: null } };
      case 'unread':
        // Es personal: lo resuelve `resolveView` con las conversaciones sin leer de esta persona.
        return notResolved;
      case 'mine':
        return { ...notResolved, assigneeId: scope.userId };
      case 'unassigned':
        return { status: 'OPEN', assigneeId: null };
      case 'overdue':
        // Vencido el plazo para responder o, si la cuenta lo configuró, el plazo para resolver.
        return {
          ...notResolved,
          OR: [{ slaDueAt: { lt: new Date() } }, ...(resolutionHours ? [{ createdAt: { lt: new Date(Date.now() - resolutionHours * 3_600_000) } }] : [])],
        };
      case 'bot':
        return { status: 'BOT' };
      case 'handoff':
        // La IA entregó el chat a una persona y el cliente sigue esperando respuesta.
        return { ...notResolved, aiState: 'HANDED_OFF', awaitingSince: { not: null } };
      default:
        return notResolved;
    }
  }

  private async resolveView(view: InboxView, scope: TenantScope): Promise<Prisma.ConversationWhereInput> {
    if (view === 'overdue') {
      const sla = await this.slaConfig(scope);
      // Con los tiempos de respuesta apagados nada vence: la vista queda vacía.
      if (!sla.enabled) return { id: { in: [] } };
      return this.viewWhere(view, scope, sla.hours);
    }
    const where = this.viewWhere(view, scope, null);
    if (view !== 'unread') return where;
    return { ...where, id: { in: await this.unreadIds(scope) } };
  }

  /**
   * Conversaciones archivadas por esta persona: las que archivó y donde el contacto no ha escrito después. Así una
   * conversación archivada vuelve sola a la bandeja cuando el cliente escribe de nuevo.
   */
  private async archivedIds(scope: TenantScope): Promise<string[]> {
    const rows = await this.prisma.$queryRaw<{ id: string }[]>(Prisma.sql`
      SELECT c."id" FROM "Conversation" c
      JOIN "ConversationUserState" s ON s."conversationId" = c."id" AND s."userId" = ${scope.userId}
      WHERE c."accountId" = ${scope.accountId} AND s."archivedAt" IS NOT NULL
        AND (c."lastInboundAt" IS NULL OR c."lastInboundAt" <= s."archivedAt")`);
    return rows.map((r) => r.id);
  }

  /** Si la cuenta tiene encendidos los tiempos de respuesta y cuántas horas da para resolver un chat (sin valor: no tiene ese plazo). */
  private async slaConfig(scope: TenantScope): Promise<{ enabled: boolean; hours: number | null }> {
    const account = await this.prisma.account.findUnique({ where: { id: scope.accountId }, select: { slaEnabled: true, slaResolutionHours: true } });
    const enabled = account?.slaEnabled !== false;
    return { enabled, hours: enabled ? (account?.slaResolutionHours ?? null) : null };
  }

  /** Desde cuándo cuentan los mensajes para quien no tiene registro de lectura: desde que entró al equipo. */
  private async memberSince(scope: TenantScope): Promise<Date> {
    const member = await this.prisma.membership.findFirst({ where: { accountId: scope.accountId, userId: scope.userId }, select: { createdAt: true } });
    return member?.createdAt ?? new Date(0);
  }

  /**
   * Conversaciones sin leer de esta persona: las que marcó como no leídas y las que tienen mensajes de la persona
   * posteriores a su última lectura que la IA no contestó (ver `mensajeSinRespuestaDeIa`). Siempre dentro de la cuenta;
   * el alcance del asesor se aplica después con `baseWhere`.
   */
  private async unreadIds(scope: TenantScope): Promise<string[]> {
    const rows = await this.prisma.$queryRaw<{ id: string }[]>(Prisma.sql`
      SELECT c."id" FROM "Conversation" c
      LEFT JOIN "ConversationUserState" s ON s."conversationId" = c."id" AND s."userId" = ${scope.userId}
      LEFT JOIN "Membership" mb ON mb."accountId" = c."accountId" AND mb."userId" = ${scope.userId}
      WHERE c."accountId" = ${scope.accountId} AND c."status" <> 'RESOLVED'
        AND (s."markedUnread" = true OR EXISTS (
          SELECT 1 FROM "Message" m
          WHERE m."conversationId" = c."id" AND m."accountId" = ${scope.accountId}
            AND m."direction" = 'INBOUND' AND m."type" <> 'NOTE'
            AND m."createdAt" > COALESCE(s."lastReadAt", mb."createdAt", TIMESTAMP 'epoch')
            AND ${mensajeSinRespuestaDeIa}))`);
    return rows.map((r) => r.id);
  }

  /**
   * Cambia lo compartido por lo personal: `unreadCount` pasa a ser lo que esta persona no ha leído, y se añade si la marcó
   * como no leída (`markedUnread`) y si la fijó (`pinned`). El contador compartido de la conversación no sale de aquí.
   */
  private async withPersonalState<T extends { id: string; createdAt: Date; status: 'BOT' | 'OPEN' | 'RESOLVED' }>(scope: TenantScope, items: T[]) {
    if (items.length === 0) return [] as (T & { unreadCount: number; markedUnread: boolean; pinned: boolean; favorite: boolean; muted: boolean; mutedUntil: Date | null; draft: string | null; resolutionDueAt: Date | null; reminders: ReminderSummary })[];
    const ids = items.map((i) => i.id);
    const [states, since, sla, reminderRows] = await Promise.all([
      this.prisma.conversationUserState.findMany({
        where: { accountId: scope.accountId, userId: scope.userId, conversationId: { in: ids } },
        select: { conversationId: true, lastReadAt: true, markedUnread: true, pinnedAt: true, draft: true, favoritedAt: true, mutedUntil: true, mutedForever: true },
      }),
      this.memberSince(scope),
      this.slaConfig(scope),
      // Recordatorios del equipo: los que esperan su hora y los que fallaron (esos piden atención).
      this.prisma.scheduledReminder.findMany({
        where: { accountId: scope.accountId, conversationId: { in: ids }, status: { in: ['PENDING', 'SENDING', 'FAILED'] } },
        select: { conversationId: true, status: true, runAt: true },
        orderBy: { runAt: 'asc' },
      }),
    ]);
    const byConversation = new Map(states.map((s) => [s.conversationId, s]));
    const reminders = new Map<string, ReminderSummary>();
    for (const r of reminderRows) {
      const summary = reminders.get(r.conversationId) ?? { pending: 0, failed: 0, nextAt: null };
      if (r.status === 'FAILED') summary.failed++;
      else {
        summary.pending++;
        summary.nextAt ??= r.runAt;
      }
      reminders.set(r.conversationId, summary);
    }
    // Lo que esta persona no ha leído y la IA no contestó: la misma regla que la vista «No leídas» y el número del icono.
    const groups = await this.prisma.$queryRaw<{ conversationId: string; n: number }[]>(Prisma.sql`
      SELECT m."conversationId", COUNT(*)::int AS n
      FROM "Message" m
      JOIN "Conversation" c ON c."id" = m."conversationId"
      LEFT JOIN "ConversationUserState" s ON s."conversationId" = m."conversationId" AND s."userId" = ${scope.userId}
      WHERE m."accountId" = ${scope.accountId} AND m."conversationId" IN (${Prisma.join(ids)})
        AND m."direction" = 'INBOUND' AND m."type" <> 'NOTE'
        AND m."createdAt" > COALESCE(s."lastReadAt", ${since})
        AND ${mensajeSinRespuestaDeIa}
      GROUP BY m."conversationId"`);
    const unread = new Map(groups.map((g) => [g.conversationId, g.n]));
    const now = new Date();
    return items.map((item) => {
      const state = byConversation.get(item.id);
      return {
        ...item,
        unreadCount: unread.get(item.id) ?? 0,
        markedUnread: state?.markedUnread ?? false,
        pinned: !!state?.pinnedAt,
        favorite: !!state?.favoritedAt,
        muted: isMuted(state, now),
        mutedUntil: !state?.mutedForever && state?.mutedUntil && state.mutedUntil > now ? state.mutedUntil : null,
        draft: state?.draft ?? null,
        resolutionDueAt: resolutionDueAt(item.createdAt, sla.hours, item.status),
        // Con los tiempos apagados no se muestra ninguna hora límite de respuesta.
        ...(sla.enabled ? {} : { slaDueAt: null }),
        reminders: reminders.get(item.id) ?? { pending: 0, failed: 0, nextAt: null },
      };
    });
  }

  private baseWhere(scope: TenantScope): Prisma.ConversationWhereInput {
    const where: Prisma.ConversationWhereInput = { accountId: scope.accountId };
    // El asesor ve solo lo suyo.
    if (isAdvisorScoped(scope)) where.assigneeId = scope.userId;
    return where;
  }

  /** Lo que se ve en la bandeja normal y se cuenta: lo de personas bloqueadas va aparte, en «Bloqueados». */
  private visibleWhere(scope: TenantScope, incluirEliminados = false): Prisma.ConversationWhereInput {
    return { AND: [this.baseWhere(scope), { person: { blockedAt: null } }, incluirEliminados ? {} : { hiddenAt: null }] };
  }

  async list(params: ListConversationsParams) {
    const scope = TenantContext.current();
    const take = 40;
    const where: Prisma.ConversationWhereInput = {
      // Los chats eliminados no salen en la bandeja, salvo que se busque a la persona por su nombre o su número.
      AND: [params.blocked ? this.baseWhere(scope) : this.visibleWhere(scope, !!params.search?.trim()), await this.resolveView(params.view ?? 'all', scope)],
    };
    const and = where.AND as Prisma.ConversationWhereInput[];
    // Las archivadas de esta persona no salen en la lista normal; solo en su vista de archivadas.
    const archivedIds = await this.archivedIds(scope);
    if (params.blocked) and.push({ person: { blockedAt: { not: null } } }, ...(params.search?.trim() ? [] : [{ hiddenAt: null }]));
    else if (params.archived) and.push({ id: { in: archivedIds } });
    else if (archivedIds.length) and.push({ id: { notIn: archivedIds } });
    if (params.favorite) and.push({ id: { in: await this.favoriteIds(scope) } });
    // Canales y responsables aceptan varios («a,b»): pasa quien cumpla cualquiera de los elegidos; entre un filtro y otro se cruzan.
    const canales = etiquetasDelFiltro(params.channelId);
    if (canales.length) and.push({ channelId: { in: canales } });
    const responsables = etiquetasDelFiltro(params.assigneeId);
    if (responsables.length) and.push({ assigneeId: { in: responsables } });
    if (params.personId) and.push({ personId: params.personId });
    const etiquetas = etiquetasDelFiltro(params.tagId);
    if (etiquetas.length) and.push({ person: { tags: { some: { tagId: { in: etiquetas } } } } });
    // Etapas de embudo: un cliente puede estar en varios; basta con tener una oportunidad en cualquiera de las elegidas.
    const etapas = etiquetasDelFiltro(params.stageId);
    if (etapas.length) and.push({ person: { opportunities: { some: { stageId: { in: etapas } } } } });
    const term = params.search?.trim();
    if (term) and.push(condicionesDeBusqueda(term, scope.accountId));
    const orderBy: Prisma.ConversationOrderByWithRelationInput[] =
      params.sort === 'sla'
        ? [{ slaDueAt: { sort: 'asc', nulls: 'last' } }, { lastMessageAt: 'desc' }]
        : [{ lastMessageAt: 'desc' }, { id: 'desc' }];

    const include = {
      ...conversationInclude,
      // Solo el último mensaje (sin notas internas): la lista muestra quién lo escribió y las palomitas.
      messages: {
        where: { type: { not: 'NOTE' } },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: 1,
        select: { direction: true, senderType: true, senderUserId: true, type: true, status: true },
      },
    } satisfies Prisma.ConversationInclude;

    // Las fijadas de esta persona van siempre arriba (solo en la primera página) y no se repiten en el resto.
    const pinnedStates = await this.prisma.conversationUserState.findMany({
      where: { accountId: scope.accountId, userId: scope.userId, pinnedAt: { not: null } },
      orderBy: { pinnedAt: 'desc' },
      select: { conversationId: true },
    });
    const pinnedIds = pinnedStates.map((s) => s.conversationId);
    const pinned =
      !params.cursor && pinnedIds.length
        ? await this.prisma.conversation.findMany({ where: { AND: [where, { id: { in: pinnedIds } }] }, include })
        : [];
    pinned.sort((a, b) => pinnedIds.indexOf(a.id) - pinnedIds.indexOf(b.id));
    if (pinnedIds.length) and.push({ id: { notIn: pinnedIds } });

    const rows = await this.prisma.conversation.findMany({
      where,
      orderBy,
      take: take + 1,
      ...(params.cursor ? { cursor: { id: params.cursor }, skip: 1 } : {}),
      include,
    });
    const hasMore = rows.length > take;
    const crudos = [...pinned, ...rows.slice(0, take)].map(({ messages, ...conversation }) => ({ ...conversation, lastMessage: messages[0] ?? null }));
    // La fila muestra quién escribió el último mensaje: el nombre de la persona del equipo, «IA» o «Bot».
    const ids = [...new Set(crudos.map((c) => c.lastMessage?.senderUserId).filter((id): id is string => !!id))];
    const autores = ids.length ? new Map((await this.prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } })).map((u) => [u.id, u.name])) : new Map<string, string>();
    const items = crudos.map((c) => {
      if (!c.lastMessage) return c;
      const { senderUserId, ...resto } = c.lastMessage;
      return { ...c, lastMessage: { ...resto, senderName: senderUserId ? (autores.get(senderUserId) ?? null) : null } };
    });
    const withState = await this.withPersonalState(scope, items);
    const snippets = term ? await this.matchSnippets(scope, items, term) : new Map<string, string>();
    return { items: withState.map((i) => ({ ...i, matchSnippet: snippets.get(i.id) ?? null })), nextCursor: hasMore ? rows[take - 1].id : null };
  }

  /**
   * Para cada conversación de la página, el fragmento del mensaje más reciente donde aparece lo buscado. Solo se da cuando
   * la fila no lo muestra ya (el último mensaje no lo contiene): así se ve por qué apareció la conversación en la búsqueda.
   */
  private async matchSnippets(scope: TenantScope, items: { id: string; lastMessagePreview: string | null }[], term: string) {
    const result = new Map<string, string>();
    if (term.length < MIN_BUSQUEDA_EN_MENSAJES || items.length === 0) return result;
    const hits = await this.prisma.message.findMany({
      where: { accountId: scope.accountId, conversationId: { in: items.map((i) => i.id) }, type: { not: 'NOTE' }, body: { contains: term, mode: 'insensitive' } },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      distinct: ['conversationId'],
      select: { conversationId: true, body: true },
    });
    const preview = new Map(items.map((i) => [i.id, i.lastMessagePreview ?? '']));
    for (const hit of hits) {
      if (!hit.body || preview.get(hit.conversationId)?.toLowerCase().includes(term.toLowerCase())) continue;
      result.set(hit.conversationId, fragmentoAlrededor(hit.body, term));
    }
    return result;
  }

  /**
   * Página de conversaciones para la API pública: orden estable (último mensaje e id, sin la prioridad interna
   * de la bandeja, que cambia y rompería el cursor) y solo lo necesario: sin mensajes, vista previa ni resumen.
   */
  async listPage(params: { status?: ConversationStatus; personId?: string; cursor?: string; take?: number }) {
    const scope = TenantContext.current();
    const take = Math.min(params.take ?? 50, 100);
    const where: Prisma.ConversationWhereInput = { ...this.baseWhere(scope), ...noEsChatSilencioso };
    if (params.status) where.status = params.status;
    if (params.personId) where.personId = params.personId;
    const rows = await this.prisma.conversation.findMany({
      where,
      orderBy: [{ lastMessageAt: 'desc' }, { id: 'desc' }],
      take: take + 1,
      ...(params.cursor ? { cursor: { id: params.cursor }, skip: 1 } : {}),
      select: publicConversationSelect,
    });
    const hasMore = rows.length > take;
    const items = rows.slice(0, take);
    return { items, nextCursor: hasMore ? items[items.length - 1].id : null };
  }

  /** Una conversación de la cuenta para la API pública. */
  async findOne(conversationId: string) {
    const scope = TenantContext.current();
    const conversation = await this.prisma.conversation.findFirst({
      where: { id: conversationId, ...this.baseWhere(scope), ...noEsChatSilencioso },
      select: publicConversationSelect,
    });
    if (!conversation) throw new NotFoundException('Conversación no encontrada');
    return conversation;
  }

  /**
   * Página de mensajes de una conversación para la API pública, del más reciente al más antiguo.
   * Nunca incluye las notas internas ni las del sistema (tipo NOTE): son anotaciones del equipo, no parte
   * de lo que se dijo el cliente, el equipo y el agente.
   */
  async messagesPage(conversationId: string, params: { cursor?: string; take?: number }) {
    const scope = TenantContext.current();
    const conversation = await this.prisma.conversation.findFirst({
      where: { id: conversationId, ...this.baseWhere(scope), ...noEsChatSilencioso },
      select: { id: true },
    });
    if (!conversation) throw new NotFoundException('Conversación no encontrada');
    const take = Math.min(params.take ?? 50, 100);
    const rows = await this.prisma.message.findMany({
      where: { conversationId, accountId: scope.accountId, type: { not: 'NOTE' } },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: take + 1,
      ...(params.cursor ? { cursor: { id: params.cursor }, skip: 1 } : {}),
      select: publicMessageSelect,
    });
    const hasMore = rows.length > take;
    const items = rows.slice(0, take);
    return { items, nextCursor: hasMore ? items[items.length - 1].id : null };
  }

  /** Contador por vista (efecto Zeigarnik: lo pendiente a la vista). */
  async counts() {
    const scope = TenantContext.current();
    const archivedIds = await this.archivedIds(scope);
    const base: Prisma.ConversationWhereInput = { AND: [this.visibleWhere(scope), archivedIds.length ? { id: { notIn: archivedIds } } : {}] };
    const entries = await Promise.all(
      INBOX_VIEWS.map(async (view) => [view, await this.prisma.conversation.count({ where: { AND: [base, await this.resolveView(view, scope)] } })] as const),
    );
    // Cuántos chats tiene archivados esta persona (dentro de lo que ella puede ver): va en la burbuja de «Archivadas».
    const archived = archivedIds.length ? await this.prisma.conversation.count({ where: { AND: [this.visibleWhere(scope), { id: { in: archivedIds } }] } }) : 0;
    const blocked = await this.prisma.conversation.count({ where: { AND: [this.baseWhere(scope), { person: { blockedAt: { not: null } } }] } });
    return { ...(Object.fromEntries(entries) as Record<InboxView, number>), archived, blocked };
  }

  /** Las conversaciones que esta persona marcó como favoritas en esta cuenta. */
  private async favoriteIds(scope: TenantScope): Promise<string[]> {
    const states = await this.prisma.conversationUserState.findMany({
      where: { accountId: scope.accountId, userId: scope.userId, favoritedAt: { not: null } },
      select: { conversationId: true },
    });
    return states.map((s) => s.conversationId);
  }

  /** Cuántos favoritos tiene esta persona entre lo que puede ver, sin contar lo que archivó. */
  async countFavorites(): Promise<{ count: number }> {
    const scope = TenantContext.current();
    const favoriteIds = await this.favoriteIds(scope);
    if (favoriteIds.length === 0) return { count: 0 };
    const archivedIds = await this.archivedIds(scope);
    const count = await this.prisma.conversation.count({
      where: { AND: [this.visibleWhere(scope), { id: { in: favoriteIds } }, archivedIds.length ? { id: { notIn: archivedIds } } : {}] },
    });
    return { count };
  }

  /**
   * Cuántos chats tiene cada etiqueta (las listas de la barra de la Bandeja). Cuenta lo que esta persona puede ver y deja
   * fuera lo que archivó, igual que los contadores de las vistas. Las etiquetas sin chats salen con 0.
   */
  async countsByTag(): Promise<Record<string, number>> {
    const scope = TenantContext.current();
    const archivedIds = await this.archivedIds(scope);
    const base: Prisma.ConversationWhereInput = { AND: [this.visibleWhere(scope), archivedIds.length ? { id: { notIn: archivedIds } } : {}] };
    const tags = await this.prisma.tag.findMany({ where: { accountId: scope.accountId }, select: { id: true } });
    const entries = await Promise.all(
      tags.map(async (t) => [t.id, await this.prisma.conversation.count({ where: { AND: [base, { person: { tags: { some: { tagId: t.id } } } }] } })] as const),
    );
    return Object.fromEntries(entries);
  }

  /**
   * Cuántos chats abiertos tiene asignados cada asesor (para elegir a quién asignar). Cuenta lo que esta persona puede ver;
   * los asesores sin chats no salen (valen 0).
   */
  async countsByAssignee(): Promise<Record<string, number>> {
    const scope = TenantContext.current();
    const rows = await this.prisma.conversation.groupBy({
      by: ['assigneeId'],
      where: { AND: [this.visibleWhere(scope), { status: 'OPEN', assigneeId: { not: null } }] },
      _count: { _all: true },
    });
    return Object.fromEntries(rows.map((r) => [r.assigneeId as string, r._count._all]));
  }

  /** ¿La persona escribió por algún canal después de este momento? */
  async hasInboundSince(accountId: string, personId: string, since: Date): Promise<boolean> {
    return (await this.prisma.conversation.count({ where: { accountId, personId, lastInboundAt: { gt: since } } })) > 0;
  }

  /** De estos chats, los que la persona actual puede ver (un asesor solo ve lo suyo). Para listas que arma otro módulo. */
  async visibleIds(ids: string[]): Promise<string[]> {
    if (ids.length === 0) return [];
    const rows = await this.prisma.conversation.findMany({ where: { id: { in: ids }, ...this.baseWhere(TenantContext.current()) }, select: { id: true } });
    return rows.map((r) => r.id);
  }

  async get(conversationId: string) {
    const scope = TenantContext.current();
    const conversation = await this.prisma.conversation.findFirst({
      where: { id: conversationId, ...this.baseWhere(scope) },
      include: conversationInclude,
    });
    if (!conversation) throw new NotFoundException('Conversación no encontrada');
    const adapter = this.channels.adapter(conversation.channel.type);
    const windowExpiresAt =
      adapter.hasServiceWindow && conversation.lastInboundAt
        ? new Date(conversation.lastInboundAt.getTime() + SERVICE_WINDOW_MS)
        : null;
    // ¿Ya escribió antes a otro número de la cuenta?
    const otherChannels = await this.prisma.conversation.findMany({
      where: { accountId: scope.accountId, personId: conversation.personId, channelId: { not: conversation.channelId } },
      select: { channel: { select: { id: true, name: true, type: true, displayIdentifier: true } } },
      distinct: ['channelId'],
    });
    const [personal] = await this.withPersonalState(scope, [conversation]);
    const isOpen = !adapter.hasServiceWindow || (windowExpiresAt ? windowExpiresAt > new Date() : false);
    return {
      ...personal,
      window: {
        applies: adapter.hasServiceWindow,
        expiresAt: windowExpiresAt,
        isOpen,
      },
      send: sendState({
        identifiers: conversation.person.identifiers,
        accepted: adapter.recipientIdentifier,
        channelStatus: conversation.channel.status,
        windowOpen: isOpen,
        blocked: Boolean(conversation.person.blockedAt),
      }),
      otherChannels: otherChannels.map((c) => c.channel),
    };
  }

  /**
   * Pone en cada mensaje de una persona el nombre de quien lo escribió (`senderName`), leído de su usuario. Así el nombre sale aunque
   * esa persona no esté en la lista del equipo de la cuenta (administradores de plataforma o de agencia entran sin ser miembros).
   */
  private async conNombreDeAutor<T extends { senderUserId: string | null }>(rows: T[]): Promise<(T & { senderName: string | null })[]> {
    const ids = [...new Set(rows.map((r) => r.senderUserId).filter((id): id is string => !!id))];
    const users = ids.length ? await this.prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } }) : [];
    const nombres = new Map(users.map((u) => [u.id, u.name]));
    return rows.map((r) => ({ ...r, senderName: r.senderUserId ? (nombres.get(r.senderUserId) ?? null) : null }));
  }

  async messages(conversationId: string, before?: string) {
    await this.get(conversationId);
    const items = await this.prisma.message.findMany({
      where: { conversationId, ...(before ? { createdAt: { lt: new Date(before) } } : {}) },
      orderBy: { createdAt: 'desc' },
      take: 60,
      include: { reactions: { select: { emoji: true, actor: true } }, attachment: ADJUNTO_VISIBLE },
    });
    return this.conNombreDeAutor(items.reverse());
  }

  /**
   * El archivo de un mensaje recibido, pedido al canal en el momento. Imágenes, stickers, audios y videos, solo con un tipo
   * seguro de su clase (nunca algo que el navegador pueda ejecutar). Quien no tiene acceso a la conversación no llega aquí (`get`).
   */
  async getMedia(conversationId: string, messageId: string, paraGuardar = false): Promise<{ data: Uint8Array; mimeType: string }> {
    const scope = TenantContext.current();
    await this.get(conversationId);
    const message = await this.prisma.message.findFirst({
      where: { id: messageId, accountId: scope.accountId, conversationId },
      include: { attachment: true },
    });
    const attachment = message?.attachment;
    if (!attachment?.providerMediaId && !attachment?.storageRef) throw new NotFoundException('Este mensaje no tiene un archivo disponible');
    const permitidos = TIPOS_SEGUROS[attachment.kind];
    // Para guardarlo en un archivo de exportación (no se muestra en pantalla) valen todos los tipos, documentos incluidos.
    if (!permitidos && !paraGuardar) throw new UnprocessableEntityException('Este tipo de archivo no se puede abrir desde aquí');

    // Lo que envió el equipo está en el disco de la cuenta: no hace falta pedírselo a WhatsApp.
    if (attachment.storageRef) {
      const tipoGuardado = attachment.mimeType.split(';')[0].trim().toLowerCase();
      if (!paraGuardar && !permitidos?.includes(tipoGuardado)) throw new UnprocessableEntityException('El archivo no es de un tipo que se pueda mostrar');
      return { data: await this.storage.read(scope.accountId, attachment.storageRef), mimeType: tipoGuardado };
    }
    if (!attachment.providerMediaId) throw new NotFoundException('Este mensaje no tiene un archivo disponible');

    const conversation = await this.prisma.conversation.findFirstOrThrow({ where: { id: conversationId, accountId: scope.accountId }, include: { channel: true } });
    const adapter = this.channels.adapter(conversation.channel.type);
    if (!adapter.fetchMedia) throw new UnprocessableEntityException('Este canal todavía no entrega archivos');
    let file: { data: Uint8Array; mimeType: string };
    try {
      file = await adapter.fetchMedia(conversation.channel, attachment.providerMediaId);
    } catch (err) {
      throw new NotFoundException((err as Error).message);
    }
    const tipo = file.mimeType.split(';')[0].trim().toLowerCase();
    if (!paraGuardar && !permitidos?.includes(tipo)) throw new UnprocessableEntityException('El archivo no es de un tipo que se pueda mostrar');
    return { data: file.data, mimeType: tipo };
  }

  // ───────────── Acciones del asesor ─────────────

  async sendFromUser(
    conversationId: string,
    input: { type: 'TEXT' | 'NOTE' | 'TEMPLATE' | 'LOCATION'; body?: string; templateId?: string; values?: Record<string, string>; clientId?: string; replyToMessageId?: string; latitude?: number; longitude?: number; name?: string; address?: string },
    /** Archivo del encabezado elegido para este envío de plantilla. */
    templateFile?: UploadedMedia,
  ) {
    const scope = TenantContext.current();
    if (scope.role === 'VIEWER') throw new ForbiddenException('El observador no puede escribir');
    // Mismo envío repetido (conexión cortada, doble clic, reintento): se devuelve el mensaje que ya existe.
    if (input.clientId) {
      const ya = await this.prisma.message.findFirst({ where: { accountId: scope.accountId, conversationId, clientId: input.clientId } });
      if (ya) return ya;
    }
    const conversation = await this.get(conversationId);

    if (input.type === 'NOTE') {
      if (!input.body?.trim()) throw new BadRequestException('La nota está vacía');
      const note = await this.prisma.message.create({
        data: {
          accountId: scope.accountId,
          conversationId,
          direction: 'OUTBOUND',
          senderType: 'USER',
          senderUserId: scope.userId,
          type: 'NOTE',
          body: input.body.trim(),
          clientId: input.clientId,
          status: 'SENT',
        },
      });
      const [conNombre] = await this.conNombreDeAutor([note]);
      this.realtime.toAccount(scope.accountId, 'message.created', conNombre);
      return conNombre;
    }

    // Se avisa antes de crear el mensaje, en vez de dejarlo fallido.
    if (!conversation.send.canSend) {
      const reason = conversation.send.reason as SendBlock;
      throw new UnprocessableEntityException({ message: SEND_BLOCK_MESSAGES[reason], code: reason });
    }
    // Una ubicación es un mensaje libre, como el texto: solo se puede enviar con la ventana de 24 h abierta.
    if ((input.type === 'TEXT' || input.type === 'LOCATION') && !conversation.window.isOpen) {
      throw new UnprocessableEntityException({
        message: 'No se envió porque la ventana de 24 h cerró. Envía una plantilla.',
        code: 'WINDOW_CLOSED',
      });
    }
    // Una ubicación no lleva texto propio: sus coordenadas son el mensaje. `deliver` arma el texto con el nombre y la dirección.
    if (input.type === 'LOCATION') {
      if (typeof input.latitude !== 'number' || typeof input.longitude !== 'number') throw new BadRequestException('Faltan las coordenadas de la ubicación');
      const message = await this.entregarUbicacion(scope, conversationId, input as typeof input & { latitude: number; longitude: number });
      return this.registrarRespuestaHumana(conversationId, conversation, message, scope);
    }

    let body = input.body?.trim();
    let template: Extract<PreparedTemplate, { ok: true }> | undefined;
    if (input.type === 'TEMPLATE') {
      const prepared = await this.templates.prepare(scope.accountId, conversation.channelId, { id: input.templateId! }, () => input.values ?? {}, templateFile);
      if (!prepared.ok) throw new BadRequestException(prepared.reason);
      template = prepared;
      body = prepared.body;
    }
    if (!body) throw new BadRequestException('El mensaje está vacío');

    // Responder citando: el mensaje citado tiene que ser de esta conversación.
    let replyTo: ReplyTo | undefined;
    if (input.replyToMessageId && input.type === 'TEXT') {
      const quoted = await this.prisma.message.findFirst({ where: { id: input.replyToMessageId, accountId: scope.accountId, conversationId } });
      if (!quoted) throw new NotFoundException('El mensaje que quieres citar no está en esta conversación');
      replyTo = {
        id: quoted.id,
        externalId: quoted.externalId,
        preview: (quoted.body ?? vistaPreviaDelTipo(quoted.type, (quoted.payload ?? undefined) as Record<string, unknown> | undefined)).slice(0, 120),
        fromContact: quoted.direction === 'INBOUND',
      };
    }

    let message: Message;
    try {
      message = await this.deliver(scope.accountId, conversationId, {
        senderType: 'USER',
        senderUserId: scope.userId,
        type: input.type,
        body,
        replyTo,
        templateName: template?.name,
        templateLanguage: template?.language,
        templateComponents: template?.components,
        templateButtons: template?.buttons,
        templateMedia: template?.media,
        clientId: input.clientId,
      });
    } catch (e) {
      // Dos peticiones iguales a la vez: la segunda choca con el índice único y devuelve la que ganó.
      if (input.clientId && (e as { code?: string }).code === 'P2002') {
        const ya = await this.prisma.message.findFirst({ where: { accountId: scope.accountId, conversationId, clientId: input.clientId } });
        if (ya) return ya;
      }
      throw e;
    }

    return this.registrarRespuestaHumana(conversationId, conversation, message, scope);
  }

  /** Entrega la ubicación del asesor por el canal. Dos peticiones iguales a la vez devuelven el mismo mensaje. */
  private async entregarUbicacion(
    scope: ReturnType<typeof TenantContext.current>,
    conversationId: string,
    input: { latitude: number; longitude: number; name?: string; address?: string; clientId?: string },
  ): Promise<Message> {
    try {
      return await this.deliver(scope.accountId, conversationId, {
        senderType: 'USER',
        senderUserId: scope.userId,
        type: 'LOCATION',
        location: { latitude: input.latitude, longitude: input.longitude, name: input.name, address: input.address },
        clientId: input.clientId,
      });
    } catch (e) {
      if (input.clientId && (e as { code?: string }).code === 'P2002') {
        const ya = await this.prisma.message.findFirst({ where: { accountId: scope.accountId, conversationId, clientId: input.clientId } });
        if (ya) return ya;
      }
      throw e;
    }
  }

  /**
   * Envía un archivo (imagen, video, audio o documento) a la persona. Se comprueba y se guarda en la carpeta privada de
   * la cuenta, y de ahí se sube a WhatsApp. Las mismas reglas del texto: observador, canal y ventana de 24 h.
   */
  async sendAttachment(conversationId: string, input: { data: Uint8Array; mimeType: string; fileName?: string; caption?: string; clientId?: string; notaDeVoz?: boolean }) {
    const scope = TenantContext.current();
    if (scope.role === 'VIEWER') throw new ForbiddenException('El observador no puede escribir');
    // Se devuelve con su archivo: la pantalla reemplaza el mensaje que tenía por este.
    const yaEnviado = () => this.prisma.message.findFirst({ where: { accountId: scope.accountId, conversationId, clientId: input.clientId }, include: { attachment: ADJUNTO_VISIBLE } });
    if (input.clientId) {
      const ya = await yaEnviado();
      if (ya) return ya;
    }
    const conversation = await this.get(conversationId);
    if (!conversation.send.canSend) {
      const reason = conversation.send.reason as SendBlock;
      throw new UnprocessableEntityException({ message: SEND_BLOCK_MESSAGES[reason], code: reason });
    }
    if (!conversation.window.isOpen) {
      throw new UnprocessableEntityException({ message: 'No se envió porque la ventana de 24 h cerró. Envía una plantilla.', code: 'WINDOW_CLOSED' });
    }
    // Una grabación del navegador se convierte a la nota de voz de WhatsApp (OGG/Opus) antes de guardarse; el resto va tal cual.
    let data = input.data;
    if (input.notaDeVoz) {
      validarGrabacion({ mimeType: input.mimeType, data });
      data = await aNotaDeVoz(data);
    }
    const archivo = input.notaDeVoz
      ? validarSubida({ mimeType: 'audio/ogg', fileName: 'nota-de-voz.ogg', data })
      : validarSubida({ mimeType: input.mimeType, fileName: input.fileName, data });
    const storageRef = await this.reservarEspacioYGuardar(scope.accountId, data);
    let message: Message;
    try {
      message = await this.deliver(scope.accountId, conversationId, {
        senderType: 'USER',
        senderUserId: scope.userId,
        type: archivo.kind,
        // Los audios no llevan texto de pie: WhatsApp no lo admite.
        body: input.notaDeVoz ? undefined : input.caption?.trim() || undefined,
        clientId: input.clientId,
        media: { storageRef, mimeType: archivo.mimeType, fileName: archivo.fileName, sizeBytes: data.byteLength, data },
      });
    } catch (e) {
      // Si el mensaje llegó a crearse, su archivo se queda (el mensaje lo muestra); si no, quedaría huérfano en el disco.
      const creado = await this.prisma.messageAttachment.findFirst({ where: { accountId: scope.accountId, storageRef }, select: { id: true } }).catch(() => null);
      if (!creado) await this.storage.remove(scope.accountId, storageRef);
      if (input.clientId && (e as { code?: string }).code === 'P2002') {
        const ya = await yaEnviado();
        if (ya) return ya;
      }
      throw e;
    } finally {
      this.liberarEspacio(scope.accountId, data.byteLength);
    }
    // Los documentos que se suben desde el equipo quedan en la biblioteca para reusarlos (comparten el archivo del disco). Fotos, videos, audios y notas de
    // voz son de un solo uso y un envío fallido todavía no cuenta: el reintento no deja repetidos.
    if (!input.notaDeVoz && archivo.kind === 'DOCUMENT' && message.status !== 'FAILED') {
      await this.agregarABiblioteca(scope.accountId, { kind: archivo.kind, mimeType: archivo.mimeType, fileName: archivo.fileName, sizeBytes: data.byteLength, storageRef });
    }
    return this.registrarRespuestaHumana(conversationId, conversation, message, scope);
  }

  /**
   * Envía a la persona un archivo que ya está en la biblioteca de la cuenta, sin volver a subirlo. Mismas reglas que un
   * archivo nuevo (observador, canal, ventana de 24 h, repetición del mismo envío), pero no ocupa espacio nuevo.
   */
  async sendFromLibrary(conversationId: string, fileId: string, input: { caption?: string; clientId?: string }) {
    const scope = TenantContext.current();
    if (scope.role === 'VIEWER') throw new ForbiddenException('El observador no puede escribir');
    if (input.clientId) {
      const ya = await this.prisma.message.findFirst({ where: { accountId: scope.accountId, conversationId, clientId: input.clientId }, include: { attachment: ADJUNTO_VISIBLE } });
      if (ya) return ya;
    }
    const conversation = await this.get(conversationId);
    if (!conversation.send.canSend) {
      const reason = conversation.send.reason as SendBlock;
      throw new UnprocessableEntityException({ message: SEND_BLOCK_MESSAGES[reason], code: reason });
    }
    if (!conversation.window.isOpen) {
      throw new UnprocessableEntityException({ message: 'No se envió porque la ventana de 24 h cerró. Envía una plantilla.', code: 'WINDOW_CLOSED' });
    }
    const archivo = await this.prisma.messageAttachment.findFirst({ where: { id: fileId, accountId: scope.accountId, messageId: null, storageRef: { not: null }, status: 'READY', mimeType: { not: 'image/webp' } } });
    if (!archivo?.storageRef) throw new NotFoundException('Ese archivo ya no está en la biblioteca');
    const data = await this.storage.read(scope.accountId, archivo.storageRef);
    const message = await this.deliver(scope.accountId, conversationId, {
      senderType: 'USER',
      senderUserId: scope.userId,
      type: archivo.kind,
      // Los audios no llevan texto de pie: WhatsApp no lo admite.
      body: archivo.kind === 'AUDIO' ? undefined : input.caption?.trim() || undefined,
      clientId: input.clientId,
      media: { storageRef: archivo.storageRef, mimeType: archivo.mimeType, fileName: archivo.fileName ?? 'archivo', sizeBytes: archivo.sizeBytes ?? data.byteLength, data },
    });
    return this.registrarRespuestaHumana(conversationId, conversation, message, scope);
  }

  /**
   * Envía a la persona un sticker de la cuenta (WebP ya guardado, sin volver a subirlo). Mismas reglas que cualquier envío:
   * observador, canal, ventana de 24 h y repetición del mismo envío. Un sticker no lleva texto.
   */
  async sendSticker(conversationId: string, stickerId: string, input: { clientId?: string }) {
    const scope = TenantContext.current();
    if (scope.role === 'VIEWER') throw new ForbiddenException('El observador no puede escribir');
    if (input.clientId) {
      const ya = await this.prisma.message.findFirst({ where: { accountId: scope.accountId, conversationId, clientId: input.clientId }, include: { attachment: ADJUNTO_VISIBLE } });
      if (ya) return ya;
    }
    const conversation = await this.get(conversationId);
    if (!conversation.send.canSend) {
      const reason = conversation.send.reason as SendBlock;
      throw new UnprocessableEntityException({ message: SEND_BLOCK_MESSAGES[reason], code: reason });
    }
    if (!conversation.window.isOpen) {
      throw new UnprocessableEntityException({ message: 'No se envió porque la ventana de 24 h cerró. Envía una plantilla.', code: 'WINDOW_CLOSED' });
    }
    const sticker = await this.prisma.messageAttachment.findFirst({ where: { id: stickerId, accountId: scope.accountId, messageId: null, kind: 'IMAGE', mimeType: 'image/webp', storageRef: { not: null }, status: 'READY' } });
    if (!sticker?.storageRef) throw new NotFoundException('Ese sticker ya no existe');
    const data = await this.storage.read(scope.accountId, sticker.storageRef);
    // Un sticker guardado antes de que se pidiera el tamaño puede no medir 512×512: Meta lo rechazaría delante del cliente. Se avisa antes de enviar.
    const medidas = dimensionesWebp(data);
    if (medidas && (medidas.ancho !== LADO_STICKER || medidas.alto !== LADO_STICKER)) {
      throw new UnprocessableEntityException({ message: avisoDeTamano(medidas.ancho, medidas.alto), code: 'STICKER_SIZE' });
    }
    const message = await this.deliver(scope.accountId, conversationId, {
      senderType: 'USER',
      senderUserId: scope.userId,
      type: 'IMAGE',
      sticker: true,
      clientId: input.clientId,
      media: { storageRef: sticker.storageRef, mimeType: 'image/webp', fileName: sticker.fileName ?? 'sticker.webp', sizeBytes: sticker.sizeBytes ?? data.byteLength, data },
    });
    return this.registrarRespuestaHumana(conversationId, conversation, message, scope);
  }

  /**
   * Reenvía mensajes de un chat a uno o varios chats. Cada copia es un envío normal (mismas reglas de observador, canal, ventana de 24 h y
   * repetición); un chat que no puede recibir se avisa sin frenar a los demás. Los mensajes salen en el orden en que se crearon.
   */
  async forwardMessages(originId: string, input: { messageIds: string[]; destinationIds: string[]; clientId: string }): Promise<{ results: ResultadoDeReenvio[] }> {
    const scope = TenantContext.current();
    if (scope.role === 'VIEWER') throw new ForbiddenException('El observador no puede escribir');
    const messageIds = [...new Set(input.messageIds)];
    const destinationIds = [...new Set(input.destinationIds)];
    if (!messageIds.length || messageIds.length > MAX_MENSAJES_REENVIO) throw new BadRequestException(`Elige entre 1 y ${MAX_MENSAJES_REENVIO} mensajes para reenviar`);
    if (!destinationIds.length || destinationIds.length > MAX_CHATS_REENVIO) throw new BadRequestException(`Elige entre 1 y ${MAX_CHATS_REENVIO} chats de destino`);
    if (destinationIds.includes(originId)) throw new BadRequestException('No se puede reenviar al mismo chat');
    await this.get(originId);
    const mensajes = await this.prisma.message.findMany({
      where: { accountId: scope.accountId, conversationId: originId, id: { in: messageIds } },
      include: { attachment: true },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
    if (mensajes.length !== messageIds.length) throw new NotFoundException('Alguno de los mensajes ya no existe en este chat');
    if (mensajes.some((m) => !esReenviable(m))) throw new UnprocessableEntityException('Alguno de los mensajes no se puede reenviar: las notas internas, las plantillas, los mensajes que no se enviaron y los archivos que ya no están disponibles quedan fuera');

    // Los archivos se leen a memoria y salen a varios chats a la vez: se pone un tope al peso total para no tumbar el servidor.
    if (mensajes.reduce((suma, m) => suma + (m.attachment?.sizeBytes ?? 0), 0) > MAX_PESO_POR_REENVIO) {
      throw new PayloadTooLargeException(`Elegiste demasiados archivos pesados: reenvía hasta ${MAX_PESO_POR_REENVIO / (1024 * 1024)} MB a la vez, en tandas`);
    }

    // Cada archivo se obtiene una sola vez, aunque vaya a varios chats: el del equipo ya está en el disco; el del cliente se pide a WhatsApp y se guarda.
    // Lo que se guarda de nuevo se anota para soltar su espacio reservado y borrarlo si ningún mensaje llegó a usarlo.
    const archivos = new Map<string, Promise<MediaParaEnviar | { error: string }>>();
    const guardadosNuevos: { storageRef: string; bytes: number }[] = [];
    const archivoDe = (m: (typeof mensajes)[number]) => {
      let promesa = archivos.get(m.id);
      if (!promesa) {
        promesa = this.archivoParaReenviar(scope.accountId, originId, m.attachment!, guardadosNuevos)
          .then((media) => this.ajustarAlTopeDeMeta(scope.accountId, m.type as ClaseDeArchivo, esSticker(m), media, guardadosNuevos))
          .catch((err: Error) => {
          // El detalle (rutas, errores de red) queda en el registro; a la persona le llega solo el motivo en sencillo.
          this.logger.warn(`No se pudo obtener el archivo del mensaje ${m.id} para reenviarlo: ${err.message}`);
          // Los avisos propios (pesa demasiado, no se pudo comprimir, sin espacio) se dicen tal cual; lo demás, en genérico.
          return { error: err instanceof HttpException ? err.message : 'El archivo ya no está disponible' };
        });
        archivos.set(m.id, promesa);
      }
      return promesa;
    };

    const aUnChat = async (destinoId: string): Promise<ResultadoDeReenvio> => {
      const bloqueado = (code: string, message: string): ResultadoDeReenvio => ({ conversationId: destinoId, sent: 0, failed: [], blocked: { code, message } });
      let conversation: Awaited<ReturnType<InboxService['get']>>;
      try {
        conversation = await this.get(destinoId);
      } catch {
        return bloqueado('NOT_FOUND', 'Ese chat ya no existe o no tienes acceso');
      }
      if (!conversation.send.canSend) {
        const reason = conversation.send.reason as SendBlock;
        return bloqueado(reason, SEND_BLOCK_MESSAGES[reason]);
      }
      if (!conversation.window.isOpen) return bloqueado('WINDOW_CLOSED', 'No se envió porque la ventana de 24 h cerró. Envía una plantilla.');

      let sent = 0;
      const failed: { messageId: string; reason: string }[] = [];
      let ultimo: Message | undefined;
      for (const m of mensajes) {
        const clientId = clientIdDeReenvio(input.clientId, m.id);
        try {
          // Si esta misma copia ya existe (la petición se repitió), no se vuelve a mandar; se cuenta según cómo quedó.
          const ya = await this.prisma.message.findFirst({ where: { accountId: scope.accountId, conversationId: destinoId, clientId }, select: { id: true, status: true, error: true } });
          if (ya) {
            if (ya.status === 'FAILED') failed.push({ messageId: m.id, reason: ya.error ?? 'WhatsApp no aceptó el mensaje' });
            else if (ya.status === 'PENDING') failed.push({ messageId: m.id, reason: 'Todavía se está enviando: revisa el chat en unos segundos' });
            else sent++;
            continue;
          }
          const sticker = esSticker(m);
          let media: MediaParaEnviar | undefined;
          if (m.attachment) {
            const archivo = await archivoDe(m);
            if ('error' in archivo) {
              failed.push({ messageId: m.id, reason: archivo.error });
              continue;
            }
            media = archivo;
          }
          // Los audios y los stickers no llevan texto: WhatsApp no lo admite.
          const conTexto = m.type !== 'AUDIO' && !sticker;
          const enviado = await this.deliver(scope.accountId, destinoId, {
            senderType: 'USER',
            senderUserId: scope.userId,
            type: m.type as 'TEXT' | ClaseDeArchivo,
            body: conTexto ? m.body?.trim() || undefined : undefined,
            clientId,
            forwarded: true,
            ...(sticker ? { sticker: true } : {}),
            ...(media ? { media } : {}),
          });
          if (enviado.status === 'FAILED') failed.push({ messageId: m.id, reason: enviado.error ?? 'WhatsApp no aceptó el mensaje' });
          else {
            sent++;
            ultimo = enviado;
          }
        } catch (err) {
          // Una petición igual, a la vez, ya creó este mismo mensaje: no es un fallo.
          if ((err as { code?: string }).code === 'P2002') {
            sent++;
            continue;
          }
          this.logger.warn(`No se pudo reenviar el mensaje ${m.id} al chat ${destinoId}: ${(err as Error).message}`);
          failed.push({ messageId: m.id, reason: 'No se pudo enviar este mensaje' });
        }
      }
      // Que el equipo reenvíe cuenta como responder en ese chat (pausa al bot, quita la espera), igual que cualquier envío.
      if (ultimo) await this.registrarRespuestaHumana(destinoId, conversation, ultimo, scope).catch((err: Error) => this.logger.warn(`No se actualizó el chat ${destinoId} tras reenviar: ${err.message}`));
      return { conversationId: destinoId, sent, failed };
    };

    try {
      return { results: await Promise.all(destinationIds.map(aUnChat)) };
    } finally {
      // Igual que al enviar un archivo nuevo: el espacio reservado se suelta (lo usado ya cuenta en la base) y el archivo que ningún mensaje usó no se queda en el disco.
      for (const { storageRef, bytes } of guardadosNuevos) {
        this.liberarEspacio(scope.accountId, bytes);
        const enUso = await this.prisma.messageAttachment.findFirst({ where: { accountId: scope.accountId, storageRef }, select: { id: true } }).catch(() => 'error' as const);
        if (enUso === null) await this.storage.remove(scope.accountId, storageRef).catch(() => undefined);
      }
    }
  }

  /**
   * Meta pone tope por clase (imagen 5 MB, audio y video 16 MB, documento 100 MB) y lo mide al subir el archivo. Un archivo que lo pasa
   * no se puede enviar tal cual: un video de hasta 100 MB se comprime para que quepa (una sola vez, aunque vaya a varios chats); lo demás
   * se rechaza con su tope. Un mp4 no se puede mandar como documento: Meta no lo admite entre sus tipos de documento.
   */
  private async ajustarAlTopeDeMeta(accountId: string, kind: ClaseDeArchivo, sticker: boolean, media: MediaParaEnviar, guardados: { storageRef: string; bytes: number }[]): Promise<MediaParaEnviar> {
    const bytes = media.data.byteLength;
    if (sticker || bytes <= limiteDeClase(kind)) return media;
    if (kind !== 'VIDEO') throw new PayloadTooLargeException(`El archivo pesa demasiado: el máximo para este tipo es ${enMB(limiteDeClase(kind))} MB`);
    if (bytes > MAX_VIDEO_A_COMPRIMIR) throw new PayloadTooLargeException(`El video pesa demasiado para reenviarlo: el máximo es ${enMB(MAX_VIDEO_A_COMPRIMIR)} MB`);
    const data = await comprimirVideo(media.data, limiteDeClase('VIDEO'));
    const storageRef = await this.reservarEspacioYGuardar(accountId, data);
    guardados.push({ storageRef, bytes: data.byteLength });
    const sinExtension = media.fileName.replace(/\.[^./\\]+$/, '');
    return { ...media, storageRef, data, sizeBytes: data.byteLength, mimeType: 'video/mp4', fileName: nombreSeguro(`${sinExtension}.mp4`, 'video/mp4') };
  }

  /** El archivo de un mensaje listo para enviarlo de nuevo. Si lo guarda de nuevo en el disco, lo anota en `guardados`. */
  private async archivoParaReenviar(accountId: string, originId: string, adjunto: { storageRef: string | null; providerMediaId: string | null; mimeType: string; fileName: string | null; sizeBytes: number | null }, guardados: { storageRef: string; bytes: number }[]): Promise<MediaParaEnviar> {
    if (adjunto.storageRef) {
      const data = await this.storage.read(accountId, adjunto.storageRef);
      return { storageRef: adjunto.storageRef, mimeType: adjunto.mimeType, fileName: adjunto.fileName ?? 'archivo', sizeBytes: adjunto.sizeBytes ?? data.byteLength, data };
    }
    if (!adjunto.providerMediaId) throw new Error('el mensaje no tiene archivo');
    const conversation = await this.prisma.conversation.findFirstOrThrow({ where: { id: originId, accountId }, include: { channel: true } });
    const adapter = this.channels.adapter(conversation.channel.type);
    if (!adapter.fetchMedia) throw new Error('este canal no entrega archivos');
    const archivo = await adapter.fetchMedia(conversation.channel, adjunto.providerMediaId);
    const storageRef = await this.reservarEspacioYGuardar(accountId, archivo.data);
    guardados.push({ storageRef, bytes: archivo.data.byteLength });
    return { storageRef, mimeType: archivo.mimeType.split(';')[0].trim().toLowerCase() || adjunto.mimeType, fileName: adjunto.fileName ?? 'archivo', sizeBytes: archivo.data.byteLength, data: archivo.data };
  }

  /** Agrega un archivo a la biblioteca de la cuenta. Si no se puede, no pasa nada: lo importante (el envío) ya salió. */
  private async agregarABiblioteca(accountId: string, f: { kind: ClaseDeArchivo; mimeType: string; fileName: string; sizeBytes: number; storageRef: string }) {
    try {
      await this.prisma.messageAttachment.create({ data: { accountId, kind: f.kind, mimeType: f.mimeType, fileName: f.fileName, sizeBytes: f.sizeBytes, storageRef: f.storageRef, status: 'READY' } });
    } catch (e) {
      this.logger.warn(`No se pudo agregar un archivo enviado a la biblioteca (cuenta ${accountId}): ${(e as Error).message}`);
    }
  }

  private readonly logger = new Logger(InboxService.name);

  /** Subidas en curso del servidor: tope de archivos a la vez y espacio reservado por cuenta mientras se envían. */
  readonly subidas = new UploadGate();
  private readonly espacioReservado = new Map<string, number>();

  /** Suelta el espacio que se había reservado para una subida (cuando ya cuenta en la base, o cuando se descartó). */
  liberarEspacio(accountId: string, bytes: number): void {
    this.espacioReservado.set(accountId, Math.max(0, (this.espacioReservado.get(accountId) ?? 0) - bytes));
  }

  /**
   * Comprueba que la cuenta tenga espacio, lo reserva y guarda el archivo, todo en un solo paso por cuenta: dos subidas a
   * la vez no pueden pasarse del tope juntas. La reserva se libera cuando el envío termina (entonces ya cuenta en la base).
   */
  reservarEspacioYGuardar(accountId: string, data: Uint8Array): Promise<string> {
    return this.subidas.exclusive(`cuota:${accountId}`, async () => {
      // Se cuenta cada archivo guardado una sola vez: un mensaje y su copia en la biblioteca comparten el mismo archivo.
      const guardados = await this.prisma.messageAttachment.groupBy({ by: ['storageRef'], where: { accountId, storageRef: { not: null } }, _max: { sizeBytes: true } });
      const usado = guardados.reduce((suma, g) => suma + (g._max.sizeBytes ?? 0), 0);
      const reservado = this.espacioReservado.get(accountId) ?? 0;
      if (usado + reservado + data.byteLength > MAX_ALMACENADO_POR_CUENTA) {
        throw new PayloadTooLargeException('La cuenta llegó al límite de espacio para archivos. Borra archivos de la biblioteca para seguir enviando.');
      }
      this.espacioReservado.set(accountId, reservado + data.byteLength);
      try {
        return await this.storage.save(accountId, data);
      } catch (e) {
        this.espacioReservado.set(accountId, reservado);
        throw e;
      }
    });
  }

  /** Lo que pasa cuando una persona del equipo responde: corta el SLA, pausa a la IA y toma la conversación si nadie la tenía. */
  private async registrarRespuestaHumana(
    conversationId: string,
    conversation: Awaited<ReturnType<InboxService['get']>>,
    message: Message,
    scope: TenantScope,
  ): Promise<Message> {
    const now = new Date();
    const wasAwaiting = conversation.awaitingSince;
    // En modo entrenamiento la IA solo propone (no responde sola): que una persona envíe no la pausa.
    const entrenando = conversation.aiState === 'ATTENDING' && !!(await this.prisma.aiAgentConfig.findUnique({ where: { accountId: scope.accountId }, select: { trainingMode: true } }))?.trainingMode;
    const pausaLaIa = conversation.aiState === 'ATTENDING' && !entrenando;
    const updated = await this.prisma.conversation.update({
      where: { id: conversationId },
      data: {
        awaitingSince: null,
        slaDueAt: null,
        unreadCount: 0,
        status: 'OPEN',
        firstResponseAt: conversation.firstResponseAt ?? now,
        hiddenAt: null,
        aiState: pausaLaIa ? 'PAUSED' : conversation.aiState,
        assigneeId: conversation.assigneeId ?? scope.userId,
      },
      include: conversationInclude,
    });
    this.realtime.toAccount(scope.accountId, 'conversation.updated', updated);
    if (pausaLaIa) {
      await this.addSystemNote(scope.accountId, conversationId, `⏸️ Redzy se pausó porque ${await this.actorName(scope.userId)} respondió en el chat.`);
    }
    // Quien responde ya leyó la conversación (para los demás sigue como estaba).
    await this.savePersonalState(conversationId, { lastReadAt: new Date(), markedUnread: false });
    await this.events.publish(scope.accountId, 'message.sent', {
      conversationId,
      messageId: message.id,
      senderType: 'USER',
      userId: scope.userId,
      respondedWithinSla: wasAwaiting && conversation.slaDueAt ? now <= conversation.slaDueAt : null,
    });
    return message;
  }

  /**
   * Estado personal de esta persona sobre la conversación. Si todavía no tenía registro, nace «leído hasta que entró al
   * equipo» para que fijar o marcar no borre lo que tenía sin leer. Solo avisa a las pantallas de esta persona.
   */
  private async savePersonalState(conversationId: string, data: { lastReadAt?: Date; markedUnread?: boolean; pinnedAt?: Date | null; archivedAt?: Date | null; draft?: string | null; favoritedAt?: Date | null; mutedUntil?: Date | null; mutedForever?: boolean }) {
    const scope = TenantContext.current();
    await this.prisma.conversationUserState.upsert({
      where: { userId_conversationId: { userId: scope.userId, conversationId } },
      update: data,
      create: { accountId: scope.accountId, userId: scope.userId, conversationId, ...data, lastReadAt: data.lastReadAt ?? (await this.memberSince(scope)) },
    });
    this.realtime.toUser(scope.userId, 'conversation.updated', { id: conversationId });
  }

  /** Leído por esta persona. Lo de los demás no cambia (D6). */
  async markRead(conversationId: string) {
    await this.get(conversationId);
    await this.savePersonalState(conversationId, { lastReadAt: new Date(), markedUnread: false });
  }

  /** Igual que «marcar como no leída», pero para una persona concreta y sin una petición en curso (la usa el programador). */
  async markUnreadFor(accountId: string, userId: string, conversationId: string) {
    const since = (await this.prisma.membership.findFirst({ where: { accountId, userId }, select: { createdAt: true } }))?.createdAt ?? new Date(0);
    await this.prisma.conversationUserState.upsert({
      where: { userId_conversationId: { userId, conversationId } },
      update: { markedUnread: true },
      create: { accountId, userId, conversationId, markedUnread: true, lastReadAt: since },
    });
    this.realtime.toUser(userId, 'conversation.updated', { id: conversationId });
  }

  /** La deja marcada como no leída para esta persona (punto sin número). */
  async markUnread(conversationId: string) {
    await this.get(conversationId);
    await this.savePersonalState(conversationId, { markedUnread: true });
  }

  /** Fija o suelta la conversación en la lista de esta persona. Hay un máximo de fijadas por persona. */
  async setPinned(conversationId: string, pinned: boolean) {
    const scope = TenantContext.current();
    await this.get(conversationId);
    if (pinned) {
      const already = await this.prisma.conversationUserState.count({
        where: { accountId: scope.accountId, userId: scope.userId, pinnedAt: { not: null }, conversationId: { not: conversationId } },
      });
      if (already >= MAX_PINNED) {
        throw new UnprocessableEntityException({ message: `Puedes fijar hasta ${MAX_PINNED} conversaciones. Suelta alguna para fijar esta.`, code: 'PIN_LIMIT' });
      }
    }
    await this.savePersonalState(conversationId, { pinnedAt: pinned ? new Date() : null });
  }

  /**
   * Silencia la conversación para esta persona (8 horas, 1 semana o siempre) o le devuelve el sonido (`null`). Un
   * silencio por tiempo deja de contar solo al vencer. Sin tono ni push, pero la conversación sigue en la lista y cuenta
   * sus no leídos. El observador no puede.
   */
  async setMuted(conversationId: string, duration: MuteDuration | null) {
    const scope = TenantContext.current();
    if (scope.role === 'VIEWER') throw new ForbiddenException('El observador no puede silenciar conversaciones');
    await this.get(conversationId);
    if (duration === null) await this.savePersonalState(conversationId, { mutedUntil: null, mutedForever: false });
    else if (duration === 'always') await this.savePersonalState(conversationId, { mutedUntil: null, mutedForever: true });
    else if (typeof duration === 'object') await this.savePersonalState(conversationId, { mutedUntil: new Date(Date.now() + duration.hours * 3_600_000), mutedForever: false });
    else await this.savePersonalState(conversationId, { mutedUntil: new Date(Date.now() + MUTE_MS[duration]), mutedForever: false });
  }

  /** Marca o quita la estrella de favorito de esta persona. El observador no puede. */
  async setFavorite(conversationId: string, favorite: boolean) {
    const scope = TenantContext.current();
    if (scope.role === 'VIEWER') throw new ForbiddenException('El observador no puede marcar favoritos');
    await this.get(conversationId);
    await this.savePersonalState(conversationId, { favoritedAt: favorite ? new Date() : null });
  }

  /**
   * De estas personas, quiénes tienen la conversación silenciada ahora. Lo usan los avisos push para no avisar a quien la
   * silenció. Va por cuenta y conversación (nunca mira otra cuenta).
   */
  async silencedUsers(accountId: string, conversationId: string, userIds: string[]): Promise<Set<string>> {
    if (userIds.length === 0) return new Set();
    const states = await this.prisma.conversationUserState.findMany({
      where: { accountId, conversationId, userId: { in: userIds } },
      select: { userId: true, mutedUntil: true, mutedForever: true },
    });
    const now = new Date();
    return new Set(states.filter((s) => isMuted(s, now)).map((s) => s.userId));
  }

  /**
   * Guarda el borrador de respuesta de esta persona (el texto escrito y sin enviar). Un texto vacío lo borra. Es personal:
   * lo ve en la lista de cualquiera de sus dispositivos y no lo ve nadie más.
   */
  async setDraft(conversationId: string, text: string) {
    await this.get(conversationId);
    await this.savePersonalState(conversationId, { draft: text.trim() === '' ? null : text });
  }

  /** Archiva o desarchiva la conversación en la lista de esta persona. Al archivar se suelta de fijadas. */
  async setArchived(conversationId: string, archived: boolean) {
    await this.get(conversationId);
    await this.savePersonalState(conversationId, archived ? { archivedAt: new Date(), pinnedAt: null } : { archivedAt: null });
  }

  /**
   * Bloquea o desbloquea a la persona de esta conversación. En el CRM siempre queda hecho (no se le escribe, no suena su
   * chat, el bot no le responde) y sale de la bandeja normal. Además se intenta bloquearla en el canal de origen; si la
   * plataforma no lo permite, queda un aviso en cada conversación de la persona para que se bloquee allí a mano.
   */
  async setBlocked(conversationId: string, blocked: boolean) {
    const scope = TenantContext.current();
    if (scope.role === 'VIEWER') throw new ForbiddenException('El observador no puede bloquear contactos');
    const current = await this.prisma.conversation.findFirst({ where: { id: conversationId, ...this.baseWhere(scope) }, select: { personId: true } });
    if (!current) throw new NotFoundException('Conversación no encontrada');
    await this.prisma.person.update({
      where: { id: current.personId },
      data: blocked ? { blockedAt: new Date(), blockedById: scope.userId } : { blockedAt: null, blockedById: null },
    });
    const conversations = await this.prisma.conversation.findMany({
      where: { accountId: scope.accountId, personId: current.personId },
      include: { channel: true, person: { include: { identifiers: true } } },
    });
    const results: { conversationId: string; channel: string; ok: boolean; reason?: string }[] = [];
    // Un solo intento por canal, aunque la persona tenga varias conversaciones en él.
    const porCanal = new Map<string, { ok: boolean; reason?: string }>();
    for (const c of conversations) {
      let res = porCanal.get(c.channelId);
      if (!res) {
        const adapter = this.channels.adapter(c.channel.type);
        const recipient = pickRecipient(c.person.identifiers, adapter.recipientIdentifier)?.value ?? null;
        res = await this.channels.blockInChannel(c.channel, recipient, blocked);
        porCanal.set(c.channelId, res);
      }
      const canal = CANAL_NOMBRE[c.channel.type] ?? c.channel.name;
      const hecho = blocked ? 'bloqueado' : 'desbloqueado';
      const texto = res.ok
        ? `Contacto ${hecho} en el CRM y en ${canal}.`
        : `Contacto ${hecho} en el CRM. No se pudo ${blocked ? 'bloquearlo' : 'desbloquearlo'} en ${canal}: ${res.reason}. Hazlo directamente en ${canal} si quieres que tampoco pueda escribirte allí.`;
      await this.addSystemNote(scope.accountId, c.id, texto);
      results.push({ conversationId: c.id, channel: canal, ok: res.ok, reason: res.reason });
      await this.emitConversation(scope.accountId, c.id);
    }
    return { blocked, channels: [...new Map(results.map((r) => [r.channel, r])).values()].map(({ channel, ok, reason }) => ({ channel, ok, reason })) };
  }

  /**
   * Limpia una conversación para todo el equipo y sin vuelta atrás: sus mensajes, recordatorios, resumen y marcas de
   * pendiente, y además las etiquetas y las notas de la ficha de la persona. El chat sigue en la bandeja, vacío, y el
   * contacto no se toca. Las oportunidades y tareas que apuntaban al chat se quedan, sin borrarse.
   */
  private async limpiarChat(scope: TenantScope, conversationId: string, extra: Prisma.ConversationUpdateInput = {}) {
    if (!['OWNER', 'ADMIN', 'MANAGER'].includes(scope.role)) throw new ForbiddenException('Solo quien gestiona el equipo puede vaciar o eliminar chats');
    const current = await this.prisma.conversation.findFirst({ where: { id: conversationId, ...this.baseWhere(scope) }, select: { id: true, personId: true } });
    if (!current) throw new NotFoundException('Conversación no encontrada');
    const { accountId } = scope;
    await this.prisma.$transaction([
      this.prisma.message.deleteMany({ where: { accountId, conversationId } }),
      this.prisma.scheduledReminder.deleteMany({ where: { accountId, conversationId } }),
      this.prisma.conversationUserState.updateMany({ where: { accountId, conversationId }, data: { draft: null, markedUnread: false } }),
      this.prisma.personTag.deleteMany({ where: { personId: current.personId, person: { accountId } } }),
      this.prisma.personNote.deleteMany({ where: { accountId, personId: current.personId } }),
      this.prisma.conversation.update({
        where: { id: conversationId },
        data: { lastMessagePreview: null, unreadCount: 0, awaitingSince: null, slaDueAt: null, summary: null, ...extra },
      }),
    ]);
    return current;
  }

  /** «Vaciar chat»: deja la conversación limpia pero en la bandeja; el contacto sigue ahí. */
  async clearChat(conversationId: string) {
    const scope = TenantContext.current();
    await this.limpiarChat(scope, conversationId);
    await this.emitConversation(scope.accountId, conversationId);
    return { ok: true };
  }

  /**
   * «Eliminar chat»: lo vacía todo y lo saca de la bandeja, como en WhatsApp. No aparece de nuevo salvo que se busque a la
   * persona por su nombre o su número, o que ella escriba (o alguien le responda). El contacto sigue en Contactos.
   */
  async deleteChat(conversationId: string) {
    const scope = TenantContext.current();
    await this.limpiarChat(scope, conversationId, { hiddenAt: new Date() });
    this.realtime.toAccount(scope.accountId, 'conversation.deleted', { id: conversationId });
    return { ok: true };
  }

  /** Interruptor del agente de IA solo para esta conversación. */
  async setAi(conversationId: string, enabled: boolean) {
    const scope = TenantContext.current();
    const current = await this.get(conversationId);
    // Devolver el chat a la IA es de verdad: vuelve a ser un chat de la IA (la IA solo contesta en ese estado) y ya no
    // queda esperando a una persona. Un chat resuelto sigue resuelto.
    const devolver = enabled && current.status !== 'RESOLVED';
    const updated = await this.prisma.conversation.update({
      where: { id: conversationId },
      data: {
        aiEnabled: enabled,
        aiState: enabled ? 'ATTENDING' : 'PAUSED',
        ...(devolver ? { status: 'BOT' as const, awaitingSince: null, slaDueAt: null } : {}),
      },
      include: conversationInclude,
    });
    const quien = await this.actorName(scope.userId);
    if (devolver) await this.addSystemNote(scope.accountId, conversationId, `🤖 ${quien} devolvió el chat a Redzy: vuelve a atender.`);
    else if (current.aiEnabled !== enabled || (enabled && current.aiState !== 'ATTENDING') || (!enabled && current.aiState === 'ATTENDING')) {
      await this.addSystemNote(scope.accountId, conversationId, enabled ? `🤖 ${quien} activó a Redzy en este chat.` : `⏸️ ${quien} desactivó a Redzy en este chat.`);
    }
    this.realtime.toAccount(scope.accountId, 'conversation.updated', updated);
    return updated;
  }

  // ───────────── Respuestas rápidas y plantillas ─────────────

  quickReplies() {
    return this.prisma.quickReply.findMany({
      where: { accountId: TenantContext.current().accountId },
      orderBy: [{ usageCount: 'desc' }, { shortcut: 'asc' }],
    });
  }

  async createQuickReply(shortcut: string, content: string) {
    try {
      return await this.prisma.quickReply.create({ data: { accountId: TenantContext.current().accountId, shortcut, content } });
    } catch (e) {
      throw this.quickReplyError(e);
    }
  }

  async updateQuickReply(id: string, changes: { shortcut?: string; content?: string }) {
    const { accountId } = TenantContext.current();
    let count: number;
    try {
      ({ count } = await this.prisma.quickReply.updateMany({ where: { id, accountId }, data: changes }));
    } catch (e) {
      throw this.quickReplyError(e);
    }
    if (!count) throw new NotFoundException('Respuesta rápida no encontrada');
    return this.prisma.quickReply.findFirst({ where: { id, accountId } });
  }

  async deleteQuickReply(id: string) {
    const { count } = await this.prisma.quickReply.deleteMany({ where: { id, accountId: TenantContext.current().accountId } });
    if (!count) throw new NotFoundException('Respuesta rápida no encontrada');
  }

  /** Un atajo repetido en la cuenta es un choque claro, no un error del servidor. */
  private quickReplyError(e: unknown) {
    if ((e as { code?: string }).code === 'P2002') return new ConflictException('Ya existe una respuesta rápida con ese atajo');
    return e;
  }

  async useQuickReply(id: string) {
    await this.prisma.quickReply.updateMany({
      where: { id, accountId: TenantContext.current().accountId },
      data: { usageCount: { increment: 1 } },
    });
  }

  /** Plantillas que se pueden enviar en una conversación: pasa por la misma puerta que abrirla. */
  async sendableTemplates(conversationId: string) {
    const conversation = await this.get(conversationId);
    return this.templates.sendable(TenantContext.current().accountId, conversation.channelId);
  }

  // ───────────── API de sistema (colas, IA, reparto): reciben accountId explícito ─────────────

  /** Reacción de la persona (o su retiro) a un mensaje de esta cuenta. Devuelve null: no hay mensaje nuevo. */
  private async applyReaction(accountId: string, reaction: { targetExternalId: string; emoji: string | null }) {
    const target = await this.prisma.message.findUnique({
      where: { accountId_externalId: { accountId, externalId: reaction.targetExternalId } },
      select: { id: true, conversationId: true },
    });
    if (!target) return null;
    if (reaction.emoji) {
      await this.prisma.messageReaction.upsert({
        where: { messageId_actor: { messageId: target.id, actor: 'CONTACT' } },
        create: { accountId, messageId: target.id, actor: 'CONTACT', emoji: reaction.emoji },
        update: { emoji: reaction.emoji },
      });
    } else {
      await this.prisma.messageReaction.deleteMany({ where: { messageId: target.id, actor: 'CONTACT' } });
    }
    const reactions = await this.prisma.messageReaction.findMany({ where: { messageId: target.id }, select: { emoji: true, actor: true } });
    this.realtime.toAccount(accountId, 'message.reaction', { conversationId: target.conversationId, messageId: target.id, reactions });
    return null;
  }

  /**
   * Guarda un mensaje entrante: crea o reabre la conversación del canal y avisa en tiempo real.
   * `isNewContact`: la persona se creó con este mensaje (lo sabe quien resolvió la identidad); los avisos lo usan
   * para distinguir un contacto que escribe por primera vez de uno que abre otra conversación.
   */
  async ingestInbound(msg: InboundMessage, personId: string, options: { isNewContact?: boolean; esLlamada?: boolean } = {}) {
    // Una reacción no es un mensaje: se pega al mensaje reaccionado y no abre ni mueve la conversación.
    if (msg.reaction) return this.applyReaction(msg.accountId, msg.reaction);
    if (msg.externalMessageId) {
      const dup = await this.prisma.message.findUnique({
        where: { accountId_externalId: { accountId: msg.accountId, externalId: msg.externalMessageId } },
      });
      if (dup) return null; // Meta reintenta webhooks: idempotencia por wamid.
    }
    const now = new Date(msg.timestamp);
    const blocked = Boolean((await this.prisma.person.findUnique({ where: { id: personId }, select: { blockedAt: true } }))?.blockedAt);
    const sinResolver = (db: Pick<Prisma.TransactionClient, 'conversation'>) =>
      db.conversation.findFirst({ where: { accountId: msg.accountId, personId, channelId: msg.channelId, status: { not: 'RESOLVED' } }, orderBy: { lastMessageAt: 'desc' } });
    let conversation = await sinResolver(this.prisma);
    let isNew = !conversation;
    let broadcastId: string | undefined;
    if (!conversation) {
      // Sin chat abierto: crear o reabrir se hace bajo el mismo candado con el que se prepara el chat silencioso de una
      // difusión (`ensureQuietConversation`), para que una reapertura y un envío a la vez no dejen la difusión en un chat equivocado.
      const resultado = await this.prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${claveChatSilencioso(msg.accountId, personId, msg.channelId)}))`;
        // Otro mensaje pudo crear o abrir el chat mientras esperaba el candado.
        const ahora = await sinResolver(tx);
        if (ahora) return { conversation: ahora, isNew: false, broadcastId: undefined as string | undefined };
        // Si la persona ya tenía asesor dueño en otra conversación, sigue con él.
        const previous = await tx.conversation.findFirst({
          where: { accountId: msg.accountId, personId, assigneeId: { not: null } },
          orderBy: { lastMessageAt: 'desc' },
          select: { assigneeId: true },
        });
        // Responde a una difusión reciente: se reabre el chat silencioso donde se le envió, en vez de crear otro.
        const reabrible = await this.chatDeDifusionParaReabrir(tx, msg.accountId, personId, msg.channelId, now);
        if (!reabrible) {
          const creado = await tx.conversation.create({
            data: { accountId: msg.accountId, personId, channelId: msg.channelId, referral: msg.referral as Prisma.InputJsonValue | undefined, assigneeId: previous?.assigneeId ?? null },
          });
          return { conversation: creado, isNew: true, broadcastId: undefined as string | undefined };
        }
        // Condicional: si otra respuesta lo reabrió antes, esta ya no lo cuenta como nuevo (un solo `conversation.created`).
        const { count } = await tx.conversation.updateMany({
          where: { id: reabrible.conversationId, accountId: msg.accountId, status: 'RESOLVED' },
          // Mismo punto de partida que una conversación nueva. Solo se reabren chats silenciosos (sin historia): `referral` solo se escribe si el mensaje trae uno.
          data: {
            status: 'BOT',
            assigneeId: previous?.assigneeId ?? null,
            unreadCount: 0,
            aiEnabled: true,
            aiState: 'ATTENDING',
            awaitingSince: null,
            slaDueAt: null,
            firstResponseAt: null,
            hiddenAt: null,
            createdAt: now,
            ...(msg.referral ? { referral: msg.referral as Prisma.InputJsonValue } : {}),
          },
        });
        const reabierto = await tx.conversation.findFirstOrThrow({ where: { id: reabrible.conversationId, accountId: msg.accountId } });
        return { conversation: reabierto, isNew: count > 0, broadcastId: reabrible.broadcastId };
      }, TX_CON_CANDADO);
      conversation = resultado.conversation;
      isNew = resultado.isNew;
      broadcastId = resultado.broadcastId;
    }

    const message = await this.prisma.message.create({
      data: {
        accountId: msg.accountId,
        conversationId: conversation.id,
        direction: 'INBOUND',
        senderType: 'CONTACT',
        type: msg.type,
        body: msg.body,
        mediaUrl: msg.mediaUrl,
        payload: msg.payload as Prisma.InputJsonValue | undefined,
        externalId: msg.externalMessageId,
        status: 'RECEIVED',
        createdAt: now,
        // El archivo no se descarga al recibirlo: se guarda su id en el canal y se pide cuando alguien lo abre.
        attachment: msg.media
          ? {
              create: {
                accountId: msg.accountId,
                kind: msg.media.kind,
                mimeType: msg.media.mimeType,
                fileName: msg.media.fileName,
                providerMediaId: msg.media.providerMediaId,
                status: 'PENDING',
              },
            }
          : undefined,
      },
      include: { attachment: ADJUNTO_VISIBLE },
    });

    const humanHandling = conversation.status === 'OPEN' && conversation.assigneeId;
    const updated = await this.prisma.conversation.update({
      where: { id: conversation.id },
      data: {
        // Una persona bloqueada queda en el historial, pero no suma sin leer ni espera respuesta.
        ...(blocked ? {} : { unreadCount: { increment: 1 } }),
        lastMessageAt: now,
        lastInboundAt: now,
        // Si la persona escribe, un chat eliminado vuelve a la bandeja (como en WhatsApp).
        hiddenAt: null,
        lastMessagePreview: (msg.body ?? vistaPreviaDelTipo(msg.type, msg.payload)).slice(0, 140),
        awaitingSince: humanHandling && !blocked ? (conversation.awaitingSince ?? now) : conversation.awaitingSince,
        referral: conversation.referral ?? (msg.referral as Prisma.InputJsonValue | undefined),
      },
      include: conversationInclude,
    });
    await this.channels.touch(msg.channelId);

    this.realtime.toAccount(msg.accountId, 'message.created', message);
    this.realtime.toAccount(msg.accountId, 'conversation.updated', updated);
    // Sin eventos no responde el bot, no corren automatizaciones ni suenan avisos.
    if (blocked) return { conversation: updated, message, isNew };

    const isNewContact = isNew && Boolean(options.isNewContact);
    if (isNew) {
      await this.events.publish(msg.accountId, 'conversation.created', {
        conversationId: conversation.id,
        personId,
        channelId: msg.channelId,
        referral: msg.referral ?? null,
        firstText: msg.body ?? null,
        isNewContact,
      });
    }
    // La fila de una llamada no es un mensaje que haya que contestar: no la atiende el bot ni corren automatizaciones o avisos de mensaje.
    if (options.esLlamada) return { conversation: updated, message, isNew };
    // Un chat que ya existía (abierto) puede tener una difusión reciente: una sola consulta acotada a este chat y a esta cuenta.
    if (!isNew && !broadcastId) broadcastId = (await this.ultimaDifusion(this.prisma, msg.accountId, { id: conversation.id, accountId: msg.accountId }, now))?.broadcastId;
    await this.events.publish(msg.accountId, 'message.received', {
      conversationId: conversation.id,
      messageId: message.id,
      personId,
      channelId: msg.channelId,
      body: msg.body ?? null,
      ...(typeof msg.payload?.chosenId === 'string' ? { chosenId: msg.payload.chosenId } : {}),
      isNewConversation: isNew,
      isNewContact,
      humanHandling: Boolean(humanHandling),
      ...(broadcastId ? { broadcastId } : {}),
    });
    return { conversation: updated, message, isNew };
  }

  /**
   * Deja la llamada que entra como una fila del chat (mensaje de tipo CALL). Crea o reabre el chat como lo haría un mensaje, pero no
   * dispara al bot ni a las automatizaciones. Un aviso repetido de Meta devuelve la fila que ya existe.
   */
  async registrarLlamada(
    accountId: string,
    llamada: { channelId: string; personId: string; callId: string; timestamp: string; isNewContact?: boolean },
  ): Promise<{ conversationId: string; messageId: string }> {
    const externalMessageId = `call:${llamada.callId}`;
    const resultado = await this.ingestInbound(
      {
        accountId,
        channelId: llamada.channelId,
        externalMessageId,
        from: { identifiers: [] },
        type: 'CALL',
        body: textoDeLlamada('RINGING'),
        payload: { kind: 'call', callId: llamada.callId, estado: 'RINGING' },
        timestamp: llamada.timestamp,
      },
      llamada.personId,
      { isNewContact: llamada.isNewContact, esLlamada: true },
    );
    if (resultado && 'message' in resultado) return { conversationId: resultado.message.conversationId, messageId: resultado.message.id };
    const existente = await this.prisma.message.findUnique({ where: { accountId_externalId: { accountId, externalId: externalMessageId } }, select: { id: true, conversationId: true } });
    if (!existente) throw new NotFoundException('No se encontró la fila de la llamada');
    return { conversationId: existente.conversationId, messageId: existente.id };
  }

  /** Quién atiende el chat (para saber a quién le suena una llamada); `null` si no hay chat o nadie lo atiende. */
  async asignadaDe(accountId: string, conversationId: string): Promise<string | null> {
    return (await this.prisma.conversation.findFirst({ where: { id: conversationId, accountId }, select: { assigneeId: true } }))?.assigneeId ?? null;
  }

  /** Cambia la fila de la llamada (estado, duración y texto) y avisa a la pantalla; la vista previa de la lista solo cambia si la llamada es lo último del chat. */
  async actualizarFilaLlamada(accountId: string, messageId: string, cambio: { estado: EstadoDeLlamada; duracionSeg?: number | null }): Promise<void> {
    const fila = await this.prisma.message.findFirst({ where: { id: messageId, accountId, type: 'CALL' }, include: { attachment: ADJUNTO_VISIBLE } });
    if (!fila) return;
    const previo = fila.payload && typeof fila.payload === 'object' && !Array.isArray(fila.payload) ? (fila.payload as Record<string, unknown>) : {};
    const { duracionSeg: _anterior, ...resto } = previo;
    const body = textoDeLlamada(cambio.estado, cambio.duracionSeg);
    const updated = await this.prisma.message.update({
      where: { id: fila.id },
      data: { body, payload: { ...resto, kind: 'call', estado: cambio.estado, ...(cambio.duracionSeg ? { duracionSeg: cambio.duracionSeg } : {}) } as Prisma.InputJsonValue },
      include: { attachment: ADJUNTO_VISIBLE },
    });
    this.realtime.toAccount(accountId, 'message.updated', (await this.conNombreDeAutor([updated]))[0]);
    const { count } = await this.prisma.conversation.updateMany({ where: { id: fila.conversationId, accountId, lastMessageAt: fila.createdAt }, data: { lastMessagePreview: body } });
    if (count > 0) {
      const conversacion = await this.prisma.conversation.findFirstOrThrow({ where: { id: fila.conversationId, accountId }, include: conversationInclude });
      this.realtime.toAccount(accountId, 'conversation.updated', conversacion);
    }
  }

  /**
   * El chat para abrir desde la hoja de vida o el embudo: el más reciente de la persona (en el canal pedido, si lo hay) o, si todavía
   * no tiene ninguno, uno vacío en ese canal; sin canal pedido, en un número de WhatsApp conectado si tiene teléfono, o en cualquier canal conectado.
   */
  async openChatForPerson(personId: string, channelId?: string): Promise<{ conversationId: string }> {
    const { accountId } = TenantContext.current();
    const persona = await this.prisma.person.findFirst({ where: { id: personId, accountId }, select: { id: true, identifiers: { where: { retiredAt: null }, select: { type: true } } } });
    if (!persona) throw new NotFoundException('Contacto no encontrado');
    const ultimo = await this.prisma.conversation.findFirst({ where: { accountId, personId, ...(channelId ? { channelId } : {}) }, orderBy: { lastMessageAt: 'desc' }, select: { id: true } });
    if (ultimo) return { conversationId: ultimo.id };
    let canal = channelId;
    if (!canal) {
      const conectados = await this.prisma.channelConnection.findMany({ where: { accountId, status: 'CONNECTED' }, orderBy: { createdAt: 'asc' }, select: { id: true, type: true } });
      const conTelefono = persona.identifiers.some((i) => i.type === 'PHONE');
      canal = (conTelefono ? conectados.find((c) => c.type === 'WHATSAPP') : undefined)?.id ?? conectados[0]?.id;
    }
    if (!canal) throw new BadRequestException('No hay un número o canal conectado para abrir este chat');
    return { conversationId: await this.ensureQuietConversation(accountId, personId, canal) };
  }

  /**
   * Chat silencioso de las difusiones: uno ya resuelto para alguien que nunca escribió, que no aparece en la bandeja,
   * no suma no leídos ni tiene responsable, y no avisa a nadie. Reutiliza el chat sin resolver de la persona en ese
   * canal; si no hay, el más reciente esté como esté; si tampoco, crea uno resuelto. Dos llamadas a la vez para la misma
   * persona y canal devuelven el mismo chat: se serializan con un candado de la base (`pg_advisory_xact_lock`) y la
   * búsqueda y la creación van dentro de la misma transacción.
   */
  async ensureQuietConversation(accountId: string, personId: string, channelId: string): Promise<string> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${claveChatSilencioso(accountId, personId, channelId)}))`;
      if (!(await tx.person.findFirst({ where: { id: personId, accountId }, select: { id: true } }))) throw new NotFoundException('Contacto no encontrado');
      if (!(await tx.channelConnection.findFirst({ where: { id: channelId, accountId }, select: { id: true } }))) throw new NotFoundException('Canal no encontrado');
      const abierto = await tx.conversation.findFirst({ where: { accountId, personId, channelId, status: { not: 'RESOLVED' } }, orderBy: { lastMessageAt: 'desc' }, select: { id: true } });
      if (abierto) return abierto.id;
      // Solo se reutiliza un chat resuelto sin ningún mensaje entrante: al reabrirlo no se pierde ninguna historia.
      const ultimo = await tx.conversation.findFirst({ where: { accountId, personId, channelId, status: 'RESOLVED', lastInboundAt: null }, orderBy: { lastMessageAt: 'desc' }, select: { id: true } });
      if (ultimo) return ultimo.id;
      const creado = await tx.conversation.create({ data: { accountId, personId, channelId, status: 'RESOLVED', unreadCount: 0, assigneeId: null }, select: { id: true } });
      return creado.id;
    }, TX_CON_CANDADO);
  }

  /**
   * Chat para el envío de una secuencia: crea sin ruido el de la persona si no tiene (`ensureQuietConversation`) y dice si la
   * ventana de 24 h está abierta. La ventana se mide con el último mensaje que la persona escribió en CUALQUIERA de sus chats
   * de la cuenta (`lastInboundAt`), igual que en los envíos a mano. Sin `channelId`, usa el primer WhatsApp conectado.
   */
  async chatForSequence(accountId: string, personId: string, channelId: string | null, now = new Date()): Promise<{ conversationId: string; windowOpen: boolean; lastInboundAt: Date | null } | { error: string }> {
    let canal = channelId;
    if (!canal) {
      canal = (await this.prisma.channelConnection.findFirst({ where: { accountId, type: 'WHATSAPP', status: 'CONNECTED' }, orderBy: { createdAt: 'asc' }, select: { id: true } }))?.id ?? null;
    }
    if (!canal) return { error: 'No hay un número de WhatsApp conectado' };
    let conversationId: string;
    try {
      conversationId = await this.ensureQuietConversation(accountId, personId, canal);
    } catch (err) {
      return { error: err instanceof HttpException ? err.message : 'No se pudo abrir el chat del contacto' };
    }
    const lastInboundAt = await this.lastInboundOfPerson(accountId, personId);
    return { conversationId, lastInboundAt, windowOpen: !!lastInboundAt && now.getTime() - lastInboundAt.getTime() < 24 * 3_600_000 };
  }

  /** Cuándo escribió por última vez la persona en cualquiera de sus chats (para saber si respondió después de entrar a una secuencia). */
  async lastInboundOfPerson(accountId: string, personId: string): Promise<Date | null> {
    return (await this.prisma.conversation.aggregate({ where: { accountId, personId }, _max: { lastInboundAt: true } }))._max.lastInboundAt;
  }

  /**
   * La última difusión que la persona pudo recibir (enviada, entregada o vista) en los chats que pide `conversation`, de menos
   * de 7 días (desde la creación del mensaje, medida en `now`). Exige la marca completa: un mensaje con prefijo `bc:` pero sin
   * `payload.broadcast` no cuenta ni tapa a la difusión real. Se leen unas pocas candidatas y se filtran con `broadcastMark`.
   */
  private async ultimaDifusion(db: Pick<Prisma.TransactionClient, 'message'>, accountId: string, conversation: Prisma.ConversationWhereInput, now: Date) {
    const desde = new Date(now.getTime() - DIFUSION_VENTANA_MS);
    const candidatas = await db.message.findMany({
      where: { accountId, direction: 'OUTBOUND', status: { in: [...DIFUSION_ENTREGABLE] }, clientId: { startsWith: 'bc:' }, createdAt: { gt: desde, lte: now }, conversation },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 10,
      select: { id: true, conversationId: true, clientId: true, payload: true },
    });
    for (const candidata of candidatas) {
      const marca = broadcastMark(candidata);
      if (marca) return { id: candidata.id, conversationId: candidata.conversationId, broadcastId: marca.broadcastId };
    }
    return null;
  }

  /**
   * El chat que se reabre cuando alguien responde: el del último mensaje de difusión que se le envió en ese canal hace
   * menos de 7 días, siempre que ese mensaje siga siendo lo último que el equipo le escribió en ese chat (R21). Un saliente
   * fallido o sin enviar no cuenta como «el equipo escribió». Solo se reabren chats sin historia (sin mensajes entrantes).
   */
  private async chatDeDifusionParaReabrir(db: Pick<Prisma.TransactionClient, 'message'>, accountId: string, personId: string, channelId: string, now: Date) {
    const ultima = await this.ultimaDifusion(db, accountId, { accountId, personId, channelId, lastInboundAt: null }, now);
    if (!ultima) return null;
    const ultimoSaliente = await db.message.findFirst({
      where: { accountId, conversationId: ultima.conversationId, direction: 'OUTBOUND', type: { not: 'NOTE' }, status: { notIn: ['FAILED', 'PENDING'] } },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: { id: true },
    });
    return ultimoSaliente?.id === ultima.id ? { conversationId: ultima.conversationId, broadcastId: ultima.broadcastId } : null;
  }

  /** Envía por el canal y guarda el mensaje (usado por asesor, IA y automatizaciones). */
  async deliver(
    accountId: string,
    conversationId: string,
    input: { senderType: SenderType; senderUserId?: string; type: 'TEXT' | 'TEMPLATE' | 'INTERACTIVE' | 'LOCATION' | ClaseDeArchivo; body?: string; /** Pregunta con botones de respuesta (tipo `INTERACTIVE`, solo WhatsApp). */ interactiveButtons?: { id: string; title: string }[]; /** Un lugar en el mapa (tipo `LOCATION`): se guarda como las ubicaciones que llegan y sale por el canal con su mapa. */ location?: { latitude: number; longitude: number; name?: string; address?: string }; media?: MediaParaEnviar; /** Un sticker: se guarda como imagen marcada `kind: 'sticker'` y sale por el canal como sticker. */ sticker?: boolean; /** Un mensaje reenviado desde otro chat: se guarda con la marca `forwarded` (solo la ve el equipo). */ forwarded?: boolean; templateName?: string; templateLanguage?: string; templateComponents?: unknown[]; templateButtons?: string[]; templateMedia?: SentMedia; aiModel?: string; clientId?: string; replyTo?: ReplyTo; /** Mensaje de una difusión: lleva la marca `payload.broadcast` y, si su chat está resuelto, no avisa a las pantallas. */ broadcast?: { id: string; name: string; recipientId: string } },
  ): Promise<Message> {
    const conversation = await this.prisma.conversation.findFirstOrThrow({
      where: { id: conversationId, accountId },
      include: { channel: true, person: { include: { identifiers: true } } },
    });
    const adapter = this.channels.adapter(conversation.channel.type);
    // Nunca se le escribe a un identificador retirado (la persona cambió de número o de usuario).
    const identifier = pickRecipient(conversation.person.identifiers, adapter.recipientIdentifier);

    // Los envíos con archivo (el del asesor o el del encabezado de una plantilla) piden el adjunto de vuelta: así la pantalla lo recibe con el mensaje.
    const withAttachment: { include?: { attachment: typeof ADJUNTO_VISIBLE } } = input.media || input.templateMedia ? { include: { attachment: ADJUNTO_VISIBLE } } : {};
    // Una ubicación se guarda igual que las que llegan (lat, lng, nombre, dirección): la burbuja las dibuja con el mismo código.
    const lugar = input.location
      ? { latitude: input.location.latitude, longitude: input.location.longitude, name: input.location.name?.trim() || undefined, address: input.location.address?.trim() || undefined }
      : undefined;
    const textoDelMensaje = input.body ?? (lugar ? [lugar.name, lugar.address].filter(Boolean).join(' · ') || undefined : undefined);
    const payloadBase: Prisma.InputJsonObject | undefined = lugar
      ? { lat: lugar.latitude, lng: lugar.longitude, ...(lugar.name ? { name: lugar.name } : {}), ...(lugar.address ? { address: lugar.address } : {}) }
      : input.sticker
      ? { kind: 'sticker', ...(input.forwarded ? { forwarded: true } : {}) }
      : input.forwarded
      ? { forwarded: true }
      : input.replyTo
        ? { replyTo: { id: input.replyTo.id, preview: input.replyTo.preview, fromContact: input.replyTo.fromContact } }
        : input.interactiveButtons?.length
          ? { kind: 'question', buttons: input.interactiveButtons.map((b) => b.title) }
          : input.templateButtons?.length
            ? { buttons: input.templateButtons }
            : undefined;
    // La marca de difusión se suma a lo demás (los botones de la plantilla se conservan).
    const payloadDelMensaje: Prisma.InputJsonObject | undefined = input.broadcast ? { ...payloadBase, broadcast: { id: input.broadcast.id, name: input.broadcast.name, recipientId: input.broadcast.recipientId } } : payloadBase;
    const crearMensaje = (db: Pick<Prisma.TransactionClient, 'message'>) => db.message.create({
      data: {
        accountId,
        conversationId,
        direction: 'OUTBOUND',
        senderType: input.senderType,
        senderUserId: input.senderUserId,
        type: input.type,
        body: textoDelMensaje,
        templateName: input.templateName,
        aiModel: input.aiModel,
        clientId: input.clientId,
        payload: payloadDelMensaje,
        status: 'PENDING',
        ...(input.media
          ? { attachment: { create: { accountId, kind: input.type as ClaseDeArchivo, mimeType: input.media.mimeType, fileName: input.media.fileName, sizeBytes: input.media.sizeBytes, storageRef: input.media.storageRef, status: 'READY' as const } } }
          : input.templateMedia
            ? // El archivo del encabezado ya está en WhatsApp: con su id la Bandeja lo muestra como cualquier adjunto.
              { attachment: { create: { accountId, kind: input.templateMedia.kind, mimeType: input.templateMedia.mimeType, fileName: input.templateMedia.fileName, providerMediaId: input.templateMedia.providerMediaId, status: 'READY' as const } } }
          : {}),
      },
      ...withAttachment,
    });
    let message: Message;
    // Un mensaje de difusión se crea bajo el candado del chat de la persona: ahí se decide si el chat es silencioso (resuelto) o
    // ya está abierto, para que una respuesta que lo reabre justo entonces no deje el mensaje en un chat equivocado ni callado.
    let silencioso = false;
    if (input.broadcast) {
      const resultado = await this.prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${claveChatSilencioso(accountId, conversation.personId, conversation.channelId)}))`;
        // Misma llave en otro chat de la misma persona y canal (el chat cambió entre un intento y su reintento): ya se envió, no se repite.
        // Se busca bajo el mismo candado, así que dos llamadas a la vez hacia chats distintos de la persona tampoco envían dos veces.
        if (input.clientId) {
          const previo = await tx.message.findFirst({
            where: { accountId, clientId: input.clientId, conversation: { accountId, personId: conversation.personId, channelId: conversation.channelId } },
            ...withAttachment,
          });
          if (previo) return { message: previo, silencioso: true, duplicado: true };
        }
        const actual = await tx.conversation.findFirst({ where: { id: conversationId, accountId }, select: { status: true } });
        return { message: await crearMensaje(tx), silencioso: actual?.status === 'RESOLVED', duplicado: false };
      }, TX_CON_CANDADO);
      if (resultado.duplicado) return resultado.message;
      ({ message, silencioso } = resultado);
    } else {
      message = await crearMensaje(this.prisma);
    }
    if (!silencioso) this.realtime.toAccount(accountId, 'message.created', (await this.conNombreDeAutor([message]))[0]);

    try {
      if (conversation.person.blockedAt) throw new Error('El contacto está bloqueado: no se le envían mensajes');
      if (!identifier) throw new Error('La persona no tiene un identificador para este canal');
      let media: { providerMediaId: string; fileName?: string } | undefined;
      if (input.media) {
        const providerMediaId = await this.channels.uploadMedia(conversation.channel, { data: input.media.data, mimeType: input.media.mimeType, fileName: input.media.fileName });
        await this.prisma.messageAttachment.update({ where: { messageId: message.id }, data: { providerMediaId } });
        media = { providerMediaId, fileName: input.media.fileName };
      }
      const result = await this.channels.send(conversation.channel, { recipient: identifier.value, recipientType: identifier.type }, {
        type: input.sticker ? 'STICKER' : input.type,
        body: textoDelMensaje,
        ...(input.interactiveButtons ? { buttons: input.interactiveButtons } : {}),
        location: lugar,
        media,
        templateName: input.templateName,
        templateLanguage: input.templateLanguage,
        templateComponents: input.templateComponents,
        replyToExternalId: input.replyTo?.externalId ?? undefined,
      });
      message = await this.prisma.message.update({ where: { id: message.id }, data: { status: 'SENT', externalId: result.externalId }, ...withAttachment });
    } catch (err) {
      const code = codigoDeError((err as { code?: unknown }).code);
      message = await this.prisma.message.update({
        where: { id: message.id },
        data: { status: 'FAILED', error: (err as Error).message.slice(0, 500), ...(code !== undefined ? { errorCode: code } : {}) },
        ...withAttachment,
      });
    }
    // Fuera del `try`: el aviso nunca convierte un envío aceptado por Meta en uno fallido.
    this.avisarEstadoDeDifusion(message, message.status === 'FAILED' ? 'FAILED' : 'SENT', message.status === 'FAILED' ? (message.errorCode ?? undefined) : undefined, message.status === 'FAILED' ? (message.error ?? undefined) : undefined);
    await this.prisma.conversation.update({
      where: { id: conversationId },
      data: { lastMessageAt: new Date(), lastMessagePreview: (textoDelMensaje ?? vistaPreviaDelTipo(input.type, input.sticker ? { kind: 'sticker' } : undefined)).slice(0, 140) },
    });
    if (!silencioso) this.realtime.toAccount(accountId, 'message.updated', (await this.conNombreDeAutor([message]))[0]);
    return message;
  }

  /**
   * Envía la plantilla de una difusión a una persona, a través de su chat (`conversationId`, ver `ensureQuietConversation`).
   * Idempotente por (conversación, `clientId` = `bc:<destinatario>`): con la misma llave nunca se envía dos veces. Se apoya en la
   * restricción única `(accountId, conversationId, clientId)` de `Message`: `deliver` crea el mensaje ANTES de hablar con Meta, así
   * que si dos llamadas se cruzan, a la segunda la base le responde P2002 y no llega a enviar; devuelve el mensaje de la primera
   * (`SENT`, `FAILED`, o `PENDING` si la primera todavía no terminó).
   */
  async sendTemplateForBroadcast(
    accountId: string,
    input: { conversationId: string; template: { name: string; language?: string }; values: Record<string, string>; media?: BroadcastMedia; broadcast: { id: string; name: string }; clientId: string },
  ): Promise<BroadcastSendResult> {
    if (!input.clientId.startsWith('bc:') || input.clientId.length <= 3) throw new BadRequestException('La llave de un envío de difusión es bc:<destinatario>');
    const { conversationId, clientId } = input;
    const yaEnviado = () => this.prisma.message.findFirst({ where: { accountId, conversationId, clientId } });
    const previo = await yaEnviado();
    if (previo) return this.resultadoDeDifusion(previo);
    const conversation = await this.prisma.conversation.findFirst({ where: { id: conversationId, accountId }, select: { channelId: true } });
    if (!conversation) return { status: 'FAILED', reason: 'La conversación no existe' };
    const archivo: SentMedia | undefined = input.media && { kind: input.media.kind, mimeType: input.media.mimeType, fileName: input.media.fileName, providerMediaId: input.media.handle };
    const prepared = await this.templates.prepare(accountId, conversation.channelId, { name: input.template.name, language: input.template.language }, () => input.values, undefined, archivo);
    if (!prepared.ok) return { status: 'FAILED', reason: prepared.reason };
    let message: Message;
    try {
      message = await this.deliver(accountId, conversationId, {
        senderType: 'SYSTEM',
        type: 'TEMPLATE',
        body: prepared.body,
        templateName: prepared.name,
        templateLanguage: prepared.language,
        templateComponents: prepared.components,
        templateButtons: prepared.buttons,
        templateMedia: prepared.media,
        clientId,
        broadcast: { id: input.broadcast.id, name: input.broadcast.name, recipientId: clientId.slice(3) },
      });
    } catch (e) {
      // Segunda defensa: con el candado de `deliver` este P2002 no debería llegar, pero la restricción única es la red de seguridad si el candado fallara.
      // Perdió la carrera contra otra llamada con la misma llave: el mensaje de la ganadora es el resultado.
      if ((e as { code?: string }).code === 'P2002') {
        const ganador = await yaEnviado();
        if (ganador) return this.resultadoDeDifusion(ganador);
      }
      throw e;
    }
    return this.resultadoDeDifusion(message);
  }

  private resultadoDeDifusion(message: Message): BroadcastSendResult {
    if (message.status === 'FAILED') return { messageId: message.id, status: 'FAILED', reason: message.error ?? 'No se pudo entregar', ...(message.errorCode !== null && message.errorCode !== undefined ? { errorCode: message.errorCode } : {}) };
    if (message.status === 'PENDING') return { messageId: message.id, status: 'PENDING' };
    return { messageId: message.id, status: 'SENT' };
  }

  /**
   * El mensaje de difusión de una fila por su llave `bc:<fila>` (el reloj de difusiones, T11): qué le pasó. `null`: nunca
   * se creó. Solo lectura.
   */
  async broadcastMessageState(accountId: string, recipientId: string) {
    return this.prisma.message.findFirst({ where: { accountId, clientId: `bc:${recipientId}` }, select: { id: true, status: true, externalId: true, errorCode: true, error: true } });
  }

  /**
   * El estado actual de los mensajes de difusión de varias filas, por su llave `bc:<fila>` (el recuento de contadores, R19).
   * Solo lectura, acotada por cuenta. No devuelve el texto del error de Meta (R6): solo su código.
   */
  async messageStatuses(accountId: string, recipientIds: string[]): Promise<{ recipientId: string; messageId: string; status: Message['status']; externalId: string | null; errorCode: number | null; createdAt: Date }[]> {
    if (!recipientIds.length) return [];
    const rows = await this.prisma.message.findMany({
      where: { accountId, clientId: { in: recipientIds.map((id) => `bc:${id}`) } },
      select: { id: true, clientId: true, status: true, externalId: true, errorCode: true, createdAt: true },
    });
    return rows.flatMap((m) => (m.clientId ? [{ recipientId: m.clientId.slice(3), messageId: m.id, status: m.status, externalId: m.externalId, errorCode: m.errorCode, createdAt: m.createdAt }] : []));
  }

  /** Cuándo se creó un mensaje de la cuenta (la hora de una respuesta, para la ventana de 7 días). `null`: no existe en esa cuenta. */
  async messageCreatedAt(accountId: string, messageId: string): Promise<Date | null> {
    return (await this.prisma.message.findFirst({ where: { id: messageId, accountId }, select: { createdAt: true } }))?.createdAt ?? null;
  }

  /**
   * Un mensaje de difusión que quedó `PENDING` sin identificador de Meta tras un corte pasa a `FAILED`, con un cambio
   * condicionado a ese estado (R32): si entre tanto avanzó, no se toca. `error` es un texto fijo, nunca el de Meta.
   */
  async failUnconfirmedBroadcastMessage(accountId: string, messageId: string, error: string): Promise<boolean> {
    const moved = await this.prisma.message.updateMany({ where: { id: messageId, accountId, status: 'PENDING', externalId: null }, data: { status: 'FAILED', error } });
    return moved.count > 0;
  }

  /** Estado y estructura de una plantilla en un canal de la cuenta (huecos, archivo que pide). `null`: no existe. */
  broadcastTemplate(accountId: string, channelId: string, name: string, language: string) {
    return this.templates.inspect(accountId, channelId, name, language);
  }

  /** El tipo de un archivo de la biblioteca de la cuenta que puede ir en la cabecera de una plantilla. `null`: no existe o no sirve. */
  async libraryFileKind(accountId: string, fileId: string): Promise<'IMAGE' | 'VIDEO' | 'DOCUMENT' | null> {
    const archivo = await this.prisma.messageAttachment.findFirst({
      where: { id: fileId, accountId, messageId: null, storageRef: { not: null }, status: 'READY', mimeType: { not: 'image/webp' } },
      select: { kind: true },
    });
    return archivo && (archivo.kind === 'IMAGE' || archivo.kind === 'VIDEO' || archivo.kind === 'DOCUMENT') ? archivo.kind : null;
  }

  /**
   * Sube a Meta, una sola vez por difusión, el archivo de la cabecera (uno de la biblioteca de la cuenta) y devuelve su
   * identificador para reutilizarlo en cada envío. Se comprueba antes de subirlo: tipo real y tamaño de un encabezado.
   */
  async uploadBroadcastMedia(accountId: string, channelId: string, fileId: string): Promise<BroadcastMedia> {
    const channel = await this.channels.findById(accountId, channelId);
    if (!channel) throw new NotFoundException('Canal no encontrado');
    const archivo = await this.prisma.messageAttachment.findFirst({ where: { id: fileId, accountId, messageId: null, storageRef: { not: null }, status: 'READY', mimeType: { not: 'image/webp' } } });
    if (!archivo?.storageRef) throw new NotFoundException('Ese archivo ya no está en la biblioteca');
    if (archivo.kind !== 'IMAGE' && archivo.kind !== 'VIDEO' && archivo.kind !== 'DOCUMENT') throw new UnprocessableEntityException('Ese tipo de archivo no puede ir en el encabezado de una plantilla');
    const aceptado = acceptMediaFile(archivo.kind, { data: await this.storage.read(accountId, archivo.storageRef), fileName: archivo.fileName ?? 'archivo' });
    if (!aceptado.ok) throw new UnprocessableEntityException(aceptado.reason);
    const { kind, data, mimeType, fileName } = aceptado.file;
    const handle = await this.channels.uploadMedia(channel, { data, mimeType, fileName });
    return { handle, kind, mimeType, fileName };
  }

  /**
   * Pregunta con botones enviada por un flujo (E2). Solo WhatsApp y solo con la ventana de 24 h abierta (medida con lo último que
   * escribió la persona en cualquiera de sus chats): fuera de ella Meta rechaza los mensajes con botones. `buttons` sale como llegó:
   * sus ids dicen a qué ejecución contestan.
   */
  async sendQuestionForSystem(accountId: string, conversationId: string, input: { text: string; buttons: { id: string; title: string }[] }): Promise<{ sent: true; messageId: string } | { sent: false; reason: string }> {
    const conversation = await this.prisma.conversation.findFirst({ where: { id: conversationId, accountId }, select: { personId: true, channel: { select: { type: true } } } });
    if (!conversation) return { sent: false, reason: 'La conversación no existe' };
    if (conversation.channel.type !== 'WHATSAPP') return { sent: false, reason: 'Los botones de respuesta solo funcionan en WhatsApp' };
    const lastInboundAt = await this.lastInboundOfPerson(accountId, conversation.personId);
    if (!lastInboundAt || Date.now() - lastInboundAt.getTime() >= 24 * 3_600_000) return { sent: false, reason: 'La ventana de 24 h cerró: los botones solo se envían dentro de ella' };
    const message = await this.deliver(accountId, conversationId, { senderType: 'SYSTEM', type: 'INTERACTIVE', body: input.text, interactiveButtons: input.buttons });
    return message.status === 'FAILED' ? { sent: false, reason: `No se pudo entregar: ${message.error}` } : { sent: true, messageId: message.id };
  }

  /**
   * Plantilla enviada sin una persona delante (automatizaciones): solo si no tiene huecos, o tiene uno y el
   * contacto tiene nombre. En cualquier otro caso no se llama a Meta y se devuelve el motivo.
   */
  async sendTemplateForSystem(accountId: string, conversationId: string, name: string, language?: string): Promise<{ sent: true } | { sent: false; reason: string }> {
    const conversation = await this.prisma.conversation.findFirst({ where: { id: conversationId, accountId }, include: { person: { select: { name: true } } } });
    if (!conversation) return { sent: false, reason: 'La conversación no existe' };
    const firstName = conversation.person.name?.trim().split(/\s+/)[0];
    let blocked: string | undefined;
    const prepared = await this.templates.prepare(accountId, conversation.channelId, { name, language }, (structure) => {
      const [slot, ...others] = structure.slots;
      if (structure.needsMedia) blocked = 'La plantilla pide elegir un archivo al enviarla; solo la puede enviar una persona (o ponle un archivo fijo en Ajustes)';
      else if (others.length) blocked = 'La plantilla tiene varios datos por completar; solo la puede enviar una persona';
      else if (slot && !firstName) blocked = 'La plantilla pide el nombre y el contacto no lo tiene';
      return slot && !blocked ? { [slot.key]: firstName! } : {};
    });
    if (!prepared.ok) return { sent: false, reason: blocked ?? prepared.reason };
    const message = await this.deliver(accountId, conversationId, {
      senderType: 'SYSTEM',
      type: 'TEMPLATE',
      body: prepared.body,
      templateName: prepared.name,
      templateLanguage: prepared.language,
      templateComponents: prepared.components,
      templateButtons: prepared.buttons,
      templateMedia: prepared.media,
    });
    return message.status === 'FAILED' ? { sent: false, reason: `No se pudo entregar: ${message.error}` } : { sent: true };
  }

  /**
   * Envía el «siguiente mensaje» programado, como lo habría enviado a mano quien lo programó: mismas reglas de canal y de
   * ventana de 24 h, y los mismos efectos (corta el reloj de atención, pausa a la IA). Justo antes revisa que el cliente no
   * haya escrito mientras tanto. El `clientId` propio hace que, si el envío se repite, no salga dos veces.
   */
  async sendScheduledText(
    accountId: string,
    userId: string,
    conversationId: string,
    body: string,
    scheduledId: string,
    scheduledAt: Date,
  ): Promise<{ sent: true } | { sent: false; reason: string; clienteRespondio?: true }> {
    const conversation = await this.prisma.conversation.findFirst({ where: { id: conversationId, accountId }, select: { lastInboundAt: true } });
    if (!conversation) return { sent: false, reason: 'La conversación no existe' };
    if (conversation.lastInboundAt && conversation.lastInboundAt > scheduledAt) {
      return { sent: false, reason: 'El cliente respondió después de programar el mensaje', clienteRespondio: true };
    }
    const membership = await this.prisma.membership.findFirst({ where: { accountId, userId, isActive: true }, select: { role: true } });
    if (!membership) return { sent: false, reason: 'Quien programó el mensaje ya no puede enviar en esta cuenta' };
    try {
      const message = await TenantContext.run({ userId, accountId, role: membership.role, isPlatformAdmin: false }, () =>
        this.sendFromUser(conversationId, { type: 'TEXT', body, clientId: `sm:${scheduledId}` }),
      );
      return message.status === 'FAILED' ? { sent: false, reason: `No se pudo entregar: ${message.error}` } : { sent: true };
    } catch (err) {
      // Solo los motivos de negocio (ventana cerrada, canal, permisos) llegan a la nota del chat; un error interno no se muestra al equipo.
      return { sent: false, reason: err instanceof HttpException ? err.message : 'Error interno al enviar el mensaje' };
    }
  }

  /** ¿Es miembro activo de la cuenta? Solo un miembro puede programar mensajes: salen a su nombre. */
  async hasActiveMembership(accountId: string, userId: string): Promise<boolean> {
    return (await this.prisma.membership.count({ where: { accountId, userId, isActive: true } })) > 0;
  }

  /** ¿Ya salió el mensaje programado? Un reinicio pudo cortar el proceso entre enviarlo y anotarlo. */
  async scheduledTextWasSent(accountId: string, conversationId: string, scheduledId: string): Promise<boolean> {
    const message = await this.prisma.message.findFirst({ where: { accountId, conversationId, clientId: `sm:${scheduledId}`, status: { not: 'FAILED' } }, select: { id: true } });
    return message !== null;
  }

  /**
   * El equipo reacciona con un emoji a un mensaje (o quita su reacción con `null`). Se manda a WhatsApp y se guarda como
   * reacción del equipo; solo hay una por mensaje. Las reacciones, como el texto, solo van dentro de la ventana de 24 h.
   */
  async reactToMessage(conversationId: string, messageId: string, emoji: string | null) {
    const scope = TenantContext.current();
    if (scope.role === 'VIEWER') throw new ForbiddenException('El observador no puede reaccionar');
    const conversation = await this.get(conversationId);
    if (!conversation.send.canSend) {
      const reason = conversation.send.reason as SendBlock;
      throw new UnprocessableEntityException({ message: SEND_BLOCK_MESSAGES[reason], code: reason });
    }
    if (!conversation.window.isOpen) {
      throw new UnprocessableEntityException({ message: 'No se pudo reaccionar porque la ventana de 24 h cerró.', code: 'WINDOW_CLOSED' });
    }
    const target = await this.prisma.message.findFirst({ where: { id: messageId, accountId: scope.accountId, conversationId } });
    if (!target) throw new NotFoundException('Mensaje no encontrado');
    if (target.type === 'NOTE' || !target.externalId) {
      throw new UnprocessableEntityException('A este mensaje no se le puede reaccionar');
    }

    const full = await this.prisma.conversation.findFirstOrThrow({
      where: { id: conversationId, accountId: scope.accountId },
      include: { channel: true, person: { include: { identifiers: true } } },
    });
    const adapter = this.channels.adapter(full.channel.type);
    if (!adapter.canReact) throw new UnprocessableEntityException('Este canal todavía no permite reaccionar a los mensajes');
    const identifier = pickRecipient(full.person.identifiers, adapter.recipientIdentifier);
    if (!identifier) throw new UnprocessableEntityException({ message: SEND_BLOCK_MESSAGES.NO_RECIPIENT, code: 'NO_RECIPIENT' });

    try {
      await this.channels.send(full.channel, { recipient: identifier.value, recipientType: identifier.type }, { type: 'REACTION', reaction: { targetExternalId: target.externalId, emoji } });
    } catch (err) {
      throw new UnprocessableEntityException(`No se pudo enviar la reacción: ${(err as Error).message}`);
    }
    if (emoji) {
      await this.prisma.messageReaction.upsert({
        where: { messageId_actor: { messageId, actor: 'USER' } },
        create: { accountId: scope.accountId, messageId, actor: 'USER', emoji },
        update: { emoji },
      });
    } else {
      await this.prisma.messageReaction.deleteMany({ where: { messageId, actor: 'USER' } });
    }
    const reactions = await this.prisma.messageReaction.findMany({ where: { messageId }, select: { emoji: true, actor: true } });
    this.realtime.toAccount(scope.accountId, 'message.reaction', { conversationId, messageId, reactions });
    return reactions;
  }

  async sendAsAi(accountId: string, conversationId: string, body: string, aiModel: string) {
    const message = await this.deliver(accountId, conversationId, { senderType: 'AI', type: 'TEXT', body, aiModel });
    await this.prisma.conversation.update({ where: { id: conversationId }, data: { unreadCount: 0 } });
    await this.events.publish(accountId, 'message.sent', { conversationId, messageId: message.id, senderType: 'AI' });
    await this.emitConversation(accountId, conversationId);
    return message;
  }

  /** Nombre de quien hace una acción, para dejarlo escrito en el chat. */
  async actorName(userId: string): Promise<string> {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { name: true } });
    return user?.name ?? 'Un usuario';
  }

  /** `payload` marca el tipo de nota (p. ej. `{ kind: 'assignment' }`) para que la pantalla la dibuje distinta. */
  async addSystemNote(accountId: string, conversationId: string, body: string, senderType: SenderType = 'SYSTEM', payload?: Prisma.InputJsonObject) {
    const note = await this.prisma.message.create({
      data: { accountId, conversationId, direction: 'OUTBOUND', senderType, type: 'NOTE', body, status: 'SENT', ...(payload ? { payload } : {}) },
    });
    this.realtime.toAccount(accountId, 'message.created', note);
    return note;
  }

  /**
   * Estado que Meta informa de un mensaje. El trabajo corre con concurrencia 8, así que la decisión «¿este estado avanza el
   * mensaje?» se toma dentro de la misma sentencia que lo escribe (`updateMany` condicional por los estados previos
   * permitidos): de dos llamadas a la vez con el mismo estado solo una cambia la fila y solo esa avisa; READ y DELIVERED a la
   * vez no retroceden; un FAILED tardío no pisa un mensaje entregado o visto (R20).
   */
  async updateStatusByExternalId(accountId: string, externalId: string, status: 'SENT' | 'DELIVERED' | 'READ' | 'FAILED', error?: string, errorCode?: number) {
    const codigo = status === 'FAILED' ? codigoDeError(errorCode) : undefined;
    const { count } = await this.prisma.message.updateMany({
      where: { accountId, externalId, status: { in: [...ESTADOS_PREVIOS[status]] } },
      data: { status, error, ...(codigo !== undefined ? { errorCode: codigo } : {}) },
    });
    if (count !== 1) {
      // Ya estaba en ese estado o en uno posterior (nada que hacer), o el mensaje todavía no existe con ese identificador.
      if (!(await this.prisma.message.findUnique({ where: { accountId_externalId: { accountId, externalId } }, select: { id: true } }))) await this.estadoSinMensaje(accountId);
      return;
    }
    // El aviso lleva el mensaje completo (con su archivo y el nombre de quien lo escribió): si no, la pantalla pierde el audio o la imagen al llegar los ticks.
    const updated = await this.prisma.message.findUnique({ where: { accountId_externalId: { accountId, externalId } }, include: { attachment: ADJUNTO_VISIBLE } });
    if (!updated) return;
    this.realtime.toAccount(accountId, 'message.updated', (await this.conNombreDeAutor([updated]))[0]);
    this.avisarEstadoDeDifusion(updated, status, codigo, status === 'FAILED' ? error : undefined);
  }

  /**
   * Un estado de Meta cuyo mensaje no existe. Si en la cuenta hay un envío en curso (mensaje saliente PENDING sin
   * identificador, de los últimos minutos), lo más probable es que el estado le haya ganado a su guardado: se lanza un error
   * reconocible para que la cola reintente con su espera (la cola tiene un tope de intentos, y al agotarlo el trabajo descarta
   * el estado). Sin ningún envío en curso el identificador es de otro sistema y nunca va a existir: se descarta sin reintentar.
   */
  private async estadoSinMensaje(accountId: string) {
    if (await this.hayEnvioEnCurso(accountId)) throw new StatusBeforeMessageError();
  }

  /** ¿Hay en la cuenta un mensaje saliente de los últimos minutos que todavía no guardó su identificador de Meta? */
  private async hayEnvioEnCurso(accountId: string): Promise<boolean> {
    const enCurso = await this.prisma.message.findFirst({
      where: { accountId, direction: 'OUTBOUND', status: 'PENDING', externalId: null, createdAt: { gt: new Date(Date.now() - ENVIO_EN_CURSO_MS) } },
      select: { id: true },
    });
    return enCurso !== null;
  }

  /**
   * B2 · Coexistencia. Guarda lo que no escribió el cliente: el eco de lo que la persona envió desde la app WhatsApp Business de su
   * teléfono, o un mensaje del historial que Meta entrega al conectar.
   *
   * Eco: es saliente (el contacto es el destinatario), así que NO abre la ventana de 24 h ni dispara «mensaje recibido». Pausa a la IA
   * en ese chat (menos en modo entrenamiento, como cuando responde una persona en Redzy), apaga el reloj de atención y los sin leer.
   * Historial: entra en silencio y con su fecha original; nunca despierta a la IA, a los flujos ni a los avisos.
   * Devuelve `null` si no creó nada (ya estaba guardado, o era una edición o un borrado).
   */
  async ingestFromPhone(msg: PhoneMessage, personId: string, options: { sinEsperar?: boolean } = {}) {
    if (msg.edit || msg.revoke) {
      await this.aplicarCambioDelTelefono(msg, options.sinEsperar ?? false);
      return null;
    }
    const duplicado = await this.prisma.message.findUnique({ where: { accountId_externalId: { accountId: msg.accountId, externalId: msg.externalMessageId } }, select: { id: true } });
    if (duplicado) return null; // Meta reenvía avisos, o es un mensaje que Redzy ya envió: idempotencia por wamid (regla 11).
    // Puede ser el aviso de un mensaje que Redzy está enviando justo ahora y aún no guardó su identificador: se espera, no se duplica.
    if (!msg.imported && !options.sinEsperar && (await this.hayEnvioEnCurso(msg.accountId))) throw new EchoBeforeMessageError();

    const now = new Date(msg.timestamp);
    const entrante = msg.direction === 'INBOUND';
    const vista = (msg.body ?? vistaPreviaDelTipo(msg.type, msg.payload)).slice(0, 140);
    const buscar = (db: Pick<Prisma.TransactionClient, 'conversation'>) =>
      db.conversation.findFirst({ where: { accountId: msg.accountId, personId, channelId: msg.channelId, status: { not: 'RESOLVED' } }, orderBy: { lastMessageAt: 'desc' } });
    let conversation = await buscar(this.prisma);
    if (!conversation) {
      // Mismo candado que usa un mensaje que llega, para que un eco y una respuesta a la vez no abran dos chats.
      conversation = await this.prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${claveChatSilencioso(msg.accountId, personId, msg.channelId)}))`;
        const ahora = await buscar(tx);
        if (ahora) return ahora;
        return tx.conversation.create({
          data: {
            accountId: msg.accountId,
            personId,
            channelId: msg.channelId,
            // Un chat que nace del historial lleva la fecha de su primer mensaje y ya sabe cuál fue el último.
            ...(msg.imported ? { createdAt: now, lastMessageAt: now, lastMessagePreview: vista, ...(entrante ? { lastInboundAt: now } : {}) } : {}),
          },
        });
      }, TX_CON_CANDADO);
    }

    // El entrenamiento solo importa para el eco en vivo: se mira antes de abrir la transacción.
    const entrenando = !msg.imported && conversation.aiState === 'ATTENDING' && !!(await this.prisma.aiAgentConfig.findUnique({ where: { accountId: msg.accountId }, select: { trainingMode: true } }))?.trainingMode;
    const pausaLaIa = !msg.imported && conversation.aiState === 'ATTENDING' && !entrenando;
    const chatId = conversation.id;
    const firstResponseAt = conversation.firstResponseAt;
    const aiState = conversation.aiState;
    // El mensaje y lo que cambia en el chat van juntos: si algo falla a medias, el reintento no encuentra el mensaje «ya guardado» con el chat desfasado.
    const { message, updated } = await this.prisma.$transaction(async (tx) => {
      const creado = await tx.message.create({
        data: {
          accountId: msg.accountId,
          conversationId: chatId,
          direction: msg.direction,
          senderType: entrante ? 'CONTACT' : 'USER',
          type: msg.type,
          body: msg.body,
          payload: msg.payload as Prisma.InputJsonValue | undefined,
          externalId: msg.externalMessageId,
          status: entrante ? 'RECEIVED' : (msg.status ?? 'SENT'),
          fromPhone: !entrante,
          imported: msg.imported,
          createdAt: now,
          attachment: msg.media
            ? { create: { accountId: msg.accountId, kind: msg.media.kind, mimeType: msg.media.mimeType, fileName: msg.media.fileName, providerMediaId: msg.media.providerMediaId, status: 'PENDING' } }
            : undefined,
        },
        include: { attachment: ADJUNTO_VISIBLE },
      });
      if (msg.imported) {
        // Solo adelanta lo «último» del chat si este mensaje es más nuevo. Nada de sin leer, reloj de atención, IA, avisos ni sonidos.
        // La comparación va en la propia actualización: el historial llega en paralelo y dos lotes a la vez no pueden dejar el más viejo.
        await tx.conversation.updateMany({ where: { id: chatId, accountId: msg.accountId, lastMessageAt: { lt: now } }, data: { lastMessageAt: now, lastMessagePreview: vista } });
        if (entrante) {
          await tx.conversation.updateMany({ where: { id: chatId, accountId: msg.accountId, OR: [{ lastInboundAt: null }, { lastInboundAt: { lt: now } }] }, data: { lastInboundAt: now } });
        }
        return { message: creado, updated: null };
      }
      // Eco en vivo: una persona respondió desde el teléfono (sin sesión en Redzy). Se hace lo mismo que cuando responde en Redzy,
      // menos tomar el chat (no hay a quién asignárselo) y menos mirar el chat como leído por alguien.
      // Se mira el chat en este instante: un eco que se procesó tarde no puede borrar la espera de un cliente que escribió después,
      // ni retroceder la fecha del último mensaje, ni devolver un estado de IA que cambió mientras tanto.
      const fresco = await tx.conversation.findUniqueOrThrow({ where: { id: chatId }, select: { lastInboundAt: true, lastMessageAt: true } });
      const clienteEscribioDespues = !!fresco.lastInboundAt && fresco.lastInboundAt.getTime() > now.getTime();
      const actualizado = await tx.conversation.update({
        where: { id: chatId },
        data: {
          ...(clienteEscribioDespues ? {} : { awaitingSince: null, slaDueAt: null, unreadCount: 0 }),
          status: 'OPEN',
          firstResponseAt: firstResponseAt ?? now,
          hiddenAt: null,
          ...(fresco.lastMessageAt.getTime() < now.getTime() ? { lastMessageAt: now, lastMessagePreview: vista } : {}),
          ...(pausaLaIa ? { aiState: 'PAUSED' as const } : {}),
        },
        include: conversationInclude,
      });
      return { message: creado, updated: actualizado };
    });
    if (!updated) return { conversation, message };
    await this.channels.touch(msg.channelId);
    this.realtime.toAccount(msg.accountId, 'message.created', message);
    this.realtime.toAccount(msg.accountId, 'conversation.updated', updated);
    if (pausaLaIa) await this.addSystemNote(msg.accountId, chatId, '⏸️ Redzy se pausó porque respondieron desde el teléfono.');
    return { conversation: updated, message };
  }

  /** B2 · Editar o borrar desde el teléfono un mensaje que ya está en el chat. Si no existe en esta cuenta, no hace nada. */
  private async aplicarCambioDelTelefono(msg: PhoneMessage, sinEsperar: boolean): Promise<void> {
    const original = msg.edit?.originalExternalId ?? msg.revoke?.originalExternalId;
    if (!original) return;
    const actual = await this.prisma.message.findUnique({ where: { accountId_externalId: { accountId: msg.accountId, externalId: original } }, select: { id: true, accountId: true, payload: true } });
    if (!actual) {
      // El mensaje original puede estar esperando su turno (llegó antes el aviso del cambio): se reintenta; en el último intento se descarta.
      if (sinEsperar) return;
      throw new EchoBeforeMessageError();
    }
    const data: Prisma.MessageUpdateInput = msg.revoke
      ? { body: null, payload: { ...((actual.payload ?? {}) as Record<string, unknown>), revoked: true } as Prisma.InputJsonValue }
      : msg.edit?.body !== undefined
        ? { body: msg.edit.body }
        : {};
    if (Object.keys(data).length === 0) return;
    const updated = await this.prisma.message.update({ where: { id: actual.id }, data, include: { attachment: ADJUNTO_VISIBLE } });
    this.realtime.toAccount(msg.accountId, 'message.updated', updated);
  }

  /** Lectura de un mensaje para otros módulos (por ejemplo la IA): solo de esa cuenta y solo lo necesario. */
  messageForSystem(accountId: string, messageId: string) {
    return this.prisma.message.findFirst({
      where: { id: messageId, accountId },
      select: { id: true, conversationId: true, type: true, direction: true, senderType: true, body: true, clientId: true },
    });
  }

  findForSystem(accountId: string, conversationId: string) {
    return this.prisma.conversation.findFirst({
      where: { id: conversationId, accountId },
      include: { channel: true, person: { include: { identifiers: true } } },
    });
  }

  /**
   * Lo que esta persona no ha leído de una conversación: cuántos mensajes del contacto llegaron después de su última
   * lectura (o de que entró al equipo) y los últimos `limit`, del más viejo al más nuevo. Es lo mismo que cuenta la
   * lista de la bandeja, para que el aviso y el número que ve la persona coincidan.
   */
  async unreadForUser(accountId: string, conversationId: string, userId: string, limit = 3) {
    const [state, member] = await Promise.all([
      this.prisma.conversationUserState.findFirst({ where: { accountId, userId, conversationId }, select: { lastReadAt: true } }),
      this.prisma.membership.findFirst({ where: { accountId, userId }, select: { createdAt: true } }),
    ]);
    const desde = state?.lastReadAt ?? member?.createdAt ?? new Date(0);
    // Mismas condiciones que la lista: del cliente, sin notas, después de la última lectura y sin respuesta de la IA.
    const donde = Prisma.sql`
      FROM "Message" m
      JOIN "Conversation" c ON c."id" = m."conversationId"
      WHERE m."accountId" = ${accountId} AND m."conversationId" = ${conversationId}
        AND m."direction" = 'INBOUND' AND m."type" <> 'NOTE'
        AND m."createdAt" > ${desde}
        AND ${mensajeSinRespuestaDeIa}`;
    const [total, latest] = await Promise.all([
      this.prisma.$queryRaw<{ n: number }[]>(Prisma.sql`SELECT COUNT(*)::int AS n ${donde}`),
      this.prisma.$queryRaw<{ type: Message['type']; body: string | null; createdAt: Date }[]>(Prisma.sql`SELECT m."type", m."body", m."createdAt" ${donde} ORDER BY m."createdAt" DESC LIMIT ${limit}`),
    ]);
    return { count: total[0]?.n ?? 0, latest: latest.reverse() };
  }

  /**
   * Cuántas conversaciones tiene esta persona sin leer: el mismo número de su vista «No leídas», con el alcance de su rol
   * (un asesor solo cuenta las suyas). Se usa fuera de una petición, para el número sobre el icono de la app.
   */
  async unreadConversationsFor(accountId: string, userId: string, role: AccountRole): Promise<number> {
    const scope: TenantScope = { accountId, userId, role, isPlatformAdmin: false };
    return this.prisma.conversation.count({ where: { AND: [this.visibleWhere(scope), await this.resolveView('unread', scope)] } });
  }

  recentMessages(accountId: string, conversationId: string, take = 20) {
    return this.prisma.message
      .findMany({ where: { accountId, conversationId }, orderBy: { createdAt: 'desc' }, take })
      .then((m) => m.reverse());
  }

  async updateForSystem(
    accountId: string,
    conversationId: string,
    data: {
      assigneeId?: string | null;
      status?: ConversationStatus;
      aiState?: AiState;
      summary?: string;
      awaitingSince?: Date | null;
      slaDueAt?: Date | null;
      priority?: number;
    },
  ) {
    const updated = await this.prisma.conversation.update({
      where: { id: conversationId, accountId },
      data,
      include: conversationInclude,
    });
    this.realtime.toAccount(accountId, 'conversation.updated', updated);
    return updated;
  }

  /** Conversaciones abiertas por asesor (carga para el reparto). */
  async openLoadByUser(accountId: string) {
    const rows = await this.prisma.conversation.groupBy({
      by: ['assigneeId'],
      where: { accountId, status: 'OPEN', assigneeId: { not: null } },
      _count: { _all: true },
    });
    return new Map(rows.map((r) => [r.assigneeId as string, r._count._all]));
  }

  async emitConversation(accountId: string, conversationId: string) {
    const c = await this.prisma.conversation.findUnique({ where: { id: conversationId }, include: conversationInclude });
    if (c) this.realtime.toAccount(accountId, 'conversation.updated', c);
  }

  @OnEvent(IDENTITY_MERGING, { promisify: true })
  async onMerge(e: IdentityMergingEvent) {
    await this.prisma.conversation.updateMany({ where: { accountId: e.accountId, personId: e.absorbedId }, data: { personId: e.keepId } });
  }
}
