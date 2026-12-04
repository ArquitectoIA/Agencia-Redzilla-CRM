import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { TenantContext } from '../../common/context/tenant-context.js';
import { PrismaService } from '../../infrastructure/prisma/prisma.service.js';
import type { ChannelConnection, MessageTemplate, Prisma, TemplateCategory } from '../../generated/prisma/client.js';
import { AuditService } from '../audit/audit.service.js';
import type { RemoteFile } from '../channels/channel-adapter.js';
import { MetaApiError } from '../channels/adapters/whatsapp-template-api.js';
import { ChannelsService } from '../channels/channels.service.js';
import { acceptMediaFile, draftComponents, headerMediaKind, validateDraft, validateTemplateName, type MediaKind, type TemplateDraft, type UploadedMedia } from '../channels/template-draft.js';
import { parseTemplate } from '../channels/template-structure.js';
import { KNOWN_CATEGORIES, MEDIA_INFO, TemplatesService, templateStatus, withStructure, type TemplateView } from './templates.service.js';

const EDITABLE = new Set(['APPROVED', 'REJECTED', 'PAUSED']);

/** Crear, editar y borrar plantillas en Meta desde Redzy, y guardar el archivo de su encabezado. */
@Injectable()
export class TemplateAdminService {
  private readonly logger = new Logger(TemplateAdminService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly channels: ChannelsService,
    private readonly templates: TemplatesService,
    private readonly audit: AuditService,
  ) {}

  /** Lo que la pantalla necesita para ofrecer la gestión: si esta persona puede y en qué cuentas de WhatsApp. */
  async management() {
    const { accountId } = TenantContext.current();
    const [canManage, accounts] = await Promise.all([this.templates.canManage(), this.channels.whatsappAccounts(accountId)]);
    return { canManage, accounts: accounts.filter((a) => a.wabaId).map((a) => ({ wabaId: a.wabaId!, channels: a.channels.map((c) => c.name) })) };
  }

  /** `keepFile`: el archivo queda fijo y se envía siempre; sin él solo sirve de muestra para Meta y se elige en cada envío. */
  async create(input: { wabaId: string; name: string; language: string; draft: TemplateDraft; keepFile?: boolean }, upload?: UploadedMedia): Promise<TemplateView> {
    await this.templates.assertCanManage();
    const { accountId } = TenantContext.current();
    const { wabaId, name, language, draft, keepFile = true } = input;
    this.assertValid([validateTemplateName(name), ...validateDraft(draft)]);
    const channel = await this.channelOf(accountId, wabaId);
    if (await this.prisma.messageTemplate.findFirst({ where: { accountId, wabaId, name, language }, select: { id: true } })) {
      throw new ConflictException('Ya hay una plantilla con ese nombre en ese idioma. Cambia el nombre o edita la que existe.');
    }
    const file = this.fileFor(draft, upload);
    const components = draftComponents(draft, file ? await this.sample(channel, file) : undefined);
    const remote = await this.meta(() => this.channels.createTemplate(channel, { name, language, category: draft.category, components }));

    let saved: MessageTemplate;
    try {
      saved = await this.prisma.messageTemplate.create({
        data: {
          accountId,
          wabaId,
          name,
          language,
          category: (KNOWN_CATEGORIES.has(remote.category) ? remote.category : draft.category) as TemplateCategory,
          status: templateStatus(remote.status),
          body: draft.body.trim(),
          components: components as Prisma.InputJsonValue,
          parameterFormat: 'POSITIONAL',
          metaId: remote.id,
          ...(file && keepFile ? { media: { create: this.mediaData(accountId, file) } } : {}),
        },
      });
    } catch (e) {
      // Meta ya la tiene: no se pierde, «Actualizar plantillas» la trae (sin la copia del archivo).
      this.logger.error(`La plantilla se creó en Meta pero no se pudo guardar aquí (${(e as Error).name})`);
      throw new ConflictException('Meta recibió la plantilla, pero no se pudo guardar en Redzy. Pulsa «Actualizar plantillas» para traerla.');
    }
    await this.audit.log('template.created', 'MessageTemplate', saved.id, { name, language, category: saved.category, wabaId, media: file?.kind ?? null, fixedFile: Boolean(file && keepFile) });
    return this.view(accountId, saved.id);
  }

  async update(id: string, draft: TemplateDraft, upload?: UploadedMedia, keepFile = true): Promise<TemplateView> {
    await this.templates.assertCanManage();
    const { accountId } = TenantContext.current();
    const template = await this.remoteTemplate(accountId, id);
    if (!EDITABLE.has(template.status)) {
      throw new UnprocessableEntityException(template.status === 'PENDING' ? 'Meta todavía la está revisando: se puede editar cuando responda.' : 'En este estado Meta no deja editar la plantilla.');
    }
    // Editar reemplaza la plantilla entera: si tiene partes que el formulario no conoce, se perderían.
    if (template.parameterFormat !== 'POSITIONAL' || parseTemplate({ ...template, hasMedia: true }).unsupported) {
      throw new UnprocessableEntityException('Esta plantilla tiene partes que Redzy aún no maneja: edítala en Meta para no perderlas.');
    }
    this.assertValid(validateDraft(draft));
    const channel = await this.channelOf(accountId, template.wabaId);

    // El archivo: el nuevo si llegó; si no, la copia guardada (Meta pide la muestra otra vez en cada edición).
    const file = this.fileFor(draft, upload, false);
    const kind = draft.header && draft.header.type !== 'TEXT' ? draft.header.type : null;
    let reused: RemoteFile | undefined;
    if (kind && !file) {
      const stored = await this.prisma.templateMedia.findFirst({ where: { accountId, templateId: id } });
      if (!stored || stored.kind !== kind) throw new BadRequestException('Sube el archivo del encabezado');
      reused = { data: stored.data, mimeType: stored.mimeType, fileName: stored.fileName };
    }
    const sampleFile = file ?? reused;
    const components = draftComponents(draft, sampleFile ? await this.sample(channel, sampleFile) : undefined);
    // Meta no deja cambiar la categoría de una plantilla aprobada.
    const category = template.status === 'APPROVED' ? undefined : draft.category;
    await this.meta(() => this.channels.editTemplate(channel, template.metaId!, { components, category }));

    await this.prisma
      .$transaction([
      this.prisma.messageTemplate.update({
        where: { id, accountId },
        data: { components: components as Prisma.InputJsonValue, body: draft.body.trim(), ...(category ? { category } : {}), status: 'PENDING', rejectedReason: null },
      }),
      // La copia fija: se reemplaza si llegó archivo y se quiere fijo; se quita si ya no lleva archivo o se elige en cada envío.
      ...(file && keepFile
        ? [this.prisma.templateMedia.deleteMany({ where: { accountId, templateId: id } }), this.prisma.templateMedia.create({ data: { ...this.mediaData(accountId, file), templateId: id } })]
        : kind && keepFile
          ? []
          : [this.prisma.templateMedia.deleteMany({ where: { accountId, templateId: id } })]),
      ])
      .catch((e: unknown) => {
        // Meta ya tiene el cambio: al actualizar, la lista lo trae.
        this.logger.error(`La plantilla se editó en Meta pero no se pudo guardar aquí (${(e as Error).name})`);
        throw new ConflictException('Meta recibió los cambios, pero no se pudieron guardar en Redzy. Pulsa «Actualizar plantillas» para traerlos.');
      });
    await this.audit.log('template.updated', 'MessageTemplate', id, { name: template.name, language: template.language, media: file?.kind ?? (kind ? 'sin cambios' : null), fixedFile: Boolean(kind && keepFile) });
    return this.view(accountId, id);
  }

  async remove(id: string): Promise<void> {
    await this.templates.assertCanManage();
    const { accountId } = TenantContext.current();
    const template = await this.remoteTemplate(accountId, id);
    const channel = await this.channelOf(accountId, template.wabaId);
    await this.meta(() => this.channels.deleteTemplate(channel, template.metaId!, template.name));
    // La copia del archivo se va con ella (borrado en cascada); los mensajes enviados conservan su texto.
    await this.prisma.messageTemplate.deleteMany({ where: { id, accountId } });
    await this.audit.log('template.deleted', 'MessageTemplate', id, { name: template.name, language: template.language, wabaId: template.wabaId });
  }

  /** Cuántos envíos automáticos dependen de la plantilla: se avisa antes de borrarla. */
  async usage(id: string): Promise<{ automations: number; reminders: number }> {
    await this.templates.assertCanManage();
    const { accountId } = TenantContext.current();
    const template = await this.prisma.messageTemplate.findFirst({ where: { id, accountId } });
    if (!template) throw new NotFoundException('Plantilla no encontrada');
    const [automations, reminders] = await Promise.all([
      this.prisma.automation.findMany({ where: { accountId }, select: { graph: true } }),
      this.prisma.scheduledReminder.count({
        where: { accountId, status: 'PENDING', kind: 'TEMPLATE', templateName: template.name, OR: [{ templateLanguage: null }, { templateLanguage: template.language }] },
      }),
    ]);
    const uses = (graph: unknown) =>
      ((graph as { nodes?: { data?: { templateName?: string; templateLanguage?: string } }[] } | null)?.nodes ?? []).some(
        (n) => n.data?.templateName === template.name && (!n.data.templateLanguage || n.data.templateLanguage === template.language),
      );
    return { automations: automations.filter((a) => uses(a.graph)).length, reminders };
  }

  /** Guarda (o reemplaza) el archivo fijo del encabezado: con él la plantilla se envía siempre con ese archivo. */
  async setMedia(id: string, upload: UploadedMedia | undefined): Promise<TemplateView> {
    await this.templates.assertCanManage();
    const { accountId } = TenantContext.current();
    const template = await this.prisma.messageTemplate.findFirst({ where: { id, accountId } });
    if (!template) throw new NotFoundException('Plantilla no encontrada');
    const kind = headerMediaKind(template.components);
    if (!kind) throw new BadRequestException('Esta plantilla no lleva archivo en el encabezado');
    const file = this.checked(kind, upload);
    await this.prisma.$transaction([
      this.prisma.templateMedia.deleteMany({ where: { accountId, templateId: id } }),
      this.prisma.templateMedia.create({ data: { ...this.mediaData(accountId, file), templateId: id } }),
    ]);
    await this.audit.log('template.media_updated', 'MessageTemplate', id, { name: template.name, language: template.language, media: kind, sizeBytes: file.data.byteLength });
    return this.view(accountId, id);
  }

  /** Quita el archivo fijo: desde entonces el archivo se elige en cada envío. */
  async removeMedia(id: string): Promise<TemplateView> {
    await this.templates.assertCanManage();
    const { accountId } = TenantContext.current();
    const template = await this.prisma.messageTemplate.findFirst({ where: { id, accountId } });
    if (!template) throw new NotFoundException('Plantilla no encontrada');
    const { count } = await this.prisma.templateMedia.deleteMany({ where: { accountId, templateId: id } });
    if (count) await this.audit.log('template.media_removed', 'MessageTemplate', id, { name: template.name, language: template.language });
    return this.view(accountId, id);
  }

  /** El archivo guardado, para la vista previa. Solo dentro de la empresa. */
  async getMedia(id: string): Promise<{ data: Uint8Array; mimeType: string; fileName: string }> {
    const { accountId } = TenantContext.current();
    const media = await this.prisma.templateMedia.findFirst({ where: { accountId, templateId: id }, select: { data: true, mimeType: true, fileName: true } });
    if (!media) throw new NotFoundException('Esta plantilla no tiene un archivo guardado');
    return media;
  }

  // ───────────── Internos ─────────────

  private assertValid(problems: (string | null)[]) {
    const errors = problems.filter((p): p is string => Boolean(p));
    if (errors.length) throw new BadRequestException({ message: errors.join(' · '), errors });
  }

  /** Un número real de esa cuenta de WhatsApp, por el que se habla con Meta. */
  private async channelOf(accountId: string, wabaId: string): Promise<ChannelConnection> {
    const account = wabaId ? (await this.channels.whatsappAccounts(accountId)).find((a) => a.wabaId === wabaId) : undefined;
    if (!account?.channels.length) throw new BadRequestException('Para gestionar plantillas hace falta un número real de WhatsApp conectado a esa cuenta, con su ID de cuenta de mensajes.');
    return account.channels[0]!;
  }

  /** La plantilla, si es de esta empresa y existe en Meta (las de ejemplo no). */
  private async remoteTemplate(accountId: string, id: string) {
    const template = await this.prisma.messageTemplate.findFirst({ where: { id, accountId } });
    if (!template) throw new NotFoundException('Plantilla no encontrada');
    if (!template.wabaId) throw new BadRequestException('Las plantillas de ejemplo no están en Meta: no se editan ni se borran.');
    if (!template.metaId) throw new BadRequestException('Falta el identificador de Meta de esta plantilla. Pulsa «Actualizar plantillas» y vuelve a intentarlo.');
    return template;
  }

  private checked(kind: MediaKind, upload: UploadedMedia | undefined): RemoteFile & { kind: MediaKind } {
    if (!upload) throw new BadRequestException('Sube el archivo del encabezado');
    const accepted = acceptMediaFile(kind, upload);
    if (!accepted.ok) throw new BadRequestException(accepted.reason);
    return accepted.file;
  }

  /** El archivo que acompaña al borrador, ya comprobado; `null` si el encabezado no lleva archivo (o no llegó y no es obligatorio). */
  private fileFor(draft: TemplateDraft, upload: UploadedMedia | undefined, required = true) {
    const kind = draft.header && draft.header.type !== 'TEXT' ? draft.header.type : null;
    if (!kind || (!upload && !required)) return null;
    return this.checked(kind, upload);
  }

  private mediaData(accountId: string, file: RemoteFile & { kind: MediaKind }) {
    return { accountId, kind: file.kind, mimeType: file.mimeType, fileName: file.fileName, sizeBytes: file.data.byteLength, data: new Uint8Array(file.data) };
  }

  private sample(channel: ChannelConnection, file: RemoteFile) {
    return this.meta(() => this.channels.uploadTemplateSample(channel, { data: file.data, mimeType: file.mimeType, fileName: file.fileName }));
  }

  /** Lo que Meta rechaza se le muestra a la persona tal cual (ya viene en español y sin el token). */
  private async meta<T>(call: () => Promise<T>): Promise<T> {
    try {
      return await call();
    } catch (e) {
      if (e instanceof BadRequestException) throw e;
      if (e instanceof MetaApiError) throw new UnprocessableEntityException(e.message);
      // Un fallo interno (credenciales ilegibles, por ejemplo) no se le muestra a la persona.
      this.logger.error(`Fallo al hablar con Meta: ${(e as Error).name}`);
      throw new UnprocessableEntityException('No se pudo completar la operación con Meta. Revisa la conexión del número en Canales e inténtalo de nuevo.');
    }
  }

  private async view(accountId: string, id: string): Promise<TemplateView> {
    return withStructure(await this.prisma.messageTemplate.findFirstOrThrow({ where: { id, accountId }, include: { media: MEDIA_INFO } }));
  }
}
