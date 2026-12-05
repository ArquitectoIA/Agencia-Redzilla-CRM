import { Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { TenantContext, type TenantScope } from '../../common/context/tenant-context.js';
import { ChannelsService } from '../channels/channels.service.js';
import { MessagingLimitService } from '../channels/messaging-limit.js';
import { InboxService } from '../inbox/inbox.service.js';
import { PipelineService } from '../pipeline/pipeline.service.js';
import { TagsService } from '../tags/tags.service.js';
import { UsersService } from '../users/users.service.js';
import { AudienceService } from './audience.service.js';
import type { Definition } from './definition.schema.js';
import { audienceSpecOf } from './audience-spec.js';

/** `AUDIENCE_TOO_LARGE`: a quien se puede enviar pasa el tope de destinatarios (R45); solo lo dicen `preview` y el reloj. */
export type Missing = 'TEMPLATE' | 'VARIABLES' | 'MEDIA' | 'AUDIENCE' | 'AUDIENCE_TOO_LARGE';

const unique = (ids: string[] | undefined) => [...new Set(ids ?? [])];

/**
 * La definición de una difusión (lo que manda la pantalla): comprueba que todo lo que nombra exista en la cuenta de
 * quien pide y dice qué le falta para poder enviarse. No escribe nada (R37).
 */
@Injectable()
export class BroadcastDefinitionService {
  constructor(
    private readonly audience: AudienceService,
    private readonly inbox: InboxService,
    private readonly channels: ChannelsService,
    private readonly tags: TagsService,
    private readonly pipeline: PipelineService,
    private readonly users: UsersService,
    private readonly limits: MessagingLimitService,
  ) {}

  /**
   * Vista previa: qué falta y cuántos recibirían o quedan fuera, con el alcance de quien pregunta (R2). R45: dice el tope de
   * destinatarios de ese canal y cuántos sobran (`over`); si sobra alguien, `missing` lleva `AUDIENCE_TOO_LARGE`.
   */
  async preview(def: Definition) {
    const scope = TenantContext.current();
    const { missing } = await this.inspect(scope, def);
    const summary = await this.audience.preview(audienceSpecOf(def.audience), scope);
    const cap = await this.limits.recipientCap(scope.accountId, def.channelId);
    const over = Math.max(0, summary.recipients - cap);
    return { missing: over > 0 ? [...missing, 'AUDIENCE_TOO_LARGE' as const] : missing, ...summary, cap, over };
  }

  /**
   * R3: todo identificador se resuelve con la cuenta de quien pide; uno ajeno responde «no existe», nunca se descarta.
   * Después, qué le falta. La plantilla se mira ahora: pudo dejar de estar aprobada.
   */
  async inspect(scope: TenantScope, def: Definition): Promise<{ missing: Missing[] }> {
    const { accountId } = scope;
    if (!(await this.channels.findById(accountId, def.channelId))) throw new NotFoundException('Canal no encontrado');

    const f = def.audience.filters;
    await this.allExist(unique(f?.tagIds), (ids) => this.tags.idsInAccount(accountId, ids), 'Etiqueta no encontrada');
    await this.allExist(unique(f?.stageIds), (ids) => this.pipeline.stageIdsInAccount(accountId, ids), 'Etapa no encontrada');
    await this.allExist(unique(f?.channelIds), (ids) => this.channels.idsInAccount(accountId, ids), 'Canal no encontrado');
    await this.allExist(unique(f?.ownerIds), async (ids) => [...(await this.users.namesById(accountId, ids)).keys()], 'Responsable no encontrado');
    const imp = def.audience.importId ? await this.audience.requireImport(def.audience.importId, scope) : null;

    const template = await this.inbox.broadcastTemplate(accountId, def.channelId, def.template.name, def.template.language);
    if (!template) throw new NotFoundException('Plantilla no encontrada');

    const columns = new Set((imp?.columns as string[] | undefined) ?? []);
    for (const source of Object.values(def.variables)) {
      if (source.kind !== 'COLUMN') continue;
      if (!imp) throw new UnprocessableEntityException('Un hueco con dato del archivo necesita un archivo en la audiencia');
      if (!columns.has(source.column)) throw new UnprocessableEntityException(`El archivo no tiene la columna «${source.column}»`);
    }

    const missing: Missing[] = [];
    if (template.status !== 'APPROVED' || template.structure.unsupported) {
      missing.push('TEMPLATE');
    } else {
      const slots = new Set(template.structure.slots.map((s) => s.key));
      for (const key of Object.keys(def.variables)) {
        if (!slots.has(key)) throw new UnprocessableEntityException(`La plantilla no tiene el hueco «${key}»`);
      }
      if (template.structure.slots.some((s) => !def.variables[s.key])) missing.push('VARIABLES');

      const { headerMedia, needsMedia } = template.structure;
      if (def.mediaFileId) {
        const kind = await this.inbox.libraryFileKind(accountId, def.mediaFileId);
        if (!kind) throw new NotFoundException('Archivo no encontrado');
        if (!headerMedia) throw new UnprocessableEntityException('Esta plantilla no lleva archivo');
        if (kind !== headerMedia) throw new UnprocessableEntityException('El archivo no es del tipo que pide la cabecera de la plantilla');
      } else if (headerMedia && needsMedia) {
        missing.push('MEDIA');
      }
    }

    // R8: una carga sin confirmar es audiencia que falta.
    if (imp && !imp.confirmedAt) missing.push('AUDIENCE');
    return { missing };
  }

  /**
   * Lo mismo que `inspect`, pero para el momento de arrancar una programada: nunca lanza por «ya no existe» o «ya no es
   * válido», dice qué pasó. `TEMPLATE`: plantilla retirada o no aprobada. `CHANNEL`: el canal ya no existe o no está
   * conectado. `OTHER`: cualquier otra cosa que ya no sirve (archivo o carga borrados, etiqueta o etapa que ya no existen,
   * huecos sin origen) — `missing` lleva la lista cuando la hay.
   */
  async revalidate(scope: TenantScope, def: Definition): Promise<{ ok: true } | { ok: false; cause: 'TEMPLATE' | 'CHANNEL' | 'OTHER'; missing: Missing[] }> {
    const { accountId } = scope;
    const channel = await this.channels.findById(accountId, def.channelId);
    if (!channel || channel.status !== 'CONNECTED') return { ok: false, cause: 'CHANNEL', missing: [] };
    const template = await this.inbox.broadcastTemplate(accountId, def.channelId, def.template.name, def.template.language);
    if (!template || template.status !== 'APPROVED' || template.structure.unsupported) return { ok: false, cause: 'TEMPLATE', missing: [] };
    try {
      const { missing } = await this.inspect(scope, def);
      return missing.length ? { ok: false, cause: 'OTHER', missing } : { ok: true };
    } catch (e) {
      if (e instanceof NotFoundException || e instanceof UnprocessableEntityException) return { ok: false, cause: 'OTHER', missing: [] };
      throw e;
    }
  }

  private async allExist(ids: string[], found: (ids: string[]) => Promise<string[]>, message: string) {
    if (!ids.length) return;
    if ((await found(ids)).length !== ids.length) throw new NotFoundException(message);
  }
}
