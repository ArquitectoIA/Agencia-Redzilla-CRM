import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../../infrastructure/prisma/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';
import { PRECIO_BASICO_POR_DEFECTO, TOPES_POR_DEFECTO } from './plan-limits.constants.js';
import type { GuardarPlanInput } from './plan-catalog.schemas.js';

export interface PlanDelCatalogo extends GuardarPlanInput {
  plan: string;
}

/** Los planes que siempre se pueden editar, aunque todavía no tengan fila. */
const PLANES_DE_PAGO = ['Básico', 'Profesional'];
const limpio = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

/**
 * A6 · Catálogo de planes: topes de A5 y precio mensual de cada plan, en la tabla `PlanLimit`. Lo editan los operadores desde
 * «Empresas»; Cobro lee el precio de aquí para que lo que se muestra sea lo que se cobra. El tope diario de IA sigue en `PlanAiCap`.
 */
@Injectable()
export class PlanCatalogService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /** Precio mensual con el que se cobra a una cuenta de este plan. La Demo paga el del Básico (al pagar pasa a Básico). Null = por definir. */
  async precioMensual(plan: string): Promise<number | null> {
    const nombre = limpio(plan) === 'demo' ? 'Básico' : plan;
    const fila = await this.prisma.planLimit.findUnique({ where: { plan: nombre } });
    if (fila?.monthlyPriceCop != null) return fila.monthlyPriceCop;
    return limpio(nombre).includes('basic') ? PRECIO_BASICO_POR_DEFECTO : null;
  }

  private aPlan(plan: string, fila?: { maxChannels: number; maxUsers: number; maxActiveContacts: number; monthlyPriceCop: number | null } | null): PlanDelCatalogo {
    return {
      plan,
      maxChannels: fila?.maxChannels ?? TOPES_POR_DEFECTO.maxChannels,
      maxUsers: fila?.maxUsers ?? TOPES_POR_DEFECTO.maxUsers,
      maxActiveContacts: fila?.maxActiveContacts ?? TOPES_POR_DEFECTO.maxActiveContacts,
      monthlyPriceCop: fila?.monthlyPriceCop ?? (limpio(plan).includes('basic') ? PRECIO_BASICO_POR_DEFECTO : null),
    };
  }

  /** Básico y Profesional siempre, y cualquier otro plan que ya tenga fila. */
  async planes(): Promise<PlanDelCatalogo[]> {
    const filas = await this.prisma.planLimit.findMany({ orderBy: { plan: 'asc' } });
    const nombres = [...PLANES_DE_PAGO, ...filas.map((f) => f.plan).filter((p) => !PLANES_DE_PAGO.includes(p))];
    return nombres.map((plan) => this.aPlan(plan, filas.find((f) => f.plan === plan)));
  }

  /** Guarda los topes y el precio de un plan. La Demo no se edita. Queda en la auditoría quién lo hizo y qué había antes. */
  async guardar(plan: string, datos: GuardarPlanInput, actorId: string): Promise<PlanDelCatalogo> {
    if (limpio(plan) === 'demo') throw new BadRequestException('La Demo no se edita: no tiene precio y usa los topes del Básico');
    const antesFila = await this.prisma.planLimit.findUnique({ where: { plan } });
    // Lo que había antes: los topes de partida y el precio vacío si el plan aún no tenía fila.
    const previo = antesFila ?? { ...this.aPlan(plan, null), monthlyPriceCop: null };
    const antesSinNombre = { maxChannels: previo.maxChannels, maxUsers: previo.maxUsers, maxActiveContacts: previo.maxActiveContacts, monthlyPriceCop: previo.monthlyPriceCop };
    const guardada = await this.prisma.planLimit.upsert({ where: { plan }, create: { plan, ...datos }, update: datos });
    await this.audit.logPlatform(actorId, 'plan.updated', 'PlanLimit', plan, undefined, { antes: antesSinNombre, despues: datos });
    return this.aPlan(plan, guardada);
  }
}
