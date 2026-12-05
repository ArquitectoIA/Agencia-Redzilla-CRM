import { ForbiddenException, Injectable } from '@nestjs/common';
import { TenantContext } from '../../common/context/tenant-context.js';
import { PrismaService } from '../../infrastructure/prisma/prisma.service.js';
import type { AttachmentKind, ChannelConnection, MessageTemplate, Prisma, TemplateCategory, TemplateStatus } from '../../generated/prisma/client.js';
import type { RemoteTemplate } from '../channels/channel-adapter.js';
import { ChannelsService } from '../channels/channels.service.js';
import { acceptMediaFile, headerMediaKind, type UploadedMedia } from '../channels/template-draft.js';
import { missingSlots, parseTemplate, renderTemplate, sendComponents, type TemplateStructure } from '../channels/template-structure.js';

/** Archivo del encabezado que acompaña a un envío: ya está en WhatsApp con ese id. */
export interface SentMedia {
  kind: AttachmentKind;
  mimeType: string;
  fileName: string;
  providerMediaId: string;
}

export type PreparedTemplate =
  | { ok: true; name: string; language: string; body: string; buttons: string[]; components: unknown[] | undefined; media?: SentMedia }
  | { ok: false; reason: string };

export interface SyncResult {
  wabaId: string | null;
  channels: string[];
  ok: boolean;
  count?: number;
  error?: string;
}

const KNOWN_STATUS = new Set<string>(['APPROVED', 'PENDING', 'REJECTED', 'PAUSED', 'DISABLED']);
const GONE = new Set(['DELETED', 'ARCHIVED', 'PENDING_DELETION']);

/** Del archivo guardado sale solo su ficha: los bytes se sirven aparte y nunca viajan en una lista. */
export const MEDIA_INFO = { select: { kind: true, mimeType: true, fileName: true, sizeBytes: true } } as const;
export interface MediaInfo {
  kind: AttachmentKind;
  mimeType: string;
  fileName: string;
  sizeBytes: number;
}
export type TemplateRow = MessageTemplate & { media?: MediaInfo | null };
export type TemplateView = TemplateRow & { structure: TemplateStructure };
export const withStructure = (t: TemplateRow): TemplateView => ({ ...t, structure: parseTemplate({ ...t, hasMedia: Boolean(t.media) && t.media?.kind === headerMediaKind(t.components) }) });

export const KNOWN_CATEGORIES = new Set<string>(['MARKETING', 'UTILITY', 'AUTHENTICATION']);
export const templateStatus = (status: string) => (KNOWN_STATUS.has(status) ? status : 'OTHER') as TemplateStatus;

/** La plantilla lleva archivo y no tiene uno fijo: lo elige quien la envía. */
export const NEEDS_FILE = 'Esta plantilla pide un archivo: elígelo para enviarla';

/** WhatsApp conserva un archivo subido unos 30 días: se vuelve a subir antes. */
const MEDIA_ID_TTL_MS = 25 * 86_400_000;
/** Motivos de rechazo que se le piden a Meta en una actualización (uno por plantilla rechazada). */
const MAX_REJECTION_LOOKUPS = 20;

/** Plantillas de la empresa: se copian de Meta cuando un administrador actualiza y se envían desde aquí. */
@Injectable()
export class TemplatesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly channels: ChannelsService,
  ) {}

  /**
   * ¿Esta persona puede crear, editar y borrar plantillas? Propietario y administrador, siempre; quien atiende, solo si
   * se lo dieron en Equipo; el observador, nunca. Se consulta en cada acción: quitar el permiso tiene efecto inmediato.
   */
  async canManage(): Promise<boolean> {
    const { accountId, userId, role } = TenantContext.current();
    if (role === 'OWNER' || role === 'ADMIN') return true;
    if (role === 'VIEWER') return false;
    const member = await this.prisma.membership.findFirst({ where: { accountId, userId, isActive: true }, select: { canManageTemplates: true } });
    return Boolean(member?.canManageTemplates);
  }

  async assertCanManage() {
    if (!(await this.canManage())) throw new ForbiddenException('No tienes permiso para gestionar plantillas. Un propietario o administrador te lo puede dar en Ajustes → Equipo.');
  }

  async list() {
    const { accountId } = TenantContext.current();
    const [templates, accounts] = await Promise.all([
      this.prisma.messageTemplate.findMany({ where: { accountId }, orderBy: [{ name: 'asc' }, { language: 'asc' }], include: { media: MEDIA_INFO } }),
      this.channels.whatsappAccounts(accountId),
    ]);
    const names = new Map(accounts.map((a) => [a.wabaId ?? '', a.channels.map((c) => c.name)]));
    return templates.map((t) => ({ ...withStructure(t), channels: t.wabaId ? (names.get(t.wabaId) ?? []) : [] }));
  }

  /** Cada cuenta de WhatsApp se actualiza por separado: la que falla conserva su lista. */
  async sync(): Promise<{ accounts: SyncResult[] }> {
    await this.assertCanManage();
    const { accountId } = TenantContext.current();
    const accounts = await this.channels.whatsappAccounts(accountId);
    const results: SyncResult[] = [];
    for (const { wabaId, channels } of accounts) {
      const base = { wabaId, channels: channels.map((c) => c.name) };
      if (!wabaId) {
        results.push({ ...base, ok: false, error: 'No tiene guardado el identificador de la cuenta de WhatsApp (WABA) o sus credenciales no se pueden leer.' });
        continue;
      }
      let remote: RemoteTemplate[] | undefined;
      let source: ChannelConnection | undefined;
      let error = '';
      for (const channel of channels) {
        try {
          remote = await this.channels.fetchTemplates(channel);
          source = channel;
          break;
        } catch (e) {
          error = (e as Error).message;
        }
      }
      if (!remote) results.push({ ...base, ok: false, error });
      else results.push({ ...base, ok: true, count: await this.replace(accountId, wabaId, remote, source!) });
    }
    // Plantillas de cuentas que ya ningún número usa. Si alguna cuenta no se pudo identificar, no se borra nada.
    if (accounts.length && accounts.every((a) => a.wabaId)) {
      await this.prisma.messageTemplate.deleteMany({ where: { accountId, wabaId: { notIn: ['', ...accounts.map((a) => a.wabaId!)] } } });
    }
    return { accounts: results };
  }

  private async replace(accountId: string, wabaId: string, remote: RemoteTemplate[], channel: ChannelConnection) {
    const kept: string[] = [];
    let lookups = 0;
    for (const t of remote.filter((r) => !GONE.has(r.status))) {
      const rejected = t.status === 'REJECTED';
      const data = {
        category: (KNOWN_CATEGORIES.has(t.category) ? t.category : 'UTILITY') as TemplateCategory,
        status: templateStatus(t.status),
        // Sin identificador (respuesta antigua de Meta) se conserva el que ya hubiera.
        metaId: t.id,
        // Sin poder consultarlo (tope o fallo) se conserva el motivo que ya se conocía.
        rejectedReason: !rejected ? null : t.id && lookups++ < MAX_REJECTION_LOOKUPS ? ((await this.channels.templateRejection(channel, t.id)) ?? undefined) : undefined,
        body: (t.components as { type?: string; text?: string }[]).find((c) => c.type?.toUpperCase() === 'BODY')?.text ?? '',
        components: t.components as Prisma.InputJsonValue,
        parameterFormat: t.parameterFormat,
      };
      const saved = await this.prisma.messageTemplate.upsert({
        where: { accountId_wabaId_name_language: { accountId, wabaId, name: t.name, language: t.language } },
        create: { accountId, wabaId, name: t.name, language: t.language, ...data },
        update: data,
      });
      kept.push(saved.id);
    }
    await this.prisma.messageTemplate.deleteMany({ where: { accountId, wabaId, id: { notIn: kept } } });
    return kept.length;
  }

  /** El canal y la cuenta de WhatsApp cuyas plantillas puede usar (`null`: ninguna). */
  private async scopeOf(accountId: string, channelId: string): Promise<{ channel: ChannelConnection; wabaId: string } | null> {
    const channel = await this.channels.findById(accountId, channelId);
    if (!channel) return null;
    const scope = this.channels.templateScope(channel);
    const wabaId = scope.kind === 'waba' ? scope.wabaId : scope.kind === 'local' ? '' : null;
    return wabaId === null ? null : { channel, wabaId };
  }

  /**
   * El id en WhatsApp del archivo del encabezado, para enviarlo por ese canal. Se sube la copia guardada la primera vez
   * y se reutiliza mientras WhatsApp la conserve.
   */
  private async mediaFor(accountId: string, templateId: string, channel: ChannelConnection): Promise<SentMedia> {
    const media = await this.prisma.templateMedia.findFirst({ where: { accountId, templateId }, select: { id: true, kind: true, mimeType: true, fileName: true, providerIds: true } });
    if (!media) throw new Error('la plantilla no tiene un archivo fijo');
    const info = { kind: media.kind, mimeType: media.mimeType, fileName: media.fileName };
    const known = (media.providerIds ?? {}) as Record<string, { id: string; at: string } | undefined>;
    const cached = known[channel.id];
    if (cached && Date.now() - new Date(cached.at).getTime() < MEDIA_ID_TTL_MS) return { ...info, providerMediaId: cached.id };
    const file = await this.prisma.templateMedia.findFirstOrThrow({ where: { id: media.id, accountId }, select: { data: true } });
    const providerMediaId = await this.channels.uploadMedia(channel, { data: file.data, mimeType: media.mimeType, fileName: media.fileName });
    await this.prisma.templateMedia.update({ where: { id: media.id }, data: { providerIds: { ...known, [channel.id]: { id: providerMediaId, at: new Date().toISOString() } } } });
    return { ...info, providerMediaId };
  }

  /**
   * Lo que una difusión necesita saber de una plantilla de un canal: si existe, en qué estado está y qué huecos y archivo pide.
   * `null`: no existe en la cuenta de WhatsApp de ese canal (o el canal no es de la cuenta).
   */
  async inspect(accountId: string, channelId: string, name: string, language: string): Promise<{ status: TemplateStatus; structure: TemplateStructure } | null> {
    const scope = await this.scopeOf(accountId, channelId);
    if (!scope) return null;
    const template = await this.prisma.messageTemplate.findFirst({ where: { accountId, wabaId: scope.wabaId, name, language }, include: { media: MEDIA_INFO } });
    return template ? { status: template.status, structure: withStructure(template).structure } : null;
  }

  /** Las que se pueden enviar por un canal: de su cuenta, aprobadas y admitidas. */
  async sendable(accountId: string, channelId: string): Promise<TemplateView[]> {
    const scope = await this.scopeOf(accountId, channelId);
    if (!scope) return [];
    const templates = await this.prisma.messageTemplate.findMany({ where: { accountId, wabaId: scope.wabaId, status: 'APPROVED' }, orderBy: [{ name: 'asc' }, { language: 'asc' }], include: { media: MEDIA_INFO } });
    return templates.map(withStructure).filter((t) => !t.structure.unsupported);
  }

  /** Comprueba que la plantilla se puede enviar por ese canal y arma lo que recibe Meta y lo que queda en el chat. */
  async prepare(
    accountId: string,
    channelId: string,
    ref: { id: string } | { name: string; language?: string },
    valuesFor: (structure: TemplateStructure) => Record<string, string | undefined>,
    /** Archivo elegido para este envío. Sin él se usa el archivo fijo de la plantilla, si lo tiene. */
    upload?: UploadedMedia,
    /** Archivo que ya está en WhatsApp (una difusión lo sube una vez y lo reutiliza): no se sube de nuevo. */
    uploaded?: SentMedia,
  ): Promise<PreparedTemplate> {
    const scope = await this.scopeOf(accountId, channelId);
    const missing = { ok: false as const, reason: 'La plantilla no existe en la cuenta de WhatsApp de este número' };
    if (!scope) return missing;
    const { wabaId, channel } = scope;
    let template: TemplateRow | null;
    if ('id' in ref) {
      template = await this.prisma.messageTemplate.findFirst({ where: { accountId, wabaId, id: ref.id }, include: { media: MEDIA_INFO } });
    } else {
      let matches: TemplateRow[] = (await this.prisma.messageTemplate.findMany({ where: { accountId, wabaId }, include: { media: MEDIA_INFO } })).filter((t) => t.name === ref.name && (!ref.language || t.language === ref.language));
      if (matches.length > 1) {
        // Solo hay que elegir entre los idiomas que de verdad se pueden enviar.
        const usable = matches.filter((t) => t.status === 'APPROVED' && !withStructure(t).structure.unsupported);
        if (usable.length) matches = usable;
      }
      if (matches.length > 1) return { ok: false, reason: 'La plantilla existe en varios idiomas: hay que elegir uno' };
      template = matches[0] ?? null;
    }
    if (!template) return missing;
    if (template.status !== 'APPROVED') return { ok: false, reason: 'La plantilla no está aprobada por Meta' };
    const { structure } = withStructure(template);
    if (structure.unsupported) return { ok: false, reason: `Plantilla aún no disponible: ${structure.unsupported}` };
    const values = valuesFor(structure);
    if (missingSlots(structure, values).length) return { ok: false, reason: 'Faltan datos por completar en la plantilla' };
    let media: SentMedia | undefined;
    if ((upload || uploaded) && !structure.headerMedia) return { ok: false, reason: 'Esta plantilla no lleva archivo' };
    if (uploaded && uploaded.kind !== structure.headerMedia) return { ok: false, reason: 'El archivo no es del tipo que pide el encabezado de la plantilla' };
    if (structure.headerMedia && !upload && !uploaded && structure.needsMedia) return { ok: false, reason: NEEDS_FILE };
    if (structure.headerMedia && uploaded) {
      media = uploaded;
    } else if (structure.headerMedia && upload) {
      // Se comprueba antes de mandarlo a WhatsApp: tipo real y tamaño.
      const accepted = acceptMediaFile(structure.headerMedia, upload);
      if (!accepted.ok) return { ok: false, reason: accepted.reason };
      const { kind, data, mimeType, fileName } = accepted.file;
      try {
        media = { kind, mimeType, fileName, providerMediaId: await this.channels.uploadMedia(channel, { data, mimeType, fileName }) };
      } catch (e) {
        return { ok: false, reason: `No se pudo preparar el archivo de la plantilla: ${(e as Error).message}` };
      }
    } else if (structure.headerMedia) {
      try {
        media = await this.mediaFor(accountId, template.id, channel);
      } catch (e) {
        return { ok: false, reason: `No se pudo preparar el archivo de la plantilla: ${(e as Error).message}` };
      }
    }
    return {
      ok: true,
      name: template.name,
      language: template.language,
      body: renderTemplate(structure, values),
      // Meta los pone solo (son fijos); se guardan para que el chat muestre lo mismo que ve el cliente.
      buttons: structure.buttons,
      components: sendComponents(structure, values, template.parameterFormat, media),
      media,
    };
  }
}
