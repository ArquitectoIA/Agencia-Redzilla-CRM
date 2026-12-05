import { BadRequestException, ConflictException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { TenantContext, type TenantScope } from '../../common/context/tenant-context.js';
import { PrismaService } from '../../infrastructure/prisma/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';
import { ChannelsService } from '../channels/channels.service.js';
import { InboxService } from '../inbox/inbox.service.js';
import { PipelineService } from '../pipeline/pipeline.service.js';
import { TagsService } from '../tags/tags.service.js';
import { UsersService } from '../users/users.service.js';
import { AudienceService } from './audience.service.js';
import { BroadcastsService } from './broadcasts.service.js';
import type { Draft, UpdateDraft, Variables } from './draft.schema.js';
import { Prisma } from '../../generated/prisma/client.js';

export type Missing = 'TEMPLATE' | 'VARIABLES' | 'MEDIA' | 'AUDIENCE';

const unique = (ids: string[] | undefined) => [...new Set(ids ?? [])];

/** El borrador de una difusión: crearlo, editarlo y decir qué le falta para poder enviarse. */
@Injectable()
export class BroadcastDraftsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly broadcasts: BroadcastsService,
    private readonly audience: AudienceService,
    private readonly inbox: InboxService,
    private readonly channels: ChannelsService,
    private readonly tags: TagsService,
    private readonly pipeline: PipelineService,
    private readonly users: UsersService,
    private readonly audit: AuditService,
  ) {}

  async create(draft: Draft) {
    const scope = TenantContext.current();
    await this.validate(scope, draft);
    const row = await this.prisma.broadcast.create({
      data: { accountId: scope.accountId, createdById: scope.userId, ...this.columns(draft) },
    });
    // R6: solo identificadores; ni el nombre de la difusión ni valores de columnas.
    await this.audit.log('broadcast.created', 'Broadcast', row.id, { channelId: draft.channelId, templateName: draft.template.name, templateLanguage: draft.template.language });
    return this.broadcasts.view(row);
  }

  async update(id: string, input: UpdateDraft) {
    const scope = TenantContext.current();
    const current = await this.broadcasts.findVisible(id, scope);
    if (current.status !== 'DRAFT' && current.status !== 'SCHEDULED') throw new ConflictException('Solo se puede editar una difusión en borrador o programada');
    if (current.status === 'SCHEDULED' && input.consent !== true) {
      throw new BadRequestException({ message: 'Para guardar cambios en una difusión programada marca de nuevo la casilla de responsabilidad', code: 'CONSENT_REQUIRED' });
    }
    const { consent, ...draft } = input;
    await this.validate(scope, draft);
    // Condicionada al estado: si otra acción la cambió mientras tanto, gana esa y esta no escribe.
    const saved = await this.prisma.broadcast.updateMany({
      where: { id, accountId: scope.accountId, status: current.status },
      data: { ...this.columns(draft), ...(current.status === 'SCHEDULED' && consent ? { consentById: scope.userId, consentAt: new Date() } : {}) },
    });
    if (!saved.count) throw new ConflictException('La difusión cambió de estado mientras la editabas');
    await this.audit.log('broadcast.updated', 'Broadcast', id, { status: current.status, templateName: draft.template.name, templateLanguage: draft.template.language });
    return this.broadcasts.view(await this.broadcasts.findVisible(id, scope));
  }

  /** Qué le falta a la difusión para poder enviarse. La plantilla se vuelve a mirar: pudo dejar de estar aprobada. */
  async readiness(id: string): Promise<{ ready: boolean; missing: Missing[] }> {
    const scope = TenantContext.current();
    const row = await this.broadcasts.findVisible(id, scope);
    const variables = row.variables as Variables;
    const audience = row.audience as Draft['audience'];
    const fileId = (row.media as { fileId?: string } | null)?.fileId;
    const missing: Missing[] = [];

    const template = await this.inbox.broadcastTemplate(scope.accountId, row.channelId, row.templateName, row.templateLanguage);
    if (!template || template.status !== 'APPROVED' || template.structure.unsupported) {
      missing.push('TEMPLATE');
    } else {
      if (template.structure.slots.some((s) => !variables[s.key])) missing.push('VARIABLES');
      const { headerMedia, needsMedia } = template.structure;
      const fileOk = fileId ? (await this.inbox.libraryFileKind(scope.accountId, fileId)) === headerMedia : false;
      if (headerMedia && ((needsMedia && !fileOk) || (fileId && !fileOk))) missing.push('MEDIA');
    }

    // Una columna que la carga ya no tiene (o una carga que ya no existe) deja ese hueco sin origen.
    const imp = audience.importId ? await this.audience.findImport(audience.importId, scope) : null;
    const columns = new Set((imp?.columns as string[] | undefined) ?? []);
    if (Object.values(variables).some((v) => v.kind === 'COLUMN' && !columns.has(v.column)) && !missing.includes('VARIABLES')) missing.push('VARIABLES');

    // R8: una carga sin confirmar (o que ya no está) es audiencia que falta.
    const hasFilters = !!audience.filters;
    if (!audience.all && !hasFilters && !imp?.confirmedAt) missing.push('AUDIENCE');
    else if (audience.importId && !imp?.confirmedAt) missing.push('AUDIENCE');
    return { ready: missing.length === 0, missing };
  }

  private columns(draft: Draft) {
    return {
      name: draft.name,
      channelId: draft.channelId,
      templateName: draft.template.name,
      templateLanguage: draft.template.language,
      variables: draft.variables as Prisma.InputJsonValue,
      // R34: del archivo solo se guarda su id de la biblioteca; el de Meta se obtiene al empezar el envío.
      media: draft.mediaFileId ? { fileId: draft.mediaFileId } : Prisma.JsonNull,
      audience: draft.audience as Prisma.InputJsonValue,
    };
  }

  /** R3: todo identificador se resuelve con la cuenta de quien pide; uno ajeno responde «no existe», nunca se descarta. */
  private async validate(scope: TenantScope, draft: Draft) {
    const { accountId } = scope;
    if (!(await this.channels.findById(accountId, draft.channelId))) throw new NotFoundException('Canal no encontrado');

    const f = draft.audience.filters;
    await this.allExist(unique(f?.tagIds), (ids) => this.tags.idsInAccount(accountId, ids), 'Etiqueta no encontrada');
    await this.allExist(unique(f?.stageIds), (ids) => this.pipeline.stageIdsInAccount(accountId, ids), 'Etapa no encontrada');
    await this.allExist(unique(f?.channelIds), (ids) => this.channels.idsInAccount(accountId, ids), 'Canal no encontrado');
    await this.allExist(unique(f?.ownerIds), async (ids) => [...(await this.users.namesById(accountId, ids)).keys()], 'Responsable no encontrado');
    const imp = draft.audience.importId ? await this.audience.requireImport(draft.audience.importId, scope) : null;

    const template = await this.inbox.broadcastTemplate(accountId, draft.channelId, draft.template.name, draft.template.language);
    if (!template) throw new NotFoundException('Plantilla no encontrada');
    if (template.status !== 'APPROVED') throw new UnprocessableEntityException('La plantilla no está aprobada por Meta');
    if (template.structure.unsupported) throw new UnprocessableEntityException(`La plantilla aún no se puede enviar: ${template.structure.unsupported}`);

    const slots = new Set(template.structure.slots.map((s) => s.key));
    const columns = new Set((imp?.columns as string[] | undefined) ?? []);
    for (const [key, source] of Object.entries(draft.variables)) {
      if (!slots.has(key)) throw new UnprocessableEntityException(`La plantilla no tiene el hueco «${key}»`);
      if (source.kind === 'COLUMN') {
        if (!imp) throw new UnprocessableEntityException('Un hueco con dato del archivo necesita un archivo en la audiencia');
        if (!columns.has(source.column)) throw new UnprocessableEntityException(`El archivo no tiene la columna «${source.column}»`);
      }
    }

    if (draft.mediaFileId) {
      const kind = await this.inbox.libraryFileKind(accountId, draft.mediaFileId);
      if (!kind) throw new NotFoundException('Archivo no encontrado');
      if (!template.structure.headerMedia) throw new UnprocessableEntityException('Esta plantilla no lleva archivo');
      if (kind !== template.structure.headerMedia) throw new UnprocessableEntityException('El archivo no es del tipo que pide la cabecera de la plantilla');
    }
  }

  private async allExist(ids: string[], found: (ids: string[]) => Promise<string[]>, message: string) {
    if (!ids.length) return;
    if ((await found(ids)).length !== ids.length) throw new NotFoundException(message);
  }
}
