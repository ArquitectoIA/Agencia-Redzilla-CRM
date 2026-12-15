import { ConflictException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { PrismaService } from '../../infrastructure/prisma/prisma.service.js';
import { TenantContext } from '../../common/context/tenant-context.js';
import { AuditService } from '../audit/audit.service.js';
import { IdentityService } from '../identity/identity.service.js';
import { TagsService } from '../tags/tags.service.js';
import { ChannelsService } from '../channels/channels.service.js';
import type { SequenceEnrollSource } from '../../generated/prisma/client.js';
import type { SequenceInput, SequencePatch } from './sequences.schema.js';

const DAY_MS = 86_400_000;

export interface EnrollResult {
  enrolled: number;
  /** Quién quedó fuera y por qué. */
  skipped: { notFound: number; optedOut: number; blocked: number; alreadyIn: number };
}

/** Crear, editar y encender secuencias, e inscribir contactos. El envío lo hace `SequencesRunner`. */
@Injectable()
export class SequencesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly identity: IdentityService,
    private readonly tags: TagsService,
    private readonly channels: ChannelsService,
  ) {}

  async list() {
    const { accountId } = TenantContext.current();
    const rows = await this.prisma.sequence.findMany({ where: { accountId }, orderBy: { createdAt: 'desc' }, include: { _count: { select: { steps: true } } } });
    const active = await this.prisma.sequenceEnrollment.groupBy({ by: ['sequenceId'], where: { accountId, status: 'ACTIVE' }, _count: true });
    const byId = new Map(active.map((a) => [a.sequenceId, a._count]));
    return rows.map(({ _count, ...s }) => ({ ...s, stepCount: _count.steps, activeCount: byId.get(s.id) ?? 0 }));
  }

  async get(id: string) {
    const { accountId } = TenantContext.current();
    const s = await this.prisma.sequence.findFirst({ where: { id, accountId }, include: { steps: { orderBy: { position: 'asc' } } } });
    if (!s) throw new NotFoundException('Secuencia no encontrada');
    return s;
  }

  async create(input: SequenceInput) {
    const { accountId } = TenantContext.current();
    await this.checkRefs(accountId, input);
    const s = await this.prisma.sequence.create({
      data: {
        accountId,
        name: input.name,
        tagId: input.tagId ?? null,
        channelId: input.channelId ?? null,
        steps: { create: input.steps.map((st, position) => ({ accountId, position, ...st })) },
      },
    });
    await this.audit.log('sequence.create', 'Sequence', s.id);
    return this.get(s.id);
  }

  async update(id: string, patch: SequencePatch) {
    const { accountId } = TenantContext.current();
    const current = await this.get(id);
    await this.checkRefs(accountId, patch);
    const turningOn = patch.isActive === true && !current.isActive;
    const steps = patch.steps ?? current.steps;
    if (patch.isActive && !steps.length) throw new UnprocessableEntityException('Agrega al menos un paso antes de encenderla');
    await this.prisma.$transaction(async (tx) => {
      if (patch.steps) {
        // Se reescriben los pasos; las inscripciones siguen por posición, así que editar no reinicia a nadie.
        await tx.sequenceStep.deleteMany({ where: { sequenceId: id, accountId } });
        await tx.sequenceStep.createMany({ data: patch.steps.map((st, position) => ({ accountId, sequenceId: id, position, ...st })) });
      }
      await tx.sequence.update({
        where: { id },
        data: {
          ...(patch.name !== undefined ? { name: patch.name } : {}),
          ...(patch.tagId !== undefined ? { tagId: patch.tagId } : {}),
          ...(patch.channelId !== undefined ? { channelId: patch.channelId } : {}),
          ...(patch.isActive !== undefined ? { isActive: patch.isActive } : {}),
          // Al encender, por etiqueta solo entran quienes la reciban desde este momento (no se escribe a toda la lista vieja).
          ...(turningOn ? { activatedAt: new Date(), tagScanAt: null } : {}),
        },
      });
    });
    await this.audit.log('sequence.update', 'Sequence', id, { isActive: patch.isActive });
    return this.get(id);
  }

  async remove(id: string) {
    await this.get(id);
    await this.prisma.sequence.delete({ where: { id } });
    await this.audit.log('sequence.delete', 'Sequence', id);
  }

  async enrollments(id: string) {
    const { accountId } = TenantContext.current();
    await this.get(id);
    const rows = await this.prisma.sequenceEnrollment.findMany({ where: { sequenceId: id, accountId }, orderBy: { startedAt: 'desc' }, take: 200 });
    const names = new Map((await this.identity.fieldsFor(accountId, [...new Set(rows.map((r) => r.personId))])).map((f) => [f.personId, f.name ?? f.firstName]));
    return rows.map((r) => ({ ...r, personName: names.get(r.personId) ?? null }));
  }

  async stop(id: string, enrollmentId: string) {
    const { accountId } = TenantContext.current();
    await this.get(id);
    const { count } = await this.prisma.sequenceEnrollment.updateMany({
      where: { id: enrollmentId, sequenceId: id, accountId, status: 'ACTIVE' },
      data: { status: 'STOPPED', stopReason: 'MANUAL', finishedAt: new Date() },
    });
    if (!count) throw new NotFoundException('Inscripción no encontrada o ya terminada');
  }

  /** Inscribe a mano (o por etiqueta o flujo). Se salta a quien pidió no recibir más, a los bloqueados y a quien ya está dentro. */
  async enroll(accountId: string, sequenceId: string, personIds: string[], source: SequenceEnrollSource): Promise<EnrollResult> {
    const sequence = await this.prisma.sequence.findFirst({ where: { id: sequenceId, accountId }, include: { steps: { orderBy: { position: 'asc' }, take: 1 } } });
    if (!sequence) throw new NotFoundException('Secuencia no encontrada');
    if (!sequence.isActive) throw new ConflictException('La secuencia está apagada: enciéndela para inscribir contactos');
    const first = sequence.steps[0];
    if (!first) throw new ConflictException('La secuencia no tiene pasos');
    const unique = [...new Set(personIds)];
    const result: EnrollResult = { enrolled: 0, skipped: { notFound: 0, optedOut: 0, blocked: 0, alreadyIn: 0 } };
    const known = await this.identity.sendability(accountId, unique);
    result.skipped.notFound = unique.length - known.length;
    for (const p of known) {
      if (p.optedOut) { result.skipped.optedOut++; continue; }
      if (p.blocked) { result.skipped.blocked++; continue; }
      try {
        await this.prisma.sequenceEnrollment.create({
          data: { accountId, sequenceId, personId: p.personId, source, nextRunAt: new Date(Date.now() + first.waitDays * DAY_MS) },
        });
        result.enrolled++;
      } catch (err) {
        // El índice único parcial impide dos inscripciones activas de la misma persona, aunque lleguen a la vez.
        if ((err as { code?: string }).code === 'P2002') result.skipped.alreadyIn++;
        else throw err;
      }
    }
    return result;
  }

  private async checkRefs(accountId: string, input: { tagId?: string | null; channelId?: string | null }) {
    if (input.tagId && !(await this.tags.idsInAccount(accountId, [input.tagId])).length) throw new UnprocessableEntityException('Esa etiqueta no existe');
    if (input.channelId && !(await this.channels.findById(accountId, input.channelId))) {
      throw new UnprocessableEntityException('Ese canal no existe');
    }
  }
}
