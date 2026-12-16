import { Injectable, NotFoundException } from '@nestjs/common';
import { Processor, WorkerHost } from '@nestjs/bullmq';
import { DelayedError, type Job } from 'bullmq';
import { PrismaService } from '../../infrastructure/prisma/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';
import { TenantContext } from '../../common/context/tenant-context.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { mismoNombre, nombreLibre } from './nombres.js';
import { AutomationsEngine } from './automations.engine.js';
import { AUTOMATIONS_QUEUE, type AutomationContext, type AutomationGraph, type AutomationTrigger } from './automation.types.js';

@Injectable()
export class AutomationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  list() {
    return this.prisma.automation.findMany({
      where: { accountId: TenantContext.current().accountId },
      orderBy: { createdAt: 'desc' },
    });
  }

  async get(id: string) {
    const a = await this.prisma.automation.findFirst({ where: { id, accountId: TenantContext.current().accountId } });
    if (!a) throw new NotFoundException('Automatización no encontrada');
    const runs = await this.prisma.automationRun.findMany({ where: { automationId: id }, orderBy: { createdAt: 'desc' }, take: 20 });
    return { ...a, runs };
  }

  /** Un nombre libre dentro de la cuenta: si ya existe, le agrega « (2)», « (3)»… (`salvo` deja fuera al propio flujo). */
  private async nombreUnico(accountId: string, nombre: string, salvo?: string) {
    const otros = await this.prisma.automation.findMany({
      where: { accountId, ...(salvo ? { id: { not: salvo } } : {}) },
      select: { name: true },
    });
    return nombreLibre(nombre, otros.map((o) => o.name));
  }

  async create(input: { name: string; trigger: AutomationTrigger; graph: AutomationGraph; isActive?: boolean }) {
    const { accountId } = TenantContext.current();
    const name = await this.nombreUnico(accountId, input.name);
    const a = await this.prisma.automation.create({
      data: {
        accountId,
        name,
        isActive: input.isActive ?? false,
        trigger: input.trigger as Prisma.InputJsonValue,
        graph: input.graph as unknown as Prisma.InputJsonValue,
      },
    });
    await this.audit.log('automation.created', 'Automation', a.id, { name });
    return a;
  }

  async update(id: string, input: Partial<{ name: string; trigger: AutomationTrigger; graph: AutomationGraph; isActive: boolean }>) {
    const actual = await this.get(id);
    // Solo se comprueba si el nombre cambia: así los flujos que ya estaban repetidos se pueden seguir editando.
    const name = input.name !== undefined && !mismoNombre(input.name, actual.name) ? await this.nombreUnico(actual.accountId, input.name, id) : input.name;
    const a = await this.prisma.automation.update({
      where: { id },
      data: {
        name,
        isActive: input.isActive,
        trigger: input.trigger as Prisma.InputJsonValue | undefined,
        graph: input.graph as unknown as Prisma.InputJsonValue | undefined,
      },
    });
    await this.audit.log('automation.updated', 'Automation', id, { isActive: input.isActive });
    return a;
  }

  async remove(id: string) {
    await this.get(id);
    await this.prisma.automation.delete({ where: { id } });
  }
}

/** Cada cuánto se vuelve a mirar un paso detenido porque la cuenta está bloqueada por falta de pago (A4). */
const PAUSA_BLOQUEADA_MS = 3_600_000;

/** Retoma ejecuciones que estaban en una espera. */
@Processor(AUTOMATIONS_QUEUE)
export class AutomationsProcessor extends WorkerHost {
  constructor(private readonly engine: AutomationsEngine) {
    super();
  }

  async process(job: Job<{ runId: string; nodeId: string; ctx?: AutomationContext }>, token?: string) {
    // A4 · Cuenta sin pagar: el paso espera (no se pierde ni se salta) y se mira de nuevo en una hora; al pagar sigue donde iba.
    const run = await this.engine.cuentaDelRun(job.data.runId);
    if (run && (await this.engine.bloqueada(run.accountId))) {
      await job.moveToDelayed(Date.now() + PAUSA_BLOQUEADA_MS, token);
      throw new DelayedError();
    }
    // Vence el tiempo límite de una pregunta con botones (E2).
    if (job.name === 'question-timeout') {
      await this.engine.questionTimeout(undefined, job.data.runId, job.data.nodeId);
      return;
    }
    await this.engine.continueRun(job.data.runId, job.data.nodeId, job.data.ctx as AutomationContext);
  }
}
