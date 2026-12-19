import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { TenantContext } from '../../common/context/tenant-context.js';
import { PrismaService } from '../../infrastructure/prisma/prisma.service.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { AuditService } from '../audit/audit.service.js';
import { ContactsBulkService } from '../contacts/contacts-bulk.service.js';
import {
  PipelineService,
  type PreviousStage,
} from '../pipeline/pipeline.service.js';
import { RemindersService } from '../reminders/reminders.service.js';
import { TasksService } from '../tasks/tasks.service.js';
import { ROLES_POR_ACCION } from './redzy.schemas.js';

/** Cuánto tiempo después se puede deshacer una acción de Redzy (decisión de la persona responsable, 2026-12-17). */
export const DIAS_PARA_DESHACER = 7;
const DIA_MS = 86_400_000;
/** Más oportunidades que esto no se guardan una por una: la acción queda anotada pero sin «Deshacer». */
export const MAX_PARA_DESHACER = 5000;

/** Lo que hace falta para devolver cada tipo de acción. Se guarda al ejecutar y no se muestra. */
export type DatosParaDeshacer =
  | { type: 'TAG_CONTACTS'; tagId: string; personIds: string[]; since: string }
  | {
      type: 'MOVE_STAGE';
      fromStageId: string;
      toStageId: string;
      stamp: string;
      previous: PreviousStage[];
    }
  | { type: 'CREATE_FOLLOWUP'; taskId: string }
  | {
      type: 'SCHEDULE_MESSAGE';
      conversationId: string;
      reminderId: string;
      replacedId?: string;
      nextActionId?: string;
    };

export interface AnotarInput {
  type: DatosParaDeshacer['type'];
  /** Lo que se hizo, en pasado y en palabras de la persona. */
  title: string;
  affected: number;
  undo?: DatosParaDeshacer;
}

export interface AccionDeRedzy {
  id: string;
  type: string;
  title: string;
  affected: number;
  approvedById: string;
  approvedByName: string;
  createdAt: Date;
  status: 'DONE' | 'UNDONE';
  reversible: boolean;
  undoneAt: Date | null;
  undoneByName: string | null;
  undoneCount: number | null;
  /// Hasta cuándo se puede deshacer
  undoUntil: Date;
  canUndo: boolean;
  /// Por qué no hay botón, en palabras de la persona (nada si sí se puede)
  cannotUndoReason: string | null;
}

const esDueno = (role: string) => role === 'OWNER' || role === 'ADMIN';

/**
 * El registro de lo que hizo Redzy (D2): una fila por acción aprobada, con quién la aprobó, a cuántos afectó y lo necesario para
 * devolverla. Es el único registro de acciones de Redzy: lo leen la lista del panel, la auditoría (G2) y los informes (G1).
 * Deshacer lo pide quien aprobó la acción o el dueño/administrador, dentro de 7 días, y nunca pisa lo que alguien cambió después.
 */
@Injectable()
export class RedzyRegistroService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly bulk: ContactsBulkService,
    private readonly pipeline: PipelineService,
    private readonly reminders: RemindersService,
    private readonly tasks: TasksService,
  ) {}

  /** Anota una acción ya ejecutada. Devuelve su id y hasta cuándo se puede deshacer. */
  async anotar(input: AnotarInput) {
    const scope = TenantContext.current();
    const reversible = !!input.undo;
    const fila = await this.prisma.redzyAction.create({
      data: {
        accountId: scope.accountId,
        type: input.type,
        title: input.title,
        affected: input.affected,
        approvedById: scope.userId,
        reversible,
        undoData: input.undo as unknown as Prisma.InputJsonValue | undefined,
      },
    });
    await this.audit.log('redzy.action.executed', 'Redzy', fila.id, {
      type: input.type,
      changed: input.affected,
      approvedBy: scope.userId,
      title: input.title,
    }, { kind: 'REDZY' });
    return {
      actionId: fila.id,
      reversible,
      undoUntil: this.limite(fila.createdAt),
    };
  }

  /** Lo que hizo Redzy en esta cuenta, lo más reciente primero. Un asesor ve solo lo suyo. */
  async listar(take = 50): Promise<{ items: AccionDeRedzy[] }> {
    const scope = TenantContext.current();
    const filas = await this.prisma.redzyAction.findMany({
      where: {
        accountId: scope.accountId,
        ...(scope.role === 'ADVISOR' ? { approvedById: scope.userId } : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: Math.min(Math.max(take, 1), 100),
    });
    const ids = [
      ...new Set(
        filas
          .flatMap((f) => [f.approvedById, f.undoneById])
          .filter((x): x is string => !!x),
      ),
    ];
    const nombres = new Map(
      (
        await this.prisma.user.findMany({
          where: { id: { in: ids } },
          select: { id: true, name: true },
        })
      ).map((u) => [u.id, u.name]),
    );
    return {
      items: filas.map((f) => {
        const motivo = this.motivoSinDeshacer(f, scope);
        return {
          id: f.id,
          type: f.type,
          title: f.title,
          affected: f.affected,
          approvedById: f.approvedById,
          approvedByName: nombres.get(f.approvedById) ?? 'Alguien del equipo',
          createdAt: f.createdAt,
          status: f.status,
          reversible: f.reversible,
          undoneAt: f.undoneAt,
          undoneByName: f.undoneById
            ? (nombres.get(f.undoneById) ?? 'Alguien del equipo')
            : null,
          undoneCount: f.undoneCount,
          undoUntil: this.limite(f.createdAt),
          canUndo: motivo === null,
          cannotUndoReason: f.status === 'DONE' ? motivo : null,
        };
      }),
    };
  }

  /** Deshace una acción: la devuelve a como estaba, solo en lo que nadie cambió después. */
  async deshacer(
    id: string,
  ): Promise<{ ok: true; undone: number; message: string }> {
    const scope = TenantContext.current();
    // Un asesor solo conoce lo suyo: lo de otras personas le sale como «no encontrada», igual que en la lista.
    const fila = await this.prisma.redzyAction.findFirst({
      where: {
        id,
        accountId: scope.accountId,
        ...(scope.role === 'ADVISOR' ? { approvedById: scope.userId } : {}),
      },
    });
    if (!fila) throw new NotFoundException('No encontré esa acción de Redzy');
    if (fila.status === 'UNDONE')
      throw new ConflictException('Esa acción ya se deshizo');
    const motivo = this.motivoSinDeshacer(fila, scope);
    if (motivo !== null) {
      if (
        !(ROLES_POR_ACCION[fila.type] ?? []).includes(scope.role) ||
        (fila.approvedById !== scope.userId && !esDueno(scope.role))
      )
        throw new ForbiddenException(motivo);
      throw new ConflictException(motivo);
    }
    // Se toma antes de devolver nada: con dos toques a la vez solo uno la deshace.
    const tomada = await this.prisma.redzyAction.updateMany({
      where: { id, accountId: scope.accountId, status: 'DONE' },
      data: {
        status: 'UNDONE',
        undoneById: scope.userId,
        undoneAt: new Date(),
      },
    });
    if (!tomada.count) throw new ConflictException('Esa acción ya se deshizo');
    let resultado: { undone: number; blocked?: string; note?: string };
    try {
      resultado = await this.devolver(
        fila.undoData as unknown as DatosParaDeshacer | null,
        fila.approvedById,
      );
    } catch (err) {
      await this.soltar(id);
      throw err;
    }
    if (resultado.undone === 0) {
      await this.soltar(id);
      throw new ConflictException(
        resultado.blocked ??
          'Ya no se puede deshacer: lo que hizo Redzy cambió después.',
      );
    }
    await this.prisma.redzyAction.update({
      where: { id },
      data: { undoneCount: resultado.undone },
    });
    await this.audit.log('redzy.action.undone', 'Redzy', id, {
      type: fila.type,
      undone: resultado.undone,
      of: fila.affected,
      undoneBy: scope.userId,
    });
    const parcial = resultado.undone < fila.affected;
    return {
      ok: true,
      undone: resultado.undone,
      message:
        (parcial
          ? `Listo: deshice ${resultado.undone} de ${fila.affected}. Los demás ya no estaban como Redzy los dejó, o no alcancé a devolverlos, y quedan como están.`
          : 'Listo: lo deshice.') +
        (resultado.note ? ` ${resultado.note}` : ''),
    };
  }

  private soltar(id: string) {
    return this.prisma.redzyAction.update({
      where: { id },
      data: { status: 'DONE', undoneById: null, undoneAt: null },
    });
  }

  private limite(createdAt: Date) {
    return new Date(createdAt.getTime() + DIAS_PARA_DESHACER * DIA_MS);
  }

  /** `null` si esta persona puede deshacerla ahora; si no, por qué no. */
  private motivoSinDeshacer(
    f: {
      type: string;
      status: string;
      reversible: boolean;
      approvedById: string;
      createdAt: Date;
    },
    scope: { role: string; userId: string },
  ): string | null {
    if (f.status !== 'DONE') return 'Esa acción ya se deshizo';
    if (!f.reversible) return 'Esta acción no se puede deshacer';
    if (!(ROLES_POR_ACCION[f.type] ?? []).includes(scope.role as never))
      return 'Tu cargo no puede deshacer esto';
    if (f.approvedById !== scope.userId && !esDueno(scope.role))
      return 'Solo quien la aprobó, el dueño o el administrador pueden deshacerla';
    if (Date.now() > this.limite(f.createdAt).getTime())
      return `Ya pasaron ${DIAS_PARA_DESHACER} días: pasado ese plazo no se puede deshacer`;
    return null;
  }

  private async devolver(
    u: DatosParaDeshacer | null,
    aprobo: string,
  ): Promise<{ undone: number; blocked?: string; note?: string }> {
    if (!u)
      return {
        undone: 0,
        blocked: 'Esta acción no guardó lo necesario para deshacerla.',
      };
    switch (u.type) {
      case 'TAG_CONTACTS':
        return {
          undone: await this.bulk.removeAddedTag({
            tagId: u.tagId,
            personIds: u.personIds,
            addedById: aprobo,
            since: new Date(new Date(u.since).getTime() - 60_000),
          }),
        };
      case 'MOVE_STAGE': {
        const r = await this.pipeline.restoreMoved({
          fromStageId: u.fromStageId,
          toStageId: u.toStageId,
          stamp: u.stamp,
          previous: u.previous,
        });
        return { undone: r.restored, blocked: r.blocked };
      }
      case 'CREATE_FOLLOWUP':
        return (await this.tasks.undoCreated(u.taskId))
          ? { undone: 1 }
          : {
              undone: 0,
              blocked:
                'Ese seguimiento ya no estaba pendiente: alguien lo hizo o lo cambió.',
            };
      case 'SCHEDULE_MESSAGE':
        return this.reminders.undoScheduledText({
          conversationId: u.conversationId,
          reminderId: u.reminderId,
          replacedId: u.replacedId,
          nextActionId: u.nextActionId,
        });
    }
  }
}
