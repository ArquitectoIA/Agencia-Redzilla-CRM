import { Global, Injectable, Module } from '@nestjs/common';
import { PrismaService } from '../../infrastructure/prisma/prisma.service.js';
import { TenantContext } from '../../common/context/tenant-context.js';
import type { Prisma } from '../../generated/prisma/client.js';

/** Registro de quién cambió qué y cuándo. */
@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  async log(action: string, entity: string, entityId?: string, diff?: Record<string, unknown>) {
    const scope = TenantContext.maybe();
    await this.prisma.auditLog.create({
      data: {
        accountId: scope?.accountId,
        actorId: scope?.userId,
        action,
        entity,
        entityId,
        diff: diff as Prisma.InputJsonValue | undefined,
      },
    });
  }

  /**
   * Lo que se cambió en la ficha de una persona, lo más reciente primero: lo que se anotó sobre ella y los movimientos de sus
   * oportunidades en el embudo (se piden por sus ids). Solo de esa cuenta; usa el índice por entidad.
   */
  listForPerson(accountId: string, personId: string, opportunityIds: string[] = [], take = 100) {
    return this.prisma.auditLog.findMany({
      where: { accountId, OR: [{ entity: 'Person', entityId: personId }, ...(opportunityIds.length ? [{ entity: 'Opportunity', entityId: { in: opportunityIds } }] : [])] },
      orderBy: { createdAt: 'desc' },
      take,
    });
  }

  /** Acción del equipo de la plataforma: no hay cuenta activa, solo quién la hizo (y la cuenta afectada, si la hay). */
  async logPlatform(actorId: string, action: string, entity: string, entityId: string, accountId?: string, diff?: Record<string, unknown>) {
    await this.prisma.auditLog.create({ data: { accountId: accountId ?? null, actorId, action, entity, entityId, diff: diff as Prisma.InputJsonValue | undefined } });
  }

  /** Para quien actúa sin sesión (el reloj, las colas): la cuenta y, si la hay, la persona a nombre de quien se hace. */
  async logFor(accountId: string, actorId: string | null, action: string, entity: string, entityId: string, diff?: Record<string, unknown>) {
    await this.prisma.auditLog.create({ data: { accountId, actorId, action, entity, entityId, diff: diff as Prisma.InputJsonValue | undefined } });
  }
}

@Global()
@Module({ providers: [AuditService], exports: [AuditService] })
export class AuditModule {}
