import { BadRequestException, ConflictException, Inject, Injectable, Logger, Optional, UnprocessableEntityException } from '@nestjs/common';
import { TenantContext, type TenantScope } from '../../common/context/tenant-context.js';
import { MessagingLimitService } from '../channels/messaging-limit.js';
import { PrismaService } from '../../infrastructure/prisma/prisma.service.js';
import { Prisma, type Broadcast } from '../../generated/prisma/client.js';
import { AuditService } from '../audit/audit.service.js';
import { UsersService } from '../users/users.service.js';
import { AudienceService, type ExclusionReason } from './audience.service.js';
import { audienceSpecOf } from './audience-spec.js';
import { memberCanSend } from './broadcasts-access.service.js';
import { BroadcastDefinitionService, type Missing } from './definition.service.js';
import { BroadcastEngineService } from './engine.service.js';
import { BROADCAST_NOTICE, tell, type BroadcastNotice } from './live-notice.js';
import { BroadcastsService } from './broadcasts.service.js';
import type { CreateInput, Definition, Variables } from './definition.schema.js';
import { VariablesService } from './variables.service.js';

/** Filas por `createMany`: con 5 000 destinatarios son 5 consultas dentro de la misma transacción. */
const ROWS_PER_INSERT = 1000;
/** Margen para la transacción que crea las filas; el valor de Prisma por defecto (5 s) se queda corto con miles. */
const TX_OPTIONS = { maxWait: 10_000, timeout: 120_000 };

/** Un año hacia adelante: más lejos no se programa. */
const maxScheduleDate = () => {
  const limit = new Date();
  limit.setFullYear(limit.getFullYear() + 1);
  return limit;
};

/** JSON con las llaves ordenadas: la base (jsonb) no conserva el orden en que se guardaron. */
const canonical = (v: unknown): string => JSON.stringify(v, (_k, val: unknown) => (val && typeof val === 'object' && !Array.isArray(val) ? Object.fromEntries(Object.entries(val).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) : val));

type Excluded = Record<ExclusionReason, number>;
type Rows = Prisma.BroadcastRecipientCreateManyInput[];

export type LaunchResult =
  | { state: 'started'; recipients: number; excluded: Excluded }
  /** Ya no estaba `SCHEDULED` (la cancelaron o ya arrancó): no se tocó nada. */
  | { state: 'lost' }
  /** Quien la creó ya no es miembro activo o perdió el permiso: no se tocó nada; el reloj decide (T11). */
  | { state: 'no_permission' }
  /** Al llegar la hora no queda a quién enviar: no se tocó nada; el reloj decide (T11). */
  | { state: 'empty'; excluded: Excluded }
  /** Lo que la difusión usa ya no sirve (plantilla retirada, canal desconectado, archivo o carga borrados): no se tocó nada; el reloj decide. */
  | { state: 'not_ready'; cause: 'TEMPLATE' | 'CHANNEL' | 'OTHER'; missing: Missing[] };

/**
 * Crear (enviar ahora o programar, sin borradores: R37), vista previa y cancelar. No envía ningún mensaje: deja la
 * difusión en `SENDING` con sus filas `PENDING` (o en `SCHEDULED`); quien las procesa es el motor. Toda transición es una
 * actualización condicionada al estado esperado, así dos acciones a la vez nunca se pisan.
 */
@Injectable()
export class BroadcastLifecycleService {
  private readonly logger = new Logger(BroadcastLifecycleService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly broadcasts: BroadcastsService,
    private readonly definitions: BroadcastDefinitionService,
    private readonly audience: AudienceService,
    private readonly variables: VariablesService,
    private readonly audit: AuditService,
    private readonly engine: BroadcastEngineService,
    private readonly users: UsersService,
    private readonly limits: MessagingLimitService,
    @Optional() @Inject(BROADCAST_NOTICE) private readonly notice?: BroadcastNotice,
  ) {}

  /** Qué falta y cuántos reciben o quedan fuera. No escribe nada. */
  preview(def: Definition) {
    return this.definitions.preview(def);
  }

  async create(input: CreateInput) {
    const scope = TenantContext.current();
    this.requireConsent(input.consent);
    const { consent: _consent, requestKey, at: atText, ...def } = input;

    const at = atText ? new Date(atText) : null;
    // R40: la misma llave en la misma cuenta es la misma difusión, si la petición dice lo mismo; si dice otra cosa, es un error.
    const replay = await this.byKey(scope, requestKey, { def, at });
    if (replay) return replay;

    if (at && at.getTime() <= Date.now()) throw new UnprocessableEntityException({ message: 'La hora elegida ya pasó', code: 'SCHEDULE_IN_PAST' });
    if (at && at.getTime() > maxScheduleDate().getTime()) throw new UnprocessableEntityException({ message: 'La hora elegida está a más de un año', code: 'SCHEDULE_TOO_FAR' });

    const { missing } = await this.definitions.inspect(scope, def);
    if (missing.length) throw new UnprocessableEntityException({ message: 'A la difusión le falta algo para poder enviarse', code: 'NOT_READY', missing });
    // R39: la audiencia siempre con el alcance de quien crea.
    const { sendable, excluded } = await this.audience.classify(audienceSpecOf(def.audience), scope);
    if (!sendable.length) throw new UnprocessableEntityException({ message: 'La audiencia no tiene a nadie a quien enviar', code: 'AUDIENCE_EMPTY', excluded });
    // R45: tope de destinatarios por difusión (el límite de mensajes de Meta del negocio, máximo 10 000; sin dato, 5 000).
    const cap = await this.limits.recipientCap(scope.accountId, def.channelId);
    if (sendable.length > cap) {
      throw new UnprocessableEntityException({ message: `La audiencia tiene ${sendable.length} personas y el máximo para una difusión es ${cap}. Reduce la audiencia en ${sendable.length - cap} o divídela en dos difusiones.`, code: 'AUDIENCE_TOO_LARGE', cap, recipients: sendable.length, over: sendable.length - cap });
    }

    const now = new Date();
    const base = {
      accountId: scope.accountId,
      createdById: scope.userId,
      requestKey,
      name: def.name,
      channelId: def.channelId,
      templateName: def.template.name,
      templateLanguage: def.template.language,
      variables: def.variables as Prisma.InputJsonValue,
      // R34: del archivo solo se guarda su id de la biblioteca; el de Meta se obtiene al empezar el envío.
      media: def.mediaFileId ? { fileId: def.mediaFileId } : Prisma.JsonNull,
      audience: def.audience as Prisma.InputJsonValue,
      excluded: excluded as Prisma.InputJsonValue,
      consentById: scope.userId,
      consentAt: now,
    };

    let created: Broadcast;
    try {
      if (at) {
        created = await this.prisma.broadcast.create({ data: { ...base, status: 'SCHEDULED', scheduledAt: at } });
      } else {
        // Los valores de cada hueco se resuelven fuera de la transacción: dentro solo van escrituras.
        const rows = await this.buildRows(scope.accountId, def.variables, def.audience.importId, sendable);
        // R11, R37: la difusión y todas sus filas en una sola transacción; si algo falla no queda ni la difusión.
        created = await this.prisma.$transaction(async (tx) => {
          const row = await tx.broadcast.create({ data: { ...base, status: 'SENDING', startedAt: now, recipientsCount: sendable.length, pendingCount: sendable.length } });
          await this.insertRows(tx, row.id, scope.accountId, rows);
          return row;
        }, TX_OPTIONS);
      }
    } catch (e) {
      // Dos llamadas a la vez con la misma llave: la base deja pasar a una sola; la otra devuelve a la ganadora.
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        const winner = await this.byKey(scope, requestKey, { def, at });
        if (winner) return winner;
      }
      throw e;
    }

    tell(this.notice, scope.accountId, created.id); // aviso en vivo: quien tiene la lista abierta la ve aparecer
    // Encolar va ANTES de auditar: la difusión ya está confirmada y lo que la pone a salir no depende del registro.
    if (!at) await this.enqueue(created.id, scope.accountId);
    try {
      // R6: solo identificadores y cantidades.
      await this.audit.log('broadcast.created', 'Broadcast', created.id, {
        status: created.status,
        recipients: sendable.length,
        excluded,
        channelId: def.channelId,
        templateName: def.template.name,
        templateLanguage: def.template.language,
        ...(at ? { scheduledAt: at.toISOString() } : {}),
      });
    } catch (e) {
      this.logger.error(`No se pudo auditar la creación de la difusión ${created.id}: ${(e as Error).name}`);
    }
    return this.broadcasts.view(created);
  }

  /**
   * Arranca una programada (la usará el reloj, T11): crea sus filas y la pasa a `SENDING` de forma atómica y
   * condicionada a que siga `SCHEDULED`. La audiencia se resuelve con el alcance de quien la creó (R39), no con el de
   * quien llama. No audita ni decide qué hacer si no puede arrancar: devuelve el motivo.
   */
  async launchScheduled(id: string, accountId: string): Promise<LaunchResult> {
    const row = await this.prisma.broadcast.findFirst({ where: { id, accountId } });
    if (!row || row.status !== 'SCHEDULED') return { state: 'lost' };

    const member = await this.users.memberOf(accountId, row.createdById);
    if (!member || !memberCanSend(member)) return { state: 'no_permission' };
    // R39: el alcance se rehace con el cargo ACTUAL de quien la creó (`member.role`). Si la persona responsable decide otra
    // regla (p. ej. conservar el cargo con el que se programó), es esta línea y la anterior.
    const scope: TenantScope = { accountId, userId: row.createdById, role: member.role, isPlatformAdmin: false };

    // Al llegar la hora, la plantilla, el canal, el archivo y la carga pueden haber cambiado desde que se programó.
    const stored = row.media as { fileId?: string } | null;
    const ready = await this.definitions.revalidate(scope, {
      name: row.name,
      channelId: row.channelId,
      template: { name: row.templateName, language: row.templateLanguage },
      variables: row.variables as Variables,
      audience: row.audience as Definition['audience'],
      ...(stored?.fileId ? { mediaFileId: stored.fileId } : {}),
    });
    if (!ready.ok) return { state: 'not_ready', cause: ready.cause, missing: ready.missing };

    const audience = row.audience as Definition['audience'];
    const { sendable, excluded } = await this.audience.classify(audienceSpecOf(audience), scope);
    if (!sendable.length) return { state: 'empty', excluded };
    // R45: el mismo tope al llegar la hora (el límite de Meta pudo cambiar o la audiencia crecer desde que se programó).
    if (sendable.length > (await this.limits.recipientCap(accountId, row.channelId))) return { state: 'not_ready', cause: 'OTHER', missing: ['AUDIENCE_TOO_LARGE'] };
    const rows = await this.buildRows(accountId, row.variables as Variables, audience.importId, sendable);

    const won = await this.prisma.$transaction(async (tx) => {
      // Primero la transición condicionada: quien pierde la carrera no crea nada.
      const moved = await tx.broadcast.updateMany({
        where: { id, accountId, status: 'SCHEDULED' },
        data: { status: 'SENDING', startedAt: new Date(), recipientsCount: sendable.length, pendingCount: sendable.length, excluded: excluded as Prisma.InputJsonValue },
      });
      if (!moved.count) return false;
      await this.insertRows(tx, id, accountId, rows);
      return true;
    }, TX_OPTIONS);
    if (!won) return { state: 'lost' };
    tell(this.notice, accountId, id);
    await this.enqueue(id, accountId);
    return { state: 'started', recipients: sendable.length, excluded };
  }

  async cancel(id: string) {
    const scope = TenantContext.current();
    let row = await this.broadcasts.findVisible(id, scope);
    // Dos intentos: si el reloj la pasó de `SCHEDULED` a `SENDING` entre la lectura y la escritura, se relee y se reintenta
    // UNA vez con el estado nuevo, para que cancelar no responda 409 mientras la difusión sigue saliendo.
    for (let attempt = 0; attempt < 2; attempt++) {
      if (row.status !== 'SCHEDULED' && row.status !== 'SENDING') throw new ConflictException('La difusión ya terminó o ya estaba cancelada');
      const expected = row.status;
      const canceled = await this.prisma.$transaction(async (tx) => {
        const moved = await tx.broadcast.updateMany({
          where: { id, accountId: scope.accountId, status: expected },
          data: { status: 'CANCELED', cancelReason: 'MANUAL' },
        });
        if (!moved.count) return null;
        // Los enviados no se tocan: solo lo que aún no salió.
        const rows = await tx.broadcastRecipient.updateMany({ where: { broadcastId: id, accountId: scope.accountId, status: 'PENDING' }, data: { status: 'CANCELED' } });
        if (rows.count) await tx.broadcast.updateMany({ where: { id, accountId: scope.accountId }, data: { pendingCount: { decrement: rows.count } } });
        return rows.count;
      }, TX_OPTIONS);
      if (canceled !== null) {
        tell(this.notice, scope.accountId, id);
        await this.audit.log('broadcast.canceled', 'Broadcast', id, { previousStatus: expected, canceledRecipients: canceled });
        return this.broadcasts.view(await this.broadcasts.findVisible(id, scope));
      }
      if (attempt === 1) break;
      row = await this.broadcasts.findVisible(id, scope);
    }
    throw new ConflictException('La difusión cambió de estado mientras la cancelabas');
  }

  /**
   * La difusión ya creada con esa llave. Si la creó otra persona de la cuenta no se entrega: responde conflicto. Si la
   * petición dice otra cosa que lo guardado (definición, canal u hora) tampoco: es una llave reutilizada, no una repetición.
   * Si la repetición es de una que sigue `SENDING`, se vuelve a encolar (el trabajo tiene llave fija: no se duplica), por si
   * la primera llamada confirmó la difusión y se cayó antes de encolarla.
   */
  private async byKey(scope: TenantScope, requestKey: string, request: { def: Definition; at: Date | null }) {
    const found = await this.prisma.broadcast.findFirst({ where: { accountId: scope.accountId, requestKey } });
    if (!found) return null;
    if (found.createdById !== scope.userId) throw new ConflictException({ message: 'Esa llave de envío ya la usó otra persona', code: 'REQUEST_KEY_TAKEN' });
    if (!this.sameRequest(found, request)) throw new ConflictException({ message: 'Esa llave de envío ya se usó con otros datos', code: 'REQUEST_KEY_REUSED' });
    if (found.status === 'SENDING') await this.enqueue(found.id, scope.accountId);
    return this.broadcasts.view(found);
  }

  /** ¿Lo guardado en la difusión coincide con lo que dice la petición? Sin columna extra: se compara con lo que ya se guardó. */
  private sameRequest(found: Broadcast, { def, at }: { def: Definition; at: Date | null }): boolean {
    const media = found.media as { fileId?: string } | null;
    return (
      found.name === def.name &&
      found.channelId === def.channelId &&
      found.templateName === def.template.name &&
      found.templateLanguage === def.template.language &&
      canonical(found.variables) === canonical(def.variables) &&
      canonical(found.audience) === canonical(def.audience) &&
      (media?.fileId ?? null) === (def.mediaFileId ?? null) &&
      (found.scheduledAt?.getTime() ?? null) === (at?.getTime() ?? null)
    );
  }

  private async buildRows(accountId: string, variables: Variables, importId: string | undefined, sendable: string[]): Promise<Rows> {
    const rows: Rows = [];
    for await (const batch of this.variables.resolveAll(accountId, variables, sendable, importId)) {
      for (const [personId, values] of batch) rows.push({ accountId, broadcastId: '', personId, values });
    }
    return rows;
  }

  private async insertRows(tx: Prisma.TransactionClient, broadcastId: string, accountId: string, rows: Rows) {
    const data = rows.map((r) => ({ ...r, accountId, broadcastId }));
    for (let i = 0; i < data.length; i += ROWS_PER_INSERT) await tx.broadcastRecipient.createMany({ data: data.slice(i, i + ROWS_PER_INSERT) });
  }

  /** Si la cola no responde ahora, la difusión no se pierde: sus filas ya están en la base y el reloj la vuelve a poner (R16). */
  private async enqueue(id: string, accountId: string) {
    await this.engine.enqueue(id, accountId).catch((e: Error) => this.logger.error(`No se pudo encolar la difusión ${id}: ${e.name}`));
  }

  private requireConsent(consent: boolean | undefined) {
    if (consent !== true) {
      throw new BadRequestException({ message: 'Marca la casilla de responsabilidad para continuar', code: 'CONSENT_REQUIRED' });
    }
  }
}
