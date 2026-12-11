import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { z } from 'zod';
import { TenantContext } from '../../common/context/tenant-context.js';
import { PrismaService } from '../../infrastructure/prisma/prisma.service.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { AuditService } from '../audit/audit.service.js';
import { advanceDue, billingStatus, todayBogota } from './billing-math.js';

const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'La fecha debe ser AAAA-MM-DD').refine((v) => !Number.isNaN(Date.parse(`${v}T00:00:00Z`)) && new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v, 'La fecha no existe');
const money = z.number().positive('El valor debe ser mayor a cero').max(9_999_999_999);

export const createPlanSchema = z.object({
  name: z.string().trim().min(1, 'Ponle un nombre al cobro').max(80),
  amount: money,
  currency: z.string().trim().length(3).toUpperCase().default('COP'),
  /** Cada cuántos meses se cobra */
  everyMonths: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(6), z.literal(12)]).default(1),
  /** Próxima fecha de pago; de ahí sale el día de corte de cada mes. */
  nextDue: ymd,
  notes: z.string().trim().max(300).optional(),
});
export type CreatePlanInput = z.infer<typeof createPlanSchema>;

export const updatePlanSchema = createPlanSchema.partial().extend({ active: z.boolean().optional() });
export type UpdatePlanInput = z.infer<typeof updatePlanSchema>;

export const payPlanSchema = z.object({
  /** Cuántos periodos cubre el pago */
  cycles: z.number().int().min(1).max(24).default(1),
  /** Lo recibido; por defecto, el valor del cobro por los periodos */
  amount: money.optional(),
  paidAt: ymd.optional(),
  note: z.string().trim().max(300).optional(),
});
export type PayPlanInput = z.infer<typeof payPlanSchema>;

const day = (d: Date) => d.toISOString().slice(0, 10);
const asDate = (v: string) => new Date(`${v}T00:00:00.000Z`);
/** Los pagos que se traen: los más recientes. */
const MAX_PAYMENTS = 50;

type PlanRow = Prisma.PersonPlanGetPayload<object>;

/**
 * Pagos y cobros de la hoja de vida: cobros recurrentes (suscripciones o mensualidades) con su fecha de corte, lo que se debe hoy
 * y los pagos recibidos. Cada pago cubre uno o más periodos y corre la fecha de corte. El controlador revisa antes que quien
 * pregunta pueda ver a la persona; aquí todo se limita a la cuenta activa.
 */
@Injectable()
export class ContactsBillingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  private present(p: PlanRow, today: string) {
    const nextDue = day(p.nextDueAt);
    const amount = Number(p.amount);
    const status = billingStatus({ amount, everyMonths: p.everyMonths, dueDay: p.dueDay, nextDue, active: p.active }, today);
    return { id: p.id, name: p.name, amount, currency: p.currency, everyMonths: p.everyMonths, dueDay: p.dueDay, nextDue, active: p.active, notes: p.notes, createdAt: p.createdAt, ...status };
  }

  async overview(accountId: string, personId: string) {
    const today = todayBogota();
    const [plans, payments] = await Promise.all([
      this.prisma.personPlan.findMany({ where: { accountId, personId }, orderBy: [{ active: 'desc' }, { nextDueAt: 'asc' }] }),
      this.prisma.personPayment.findMany({ where: { accountId, personId }, orderBy: { paidAt: 'desc' }, take: MAX_PAYMENTS }),
    ]);
    const presented = plans.map((p) => this.present(p, today));
    // El saldo se suma por moneda: no se mezclan pesos con dólares.
    const pending: Record<string, number> = {};
    for (const p of presented) if (p.pending > 0) pending[p.currency] = Math.round(((pending[p.currency] ?? 0) + p.pending) * 100) / 100;
    return {
      today,
      plans: presented,
      pending,
      payments: payments.map((x) => ({ id: x.id, planId: x.planId, amount: Number(x.amount), currency: x.currency, paidAt: x.paidAt, cycles: x.cycles, note: x.note, recordedById: x.recordedById })),
    };
  }

  private async plan(accountId: string, personId: string, planId: string) {
    const plan = await this.prisma.personPlan.findFirst({ where: { id: planId, personId, accountId } });
    if (!plan) throw new NotFoundException('El cobro no existe');
    return plan;
  }

  async createPlan(personId: string, input: CreatePlanInput) {
    const { accountId, userId } = TenantContext.current();
    const dueDay = Number(input.nextDue.slice(8, 10));
    const row = await this.prisma.personPlan.create({
      data: { accountId, personId, name: input.name, amount: input.amount, currency: input.currency, everyMonths: input.everyMonths, dueDay, nextDueAt: asDate(input.nextDue), notes: input.notes || undefined, createdById: userId },
    });
    await this.audit.log('person.plan.created', 'Person', personId, { name: input.name, amount: input.amount, currency: input.currency, everyMonths: input.everyMonths, nextDue: input.nextDue });
    return this.present(row, todayBogota());
  }

  async updatePlan(personId: string, planId: string, input: UpdatePlanInput) {
    const { accountId } = TenantContext.current();
    await this.plan(accountId, personId, planId);
    const data: Prisma.PersonPlanUpdateInput = {};
    if (input.name !== undefined) data.name = input.name;
    if (input.amount !== undefined) data.amount = input.amount;
    if (input.currency !== undefined) data.currency = input.currency;
    if (input.everyMonths !== undefined) data.everyMonths = input.everyMonths;
    if (input.active !== undefined) data.active = input.active;
    if (input.notes !== undefined) data.notes = input.notes || null;
    if (input.nextDue !== undefined) {
      data.nextDueAt = asDate(input.nextDue);
      data.dueDay = Number(input.nextDue.slice(8, 10));
    }
    const row = await this.prisma.personPlan.update({ where: { id: planId }, data });
    await this.audit.log('person.plan.updated', 'Person', personId, { planId, name: row.name, ...input });
    return this.present(row, todayBogota());
  }

  async removePlan(personId: string, planId: string) {
    const { accountId } = TenantContext.current();
    const plan = await this.plan(accountId, personId, planId);
    await this.prisma.personPlan.delete({ where: { id: planId } });
    await this.audit.log('person.plan.removed', 'Person', personId, { name: plan.name });
    return { ok: true };
  }

  /** Anota un pago: cubre uno o más periodos y corre la fecha de corte. */
  async pay(personId: string, planId: string, input: PayPlanInput) {
    const { accountId, userId } = TenantContext.current();
    const plan = await this.plan(accountId, personId, planId);
    const today = todayBogota();
    if (input.paidAt && input.paidAt > today) throw new BadRequestException('El pago no puede tener una fecha futura');
    const amount = input.amount ?? Math.round(Number(plan.amount) * input.cycles * 100) / 100;
    const nextDue = advanceDue(day(plan.nextDueAt), input.cycles, plan.everyMonths, plan.dueDay);
    const [payment, row] = await this.prisma.$transaction([
      this.prisma.personPayment.create({ data: { accountId, personId, planId, amount, currency: plan.currency, paidAt: input.paidAt ? asDate(input.paidAt) : new Date(), cycles: input.cycles, note: input.note || undefined, recordedById: userId } }),
      this.prisma.personPlan.update({ where: { id: planId }, data: { nextDueAt: asDate(nextDue) } }),
    ]);
    await this.audit.log('person.payment.recorded', 'Person', personId, { plan: plan.name, amount, currency: plan.currency, cycles: input.cycles, nextDue });
    return { payment: { id: payment.id, amount, cycles: input.cycles }, plan: this.present(row, today) };
  }

  /** Deshace un pago anotado por error: solo el más reciente de su cobro, para que las fechas de corte sigan coherentes. */
  async undoPayment(personId: string, paymentId: string) {
    const { accountId } = TenantContext.current();
    const payment = await this.prisma.personPayment.findFirst({ where: { id: paymentId, personId, accountId } });
    if (!payment) throw new NotFoundException('El pago no existe');
    if (!payment.planId) throw new BadRequestException('Este pago ya no tiene un cobro al que devolverlo');
    const ultimo = await this.prisma.personPayment.findFirst({ where: { planId: payment.planId, accountId }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }] });
    if (ultimo?.id !== payment.id) throw new BadRequestException('Solo se puede deshacer el último pago de cada cobro');
    const plan = await this.plan(accountId, personId, payment.planId);
    const back = advanceDue(day(plan.nextDueAt), -payment.cycles, plan.everyMonths, plan.dueDay);
    await this.prisma.$transaction([this.prisma.personPayment.delete({ where: { id: paymentId } }), this.prisma.personPlan.update({ where: { id: plan.id }, data: { nextDueAt: asDate(back) } })]);
    await this.audit.log('person.payment.undone', 'Person', personId, { plan: plan.name, amount: Number(payment.amount), currency: payment.currency, nextDue: back });
    return { ok: true };
  }
}
