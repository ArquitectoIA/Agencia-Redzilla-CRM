import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../../infrastructure/prisma/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';
import { PRECIO_BASICO_POR_DEFECTO, TOPES_POR_DEFECTO } from './plan-limits.constants.js';
import type { GuardarPlanInput } from './plan-catalog.schemas.js';

export interface PlanDelCatalogo extends GuardarPlanInput {
  plan: string;
}

type Fila = { plan: string; maxChannels: number; maxUsers: number; maxActiveContacts: number; monthlyPriceCop: number | null };

/** Los planes que siempre se pueden editar, aunque todavía no tengan fila. */
const PLANES_DE_PAGO = ['Básico', 'Profesional'];
/** Sin tildes ni mayúsculas ni espacios de los bordes: «Basico» y «BÁSICO» son el Básico. */
const limpio = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const mismoPlan = (a: string, b: string) => limpio(a) === limpio(b);
const esBasico = (plan: string) => limpio(plan) === 'basico';

/**
 * A6 · Catálogo de planes: topes de A5 y precio mensual de cada plan, en la tabla `PlanLimit`. Lo editan los operadores desde
 * «Empresas»; Cobro lee el precio de aquí para que lo que se muestra sea lo que se cobra. El tope diario de IA sigue en `PlanAiCap`.
 * Un plan con fila y precio vacío está «por definir» y no se cobra; solo el Básico SIN fila cobra el precio de arranque.
 */
@Injectable()
export class PlanCatalogService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /** La fila de un plan, buscándolo sin importar tildes ni mayúsculas (la tabla es chica). */
  private async buscar(plan: string): Promise<Fila | null> {
    const filas = await this.prisma.planLimit.findMany();
    return filas.find((f) => mismoPlan(f.plan, plan)) ?? null;
  }

  /** Precio mensual con el que se cobra a una cuenta de este plan. La Demo paga el del Básico (al pagar pasa a Básico). Null = por definir. */
  async precioMensual(plan: string): Promise<number | null> {
    const nombre = limpio(plan) === 'demo' ? 'Básico' : plan;
    const fila = await this.buscar(nombre);
    if (fila) return fila.monthlyPriceCop;
    return esBasico(nombre) ? PRECIO_BASICO_POR_DEFECTO : null;
  }

  private aPlan(plan: string, fila: Fila | null): PlanDelCatalogo {
    return {
      plan,
      maxChannels: fila?.maxChannels ?? TOPES_POR_DEFECTO.maxChannels,
      maxUsers: fila?.maxUsers ?? TOPES_POR_DEFECTO.maxUsers,
      maxActiveContacts: fila?.maxActiveContacts ?? TOPES_POR_DEFECTO.maxActiveContacts,
      monthlyPriceCop: fila ? fila.monthlyPriceCop : esBasico(plan) ? PRECIO_BASICO_POR_DEFECTO : null,
    };
  }

  /** Básico y Profesional siempre, y cualquier otro plan que ya tenga fila. */
  async planes(): Promise<PlanDelCatalogo[]> {
    const filas = await this.prisma.planLimit.findMany({ orderBy: { plan: 'asc' } });
    const extras = filas.map((f) => f.plan).filter((p) => !PLANES_DE_PAGO.some((x) => mismoPlan(x, p)));
    return [...PLANES_DE_PAGO, ...extras].map((plan) => this.aPlan(plan, filas.find((f) => mismoPlan(f.plan, plan)) ?? null));
  }

  /**
   * Guarda los topes y el precio de un plan. La Demo no se edita y no se crean planes nuevos con cualquier nombre: solo Básico,
   * Profesional o uno que ya tenga fila. Queda en la auditoría quién lo hizo y qué había antes (con lo que de verdad se cobraba).
   */
  async guardar(plan: string, datos: GuardarPlanInput, actorId: string): Promise<PlanDelCatalogo> {
    if (limpio(plan) === 'demo') throw new BadRequestException('La Demo no se edita: no tiene precio y usa los topes del Básico');
    const fila = await this.buscar(plan);
    const nombre = fila?.plan ?? PLANES_DE_PAGO.find((p) => mismoPlan(p, plan));
    if (!nombre) throw new BadRequestException('Solo se editan los planes Básico y Profesional, o uno que ya exista');
    const previo = this.aPlan(nombre, fila);
    const antes = { maxChannels: previo.maxChannels, maxUsers: previo.maxUsers, maxActiveContacts: previo.maxActiveContacts, monthlyPriceCop: previo.monthlyPriceCop };
    const guardada = await this.prisma.planLimit.upsert({ where: { plan: nombre }, create: { plan: nombre, ...datos }, update: datos });
    await this.audit.logPlatform(actorId, 'plan.updated', 'PlanLimit', nombre, undefined, { antes, despues: datos });
    return this.aPlan(nombre, guardada);
  }
}
