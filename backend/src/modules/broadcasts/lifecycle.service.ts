import { BadRequestException, ConflictException, Injectable, Logger, UnprocessableEntityException } from '@nestjs/common';
import { TenantContext, type TenantScope } from '../../common/context/tenant-context.js';
import { PrismaService } from '../../infrastructure/prisma/prisma.service.js';
import { Prisma, type Broadcast, type BroadcastStatus } from '../../generated/prisma/client.js';
import { AuditService } from '../audit/audit.service.js';
import { AudienceService, type AudienceFilters, type AudienceSpec } from './audience.service.js';
import { BroadcastEngineService } from './engine.service.js';
import { BroadcastsService } from './broadcasts.service.js';
import type { Draft, Variables } from './draft.schema.js';
import { BroadcastDraftsService } from './drafts.service.js';
import type { ScheduleInput, StartInput } from './lifecycle.schema.js';
import { VariablesService } from './variables.service.js';

/** Filas por `createMany`: con 5 000 destinatarios son 5 consultas dentro de la misma transacción. */
const ROWS_PER_INSERT = 1000;
/** Margen para la transacción que crea las filas; el valor de Prisma por defecto (5 s) se queda corto con miles. */
const TX_OPTIONS = { maxWait: 10_000, timeout: 120_000 };

const EDITABLE: BroadcastStatus[] = ['DRAFT', 'SCHEDULED'];

/** La audiencia guardada (fechas como texto) a la que entiende `audience.resolve`. */
export function audienceSpecOf(stored: Draft['audience']): AudienceSpec {
  const f = stored.filters;
  const filters: AudienceFilters | undefined = f && {
    ...(f.tagIds ? { tagIds: f.tagIds } : {}),
    ...(f.stageIds ? { stageIds: f.stageIds } : {}),
    ...(f.ownerIds ? { ownerIds: f.ownerIds } : {}),
    ...(f.channelIds ? { channelIds: f.channelIds } : {}),
    ...(f.lastMessage ? { lastMessage: { ...(f.lastMessage.before ? { before: new Date(f.lastMessage.before) } : {}), ...(f.lastMessage.after ? { after: new Date(f.lastMessage.after) } : {}) } } : {}),
  };
  return { ...(stored.all ? { all: true } : {}), ...(stored.importId ? { importId: stored.importId } : {}), ...(filters ? { filters } : {}) };
}

/**
 * Resumen, enviar ahora, programar y cancelar. No envía ningún mensaje: deja la difusión en `SENDING` con sus filas
 * `PENDING` (o en `SCHEDULED`); quien las procesa es el motor. Toda transición es una actualización condicionada al
 * estado esperado, así dos acciones a la vez nunca se pisan.
 */
@Injectable()
export class BroadcastLifecycleService {
  private readonly logger = new Logger(BroadcastLifecycleService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly broadcasts: BroadcastsService,
    private readonly drafts: BroadcastDraftsService,
    private readonly audience: AudienceService,
    private readonly variables: VariablesService,
    private readonly audit: AuditService,
    private readonly engine: BroadcastEngineService,
  ) {}

  /** Cuántos recibirían y cuántos quedan fuera, calculado ahora y con el alcance de quien pregunta (R2). */
  async summary(id: string) {
    const scope = TenantContext.current();
    const row = await this.broadcasts.findVisible(id, scope);
    if (!EDITABLE.includes(row.status)) throw new ConflictException('La difusión ya empezó: su resumen está en los contadores');
    return this.audience.preview(audienceSpecOf(row.audience as Draft['audience']), scope);
  }

  async start(id: string, input: StartInput) {
    const scope = TenantContext.current();
    const row = await this.broadcasts.findVisible(id, scope);
    this.requireConsent(input.consent);
    this.requireStatus(row.status);
    const { sendable, excluded } = await this.prepare(row, scope);

    // Los valores de cada hueco se resuelven fuera de la transacción: dentro solo van escrituras.
    const audience = row.audience as Draft['audience'];
    const rows: Prisma.BroadcastRecipientCreateManyInput[] = [];
    for await (const batch of this.variables.resolveAll(scope.accountId, row.variables as Variables, sendable, audience.importId)) {
      for (const [personId, values] of batch) rows.push({ accountId: scope.accountId, broadcastId: id, personId, values });
    }

    // R11: filas, contadores y estado en una sola transacción. Primero la transición condicionada: quien pierde la
    // carrera no crea nada.
    await this.prisma.$transaction(async (tx) => {
      const moved = await tx.broadcast.updateMany({
        where: { id, accountId: scope.accountId, status: row.status },
        data: { status: 'SENDING', startedAt: new Date(), scheduledAt: null, consentById: scope.userId, consentAt: new Date(), recipientsCount: rows.length, pendingCount: rows.length },
      });
      if (!moved.count) throw new ConflictException('La difusión cambió de estado mientras la empezabas');
      for (let i = 0; i < rows.length; i += ROWS_PER_INSERT) await tx.broadcastRecipient.createMany({ data: rows.slice(i, i + ROWS_PER_INSERT) });
    }, TX_OPTIONS);

    // R6: solo identificadores y cantidades.
    await this.audit.log('broadcast.started', 'Broadcast', id, { recipients: rows.length, excluded, templateName: row.templateName, channelId: row.channelId });
    // Si la cola no responde ahora, la difusión no se pierde: sus filas ya están en la base y el reloj la vuelve a poner (R16).
    await this.engine.enqueue(id, scope.accountId).catch((e: Error) => this.logger.error(`No se pudo encolar la difusión ${id}: ${e.name}`));
    return { id, status: 'SENDING' as const, recipients: rows.length, excluded };
  }

  async schedule(id: string, input: ScheduleInput) {
    const scope = TenantContext.current();
    const row = await this.broadcasts.findVisible(id, scope);
    this.requireConsent(input.consent);
    this.requireStatus(row.status);
    const at = new Date(input.at);
    if (at.getTime() <= Date.now()) throw new UnprocessableEntityException({ message: 'La hora elegida ya pasó', code: 'SCHEDULE_IN_PAST' });
    const { sendable, excluded } = await this.prepare(row, scope);

    const moved = await this.prisma.broadcast.updateMany({
      where: { id, accountId: scope.accountId, status: row.status },
      data: { status: 'SCHEDULED', scheduledAt: at, consentById: scope.userId, consentAt: new Date() },
    });
    if (!moved.count) throw new ConflictException('La difusión cambió de estado mientras la programabas');
    await this.audit.log('broadcast.scheduled', 'Broadcast', id, { scheduledAt: at.toISOString(), recipients: sendable.length, excluded });
    return { id, status: 'SCHEDULED' as const, scheduledAt: at, recipients: sendable.length, excluded };
  }

  async cancel(id: string) {
    const scope = TenantContext.current();
    const row = await this.broadcasts.findVisible(id, scope);
    if (row.status === 'FINISHED' || row.status === 'CANCELED') throw new ConflictException('La difusión ya terminó o ya estaba cancelada');
    const canceled = await this.prisma.$transaction(async (tx) => {
      const moved = await tx.broadcast.updateMany({
        where: { id, accountId: scope.accountId, status: row.status },
        data: { status: 'CANCELED', cancelReason: 'MANUAL' },
      });
      if (!moved.count) throw new ConflictException('La difusión cambió de estado mientras la cancelabas');
      // Los enviados no se tocan: solo lo que aún no salió.
      const rows = await tx.broadcastRecipient.updateMany({ where: { broadcastId: id, accountId: scope.accountId, status: 'PENDING' }, data: { status: 'CANCELED' } });
      if (rows.count) await tx.broadcast.updateMany({ where: { id, accountId: scope.accountId }, data: { pendingCount: { decrement: rows.count } } });
      return rows.count;
    }, TX_OPTIONS);
    await this.audit.log('broadcast.canceled', 'Broadcast', id, { previousStatus: row.status, canceledRecipients: canceled });
    return this.broadcasts.view(await this.broadcasts.findVisible(id, scope));
  }

  private requireConsent(consent: boolean | undefined) {
    if (consent !== true) {
      throw new BadRequestException({ message: 'Marca la casilla de responsabilidad para continuar', code: 'CONSENT_REQUIRED' });
    }
  }

  private requireStatus(status: BroadcastStatus) {
    if (!EDITABLE.includes(status)) throw new ConflictException('Solo se puede enviar o programar una difusión en borrador o programada');
  }

  /**
   * Lo que se comprueba en el momento: que nada falte (la plantilla pudo dejar de estar aprobada, R8) y que quede alguien
   * a quien enviar DESPUÉS de quitar a quien no tiene identificador, está de baja, bloqueado, fusionado o borrado.
   */
  private async prepare(row: Broadcast, scope: TenantScope) {
    const readiness = await this.drafts.readiness(row.id);
    if (!readiness.ready) throw new UnprocessableEntityException({ message: 'A la difusión le falta algo para poder enviarse', code: 'NOT_READY', missing: readiness.missing });
    const people = await this.audience.classify(audienceSpecOf(row.audience as Draft['audience']), scope);
    if (!people.sendable.length) throw new UnprocessableEntityException({ message: 'La audiencia no tiene a nadie a quien enviar', code: 'AUDIENCE_EMPTY', excluded: people.excluded });
    return people;
  }
}
