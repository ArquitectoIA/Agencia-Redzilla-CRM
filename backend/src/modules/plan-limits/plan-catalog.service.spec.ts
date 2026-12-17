import { BadRequestException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { PlanCatalogService } from './plan-catalog.service.js';
import { guardarPlanSchema } from './plan-catalog.schemas.js';

type Fila = { plan: string; maxChannels: number; maxUsers: number; maxActiveContacts: number; monthlyPriceCop: number | null; updatedAt: Date };
const fila = (o: Partial<Fila> & { plan: string }): Fila => ({ maxChannels: 1, maxUsers: 3, maxActiveContacts: 5000, monthlyPriceCop: null, updatedAt: new Date(), ...o });

function build(filas: Fila[] = []) {
  const upsert = vi.fn(async ({ where, create }: { where: { plan: string }; create: Omit<Fila, 'updatedAt'> }) => ({ ...create, plan: where.plan, updatedAt: new Date() }));
  const prisma = {
    planLimit: {
      findMany: vi.fn(async () => filas),
      findUnique: vi.fn(async ({ where }: { where: { plan: string } }) => filas.find((f) => f.plan === where.plan) ?? null),
      upsert,
    },
  };
  const logPlatform = vi.fn(async () => undefined);
  const service = new PlanCatalogService(prisma as never, { logPlatform } as never);
  return { service, prisma, upsert, logPlatform };
}

describe('precio mensual de un plan (A6)', () => {
  it('sale de la tabla cuando el plan tiene precio', async () => {
    const { service } = build([fila({ plan: 'Profesional', monthlyPriceCop: 150_000 })]);
    expect(await service.precioMensual('Profesional')).toBe(150_000);
  });

  it('el Básico SIN fila cobra 80.000, como antes de que el precio fuera editable', async () => {
    expect(await build().service.precioMensual('Básico')).toBe(80_000);
  });

  it('un plan CON fila y precio vacío está por definir y no se cobra, aunque sea el Básico', async () => {
    expect(await build([fila({ plan: 'Básico', monthlyPriceCop: null })]).service.precioMensual('Básico')).toBeNull();
    expect(await build([fila({ plan: 'Básico', monthlyPriceCop: null })]).service.precioMensual('Demo')).toBeNull();
  });

  it('el nombre del plan se reconoce sin tildes ni mayúsculas, igual que el precio editado', async () => {
    const { service } = build([fila({ plan: 'Básico', monthlyPriceCop: 120_000 }), fila({ plan: 'Profesional', monthlyPriceCop: 150_000 })]);
    expect(await service.precioMensual('Basico')).toBe(120_000);
    expect(await service.precioMensual('BÁSICO')).toBe(120_000);
    expect(await service.precioMensual(' profesional ')).toBe(150_000);
  });

  it('«Básico Plus» no es el Básico: sin fila queda por definir', async () => {
    expect(await build().service.precioMensual('Básico Plus')).toBeNull();
  });

  it('un plan sin precio definido devuelve null: no se cobra un valor inventado', async () => {
    expect(await build([fila({ plan: 'Profesional' })]).service.precioMensual('Profesional')).toBeNull();
    expect(await build().service.precioMensual('Plan raro')).toBeNull();
  });

  it('la Demo paga el precio del Básico, porque al pagar pasa a Básico', async () => {
    const { service } = build([fila({ plan: 'Básico', monthlyPriceCop: 90_000 })]);
    expect(await service.precioMensual(' DEMO ')).toBe(90_000);
  });
});

describe('lista de planes (A6)', () => {
  it('siempre trae Básico y Profesional, con los topes del Básico si no tienen fila, y el precio por definir', async () => {
    const { service } = build();
    expect(await service.planes()).toEqual([
      { plan: 'Básico', maxChannels: 1, maxUsers: 3, maxActiveContacts: 5000, monthlyPriceCop: 80_000 },
      { plan: 'Profesional', maxChannels: 1, maxUsers: 3, maxActiveContacts: 5000, monthlyPriceCop: null },
    ]);
  });

  it('muestra lo guardado y suma un plan extra que ya tenga fila', async () => {
    const { service } = build([fila({ plan: 'Profesional', maxChannels: 5, maxUsers: 10, maxActiveContacts: 50_000, monthlyPriceCop: 150_000 }), fila({ plan: 'Empresarial', monthlyPriceCop: 400_000 })]);
    const lista = await service.planes();
    expect(lista.map((p) => p.plan)).toEqual(['Básico', 'Profesional', 'Empresarial']);
    expect(lista[1]).toEqual({ plan: 'Profesional', maxChannels: 5, maxUsers: 10, maxActiveContacts: 50_000, monthlyPriceCop: 150_000 });
  });
});

describe('guardar un plan (A6)', () => {
  const datos = { maxChannels: 5, maxUsers: 10, maxActiveContacts: 50_000, monthlyPriceCop: 150_000 };

  it('guarda los topes y el precio, y deja en la auditoría quién lo hizo y qué había antes', async () => {
    const { service, upsert, logPlatform } = build([fila({ plan: 'Profesional' })]);
    const r = await service.guardar('Profesional', datos, 'op1');
    expect(upsert).toHaveBeenCalledWith({ where: { plan: 'Profesional' }, create: { plan: 'Profesional', ...datos }, update: datos });
    expect(r).toMatchObject({ plan: 'Profesional', ...datos });
    expect(logPlatform).toHaveBeenCalledWith('op1', 'plan.updated', 'PlanLimit', 'Profesional', undefined, {
      antes: { maxChannels: 1, maxUsers: 3, maxActiveContacts: 5000, monthlyPriceCop: null },
      despues: datos,
    });
  });

  it('un plan que todavía no tiene fila se anota con los valores de partida del Básico como «antes»', async () => {
    const { service, logPlatform } = build();
    await service.guardar('Profesional', datos, 'op1');
    expect(logPlatform).toHaveBeenCalledWith('op1', 'plan.updated', 'PlanLimit', 'Profesional', undefined, expect.objectContaining({ antes: { maxChannels: 1, maxUsers: 3, maxActiveContacts: 5000, monthlyPriceCop: null } }));
  });

  it('solo se editan Básico, Profesional o un plan que ya tenga fila: un nombre cualquiera da 400 y no crea nada', async () => {
    const { service, upsert } = build();
    await expect(service.guardar('xyz', datos, 'op1')).rejects.toBeInstanceOf(BadRequestException);
    expect(upsert).not.toHaveBeenCalled();
    const conExtra = build([fila({ plan: 'Empresarial' })]);
    await conExtra.service.guardar('empresarial', datos, 'op1');
    expect(conExtra.upsert).toHaveBeenCalledWith(expect.objectContaining({ where: { plan: 'Empresarial' } }));
  });

  it('escrito sin tilde actualiza la fila del Básico, no crea otra, y el «antes» trae lo que se cobraba (80.000)', async () => {
    const { service, upsert, logPlatform } = build();
    await service.guardar('basico', datos, 'op1');
    expect(upsert).toHaveBeenCalledWith(expect.objectContaining({ where: { plan: 'Básico' } }));
    expect(logPlatform).toHaveBeenCalledWith('op1', 'plan.updated', 'PlanLimit', 'Básico', undefined, expect.objectContaining({ antes: expect.objectContaining({ monthlyPriceCop: 80_000 }) }));
  });

  it('la Demo no se edita: no tiene precio y usa los topes del Básico', async () => {
    const { service, upsert, logPlatform } = build();
    await expect(service.guardar('Demo', datos, 'op1')).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.guardar(' demo ', datos, 'op1')).rejects.toBeInstanceOf(BadRequestException);
    expect(upsert).not.toHaveBeenCalled();
    expect(logPlatform).not.toHaveBeenCalled();
  });
});

describe('esquema de un plan (A6)', () => {
  const ok = { maxChannels: 2, maxUsers: 5, maxActiveContacts: 10_000, monthlyPriceCop: 120_000 };

  it('acepta números enteros y un precio vacío (por definir)', () => {
    expect(guardarPlanSchema.parse(ok)).toEqual(ok);
    expect(guardarPlanSchema.parse({ ...ok, monthlyPriceCop: null }).monthlyPriceCop).toBeNull();
  });

  it('rechaza ceros, negativos, decimales y topes absurdos', () => {
    for (const malo of [{ maxChannels: 0 }, { maxUsers: -1 }, { maxActiveContacts: 2.5 }, { maxChannels: 1001 }, { monthlyPriceCop: 0 }, { monthlyPriceCop: 500 }, { monthlyPriceCop: 99.5 }, { monthlyPriceCop: 100_000_001 }]) {
      expect(guardarPlanSchema.safeParse({ ...ok, ...malo }).success, JSON.stringify(malo)).toBe(false);
    }
  });

  it('pide los cuatro campos', () => {
    const sinPrecio = { maxChannels: ok.maxChannels, maxUsers: ok.maxUsers, maxActiveContacts: ok.maxActiveContacts };
    expect(guardarPlanSchema.safeParse(sinPrecio).success).toBe(false);
  });
});
