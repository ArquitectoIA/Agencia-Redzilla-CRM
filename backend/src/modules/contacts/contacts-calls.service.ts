import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { z } from 'zod';
import { TenantContext } from '../../common/context/tenant-context.js';
import { PrismaService } from '../../infrastructure/prisma/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';

export const createCallSchema = z.object({
  direction: z.enum(['OUTBOUND', 'INBOUND']).default('OUTBOUND'),
  outcome: z.enum(['STARTED', 'ANSWERED', 'NO_ANSWER', 'BUSY', 'VOICEMAIL', 'WRONG_NUMBER']),
  /** Duración en segundos; solo tiene sentido si contestaron. */
  durationSec: z.number().int().min(0).max(24 * 3600).optional(),
  notes: z.string().trim().max(2000).optional(),
  /** Cuándo fue (por defecto, ahora). No puede ser futura. */
  calledAt: z.iso.datetime({ offset: true }).optional(),
});
export type CreateCallInput = z.infer<typeof createCallSchema>;

/** Completar una llamada que se registró al marcar: cómo le fue, cuánto duró y qué se habló. */
export const updateCallSchema = z.object({
  outcome: z.enum(['ANSWERED', 'NO_ANSWER', 'BUSY', 'VOICEMAIL', 'WRONG_NUMBER']),
  durationSec: z.number().int().min(0).max(24 * 3600).optional(),
  notes: z.string().trim().max(2000).optional(),
});
export type UpdateCallInput = z.infer<typeof updateCallSchema>;

/** Dos toques seguidos en «Llamar» cuentan como una sola llamada. */
const DEDUPE_MS = 2 * 60_000;

/** Más de lo que cabe en pantalla no se trae: las llamadas más recientes. */
const MAX_CALLS = 100;

/**
 * Registro interno de llamadas de la hoja de vida. La plataforma no hace la llamada: la persona llama desde su teléfono y aquí
 * queda anotado cómo le fue, para que todo el equipo sepa qué pasó. Cada persona solo ve las de los contactos que puede ver
 * (el controlador revisa ese permiso antes).
 */
@Injectable()
export class ContactsCallsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  list(accountId: string, personId: string) {
    return this.prisma.personCall.findMany({ where: { accountId, personId }, orderBy: { calledAt: 'desc' }, take: MAX_CALLS });
  }

  async create(personId: string, input: CreateCallInput) {
    const { accountId, userId } = TenantContext.current();
    const calledAt = input.calledAt ? new Date(input.calledAt) : new Date();
    // Una pequeña tolerancia por si el reloj del equipo va adelantado unos minutos.
    if (calledAt.getTime() > Date.now() + 5 * 60_000) throw new ForbiddenException('La llamada no puede ser en el futuro');
    if (input.outcome === 'STARTED') {
      const reciente = await this.prisma.personCall.findFirst({ where: { accountId, personId, userId, outcome: 'STARTED', calledAt: { gte: new Date(Date.now() - DEDUPE_MS) } }, orderBy: { calledAt: 'desc' } });
      if (reciente) return reciente;
    }
    const call = await this.prisma.personCall.create({
      data: {
        accountId,
        personId,
        userId,
        direction: input.direction,
        outcome: input.outcome,
        // Una llamada que no se contestó no tiene duración.
        durationSec: input.outcome === 'ANSWERED' ? input.durationSec : undefined,
        notes: input.notes || undefined,
        calledAt,
      },
    });
    await this.audit.log('person.call.logged', 'Person', personId, { outcome: input.outcome, direction: input.direction });
    return call;
  }

  /** Completa o corrige una llamada: la puede editar quien la registró o quien gestiona el equipo. */
  async update(personId: string, callId: string, input: UpdateCallInput) {
    const { accountId, userId, role } = TenantContext.current();
    const call = await this.prisma.personCall.findFirst({ where: { id: callId, personId, accountId } });
    if (!call) throw new NotFoundException('La llamada no existe');
    if (call.userId !== userId && !['OWNER', 'ADMIN', 'MANAGER'].includes(role)) throw new ForbiddenException('Solo quien la registró o quien gestiona el equipo puede cambiarla');
    const updated = await this.prisma.personCall.update({
      where: { id: callId },
      data: { outcome: input.outcome, durationSec: input.outcome === 'ANSWERED' ? (input.durationSec ?? null) : null, notes: input.notes || null },
    });
    await this.audit.log('person.call.updated', 'Person', personId, { outcome: input.outcome });
    return updated;
  }

  /** La quita quien la registró o quien gestiona el equipo. */
  async remove(personId: string, callId: string) {
    const { accountId, userId, role } = TenantContext.current();
    const call = await this.prisma.personCall.findFirst({ where: { id: callId, personId, accountId } });
    if (!call) throw new NotFoundException('La llamada no existe');
    if (call.userId !== userId && !['OWNER', 'ADMIN', 'MANAGER'].includes(role)) throw new ForbiddenException('Solo quien la registró o quien gestiona el equipo puede quitarla');
    await this.prisma.personCall.delete({ where: { id: callId } });
    await this.audit.log('person.call.removed', 'Person', personId, {});
    return { ok: true };
  }
}
