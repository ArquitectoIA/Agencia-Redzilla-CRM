export type ChannelType = "WHATSAPP" | "WEBCHAT" | "INSTAGRAM" | "MESSENGER" | "TELEGRAM" | "TIKTOK";
export type ConversationStatus = "BOT" | "OPEN" | "RESOLVED";
export type AiState = "ATTENDING" | "PAUSED" | "HANDED_OFF";
export type InboxView = "unanswered" | "unread" | "mine" | "unassigned" | "overdue" | "bot" | "handoff" | "all";

export interface PersonTagRef {
  source: "MANUAL" | "AI";
  tag: { id: string; name: string; color: string };
}

export interface ConversationListItem {
  id: string;
  accountId: string;
  personId: string;
  channelId: string;
  assigneeId: string | null;
  status: ConversationStatus;
  /** Mensajes de la persona que ESTE usuario aún no ha leído (personal, no del equipo). */
  unreadCount: number;
  /** La marcó como no leída a mano: se ve un punto, sin número. Personal. */
  markedUnread?: boolean;
  /** La fijó en su lista. Personal. */
  pinned?: boolean;
  /** La marcó con la estrella de favorito. Personal. */
  favorite?: boolean;
  /** La silenció (sin tono ni push) y el silencio sigue vigente. Personal. */
  muted?: boolean;
  /** Cuándo vuelve a sonar; null si no está silenciada o es «siempre». Personal. */
  mutedUntil?: string | null;
  /** Recordatorios programados de este chat (del equipo): cuántos esperan, cuántos fallaron y cuándo es el próximo. */
  reminders?: { pending: number; failed: number; nextAt: string | null };
  /** Su borrador de respuesta sin enviar en este chat (guardado en el servidor, lo ve en cualquier dispositivo). Personal. */
  draft?: string | null;
  lastMessageAt: string;
  lastMessagePreview: string | null;
  /** Quién escribió el último mensaje y cómo va su entrega. Solo viene en la lista. */
  lastMessage?: { direction: "INBOUND" | "OUTBOUND"; senderType: "CONTACT" | "USER" | "AI" | "SYSTEM"; senderName?: string | null; type: string; status: "PENDING" | "SENT" | "DELIVERED" | "READ" | "FAILED" | "RECEIVED" } | null;
  /** Solo al buscar: trozo del mensaje donde se encontró lo buscado, si no es el que ya muestra la fila. */
  matchSnippet?: string | null;
  lastInboundAt: string | null;
  awaitingSince: string | null;
  slaDueAt: string | null;
  firstResponseAt: string | null;
  /** Hora límite para resolver el chat, si la cuenta tiene ese plazo. */
  resolutionDueAt?: string | null;
  aiEnabled: boolean;
  aiState: AiState;
  summary: string | null;
  priority: number;
  referral: { headline?: string; body?: string; source_id?: string; source_type?: string; source_url?: string; media_type?: string; ctwa_clid?: string; thumbnail_url?: string } | null;
  createdAt: string;
  person: {
    id: string;
    name: string | null;
    avatarUrl: string | null;
    score: number | null;
    /** Cuándo se bloqueó a la persona en el CRM (null = no está bloqueada). */
    blockedAt: string | null;
    identifiers: { type: string; value: string }[];
    tags: PersonTagRef[];
  };
  channel: { id: string; type: ChannelType; name: string; displayIdentifier: string | null };
}

export interface ConversationDetail extends ConversationListItem {
  window: { applies: boolean; expiresAt: string | null; isOpen: boolean };
  /** Si se puede responder ahora y, si no, por qué (el aviso sale antes de escribir). */
  send: { canSend: boolean; reason: "NO_RECIPIENT" | "CHANNEL_DISCONNECTED" | "BLOCKED" | "WINDOW_CLOSED" | null };
  otherChannels: { id: string; name: string; type: ChannelType; displayIdentifier: string | null }[];
}

export interface Message {
  id: string;
  conversationId: string;
  direction: "INBOUND" | "OUTBOUND";
  senderType: "CONTACT" | "USER" | "AI" | "SYSTEM";
  senderUserId: string | null;
  /** Nombre de quien lo escribió, puesto por el servidor: sale aunque esa persona no esté en la lista del equipo (administradores de plataforma o de agencia). */
  senderName?: string | null;
  type: "TEXT" | "IMAGE" | "AUDIO" | "VIDEO" | "DOCUMENT" | "TEMPLATE" | "NOTE" | "LOCATION" | "INTERACTIVE" | "UNSUPPORTED" | "CALL";
  body: string | null;
  mediaUrl: string | null;
  /** Datos propios del tipo: ubicación { lat, lng, name?, address? }, sticker { kind: "sticker" }, respuesta { kind: "reply" }, cita { replyTo: { id, preview, fromContact } } */
  payload?: Record<string, unknown> | null;
  /** Archivo que trae el mensaje (imagen, sticker, audio, video, documento). Se pide aparte, con la sesión. */
  attachment?: { id: string; kind: "IMAGE" | "AUDIO" | "VIDEO" | "DOCUMENT"; mimeType: string; fileName: string | null } | null;
  /** Reacciones al mensaje: una de la persona (CONTACT) y una del equipo (USER) como máximo */
  reactions?: { emoji: string; actor: "CONTACT" | "USER" }[];
  templateName: string | null;
  status: "PENDING" | "SENT" | "DELIVERED" | "READ" | "FAILED" | "RECEIVED";
  error: string | null;
  aiModel: string | null;
  /** B2 · Lo envió la persona desde la app WhatsApp Business de su teléfono (coexistencia). */
  fromPhone?: boolean;
  /** B2 · Vino del historial que WhatsApp entrega al conectar el número. */
  imported?: boolean;
  /** Destacado por el equipo: queda guardado en la hoja de vida del contacto */
  starredAt?: string | null;
  createdAt: string;
  /** Solo en mensajes optimistas */
  optimistic?: boolean;
}

/** Lugar guardado de la cuenta («Oficina», «Sucursal»): lo ve y lo manda todo el equipo. */
/** Una coincidencia del mapa para «dirección, ciudad». `exact` es falso si solo se ubicó la zona. */
export interface CandidatoDeDireccion {
  address: string;
  latitude: number;
  longitude: number;
  exact: boolean;
}

export interface LugarGuardado {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  address: string | null;
}

export interface QuickReply {
  id: string;
  shortcut: string;
  content: string;
  usageCount: number;
}

export interface TemplateSlot {
  /** `header.<nombre>` o `body.<nombre>`: con este nombre se envían los valores. */
  key: string;
  component: "header" | "body";
  name: string;
}

export interface TemplateStructure {
  header?: string;
  /** El encabezado es un archivo de este tipo. */
  headerMedia?: TemplateMediaKind;
  /** Lleva archivo y falta subir la copia para poder enviarla. */
  needsMedia?: boolean;
  body: string;
  footer?: string;
  buttons: string[];
  slots: TemplateSlot[];
  /** Motivo por el que aún no se puede enviar. */
  unsupported?: string;
}

export type TemplateMediaKind = "IMAGE" | "VIDEO" | "DOCUMENT";

export interface MessageTemplate {
  id: string;
  name: string;
  language: string;
  category: "MARKETING" | "UTILITY" | "AUTHENTICATION";
  body: string;
  status: "APPROVED" | "PENDING" | "REJECTED" | "PAUSED" | "DISABLED" | "OTHER";
  /** Cuenta de WhatsApp en Meta; vacío en las de ejemplo (números simulados). */
  wabaId: string;
  structure: TemplateStructure;
  /** Partes de la plantilla tal como las guarda Meta: de aquí sale el formulario al editar. */
  components?: unknown[] | null;
  /** Vacío en las que aún no se han traído de Meta con su identificador: no se pueden editar ni borrar. */
  metaId?: string | null;
  rejectedReason?: string | null;
  /** «NAMED»: datos con nombre, que Redzy no edita. */
  parameterFormat?: string;
  /** Ficha del archivo guardado del encabezado (el contenido se pide aparte). */
  media?: { kind: TemplateMediaKind; mimeType: string; fileName: string; sizeBytes: number } | null;
  /** Nombres de los números que la usan. Solo en la lista de Ajustes. */
  channels?: string[];
}

/** Lo que esta persona puede hacer con las plantillas y en qué cuentas de WhatsApp. */
export interface TemplateManagement {
  canManage: boolean;
  accounts: { wabaId: string; channels: string[] }[];
}

export interface TemplateSyncResult {
  accounts: { wabaId: string | null; channels: string[]; ok: boolean; count?: number; error?: string }[];
}

/** Contador por vista, más cuántos chats tiene archivados esta persona y cuántos son de contactos bloqueados. */
export type InboxCounts = Record<InboxView, number> & { archived: number; blocked: number };

/** Un recordatorio programado en un chat: a su hora se envía un flujo o una plantilla. */
export interface Recordatorio {
  id: string;
  runAt: string;
  kind: "FLOW" | "TEMPLATE" | "TEXT";
  /** Nombre del flujo o de la plantilla (o el comienzo del texto). */
  label: string;
  status: "PENDING" | "SENDING" | "FAILED";
  /** Por qué no salió (solo si falló). */
  error: string | null;
}

/** El «siguiente mensaje» de un chat: un texto que sale solo a su hora (siempre antes de que cierre la ventana de 24 h). */
export interface SiguienteMensaje {
  id: string;
  runAt: string;
  body: string;
  status: "PENDING" | "SENDING";
}

/** Un flujo activo que se puede elegir para un recordatorio. */
export interface FlujoElegible {
  id: string;
  name: string;
}

/** Qué pasó al bloquear o desbloquear: en cada canal se intentó y pudo o no. */
export interface ResultadoBloqueo {
  blocked: boolean;
  channels: { channel: string; ok: boolean; reason?: string }[];
}

export interface InboxFilters {
  view: InboxView;
  channelId?: string;
  assigneeId?: string;
  tagId?: string;
  /** Una o varias etapas de embudo separadas por coma. */
  stageId?: string;
  search?: string;
  sort?: "recent" | "sla";
  /** Ver solo los chats que esta persona archivó. */
  archived?: boolean;
  /** Ver solo los chats de contactos bloqueados. */
  blocked?: boolean;
  /** Ver solo los favoritos de esta persona. */
  favorite?: boolean;
}

/** Cuánto dura un silencio. */
export type DuracionSilencio = "8h" | "1w" | "always" | { hours: number };

export const VIEW_LABEL: Record<InboxView, string> = {
  unanswered: "Sin responder",
  unread: "No leídas",
  mine: "Asignadas a mí",
  unassigned: "Sin asignar",
  overdue: "Vencidas",
  bot: "Con Redzy",
  handoff: "Requiere asesor",
  all: "Todas",
};
