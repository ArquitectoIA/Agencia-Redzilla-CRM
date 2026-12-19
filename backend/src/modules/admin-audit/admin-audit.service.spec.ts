import { describe, expect, it, vi } from 'vitest';
import { AdminAuditService } from './admin-audit.service.js';
import { consultaDeAuditoriaSchema } from './admin-audit.schemas.js';

const t = (s: string) => new Date(`2027-01-10T${s}.000Z`);

function build(registro: unknown[], llaves: unknown[] = []) {
  const listTeam = vi.fn(async (_f: unknown) => registro);
  const cambios = vi.fn(async (_f: unknown) => llaves);
  const service = new AdminAuditService(
    { listTeam } as never,
    {
      nombresDePersonas: vi.fn(async () => [{ id: 'op1', name: 'Diego', email: 'd@r.co' }]),
      nombresDe: vi.fn(async () => [{ id: 'a1', name: 'Tienda Ñapa', plan: 'Básico' }]),
      equipoDeLaPlataforma: vi.fn(),
    } as never,
    { cambios } as never,
  );
  return { service, listTeam, cambios };
}
const q = (o: object = {}) => consultaDeAuditoriaSchema.parse(o);

describe('consulta de auditoría del equipo (G3)', () => {
  it('aguanta lo viejo: sin autor y con la cuenta solo en entityId', async () => {
    const { service } = build([{ id: 'r1', createdAt: t('10:00:00'), accountId: null, actorId: null, action: 'account.plan_changed', entity: 'Account', entityId: 'a1', diff: { plan: 'Pro' } }]);
    const { items } = await service.consultar(q());
    expect(items[0]).toMatchObject({ persona: null, cuenta: { id: 'a1', name: 'Tienda Ñapa' }, etiqueta: 'Cambió el plan', detalle: 'Plan: Pro', motivo: null });
  });

  it('muestra quién, qué cuenta y el motivo', async () => {
    const { service } = build([{ id: 'r1', createdAt: t('10:00:00'), accountId: null, actorId: 'op1', action: 'account.suspended', entity: 'Account', entityId: 'a1', diff: { motivo: 'Contracargo' } }]);
    const { items } = await service.consultar(q());
    expect(items[0]).toMatchObject({ persona: { name: 'Diego' }, cuenta: { name: 'Tienda Ñapa' }, motivo: 'Contracargo', etiqueta: 'Suspendió la empresa' });
  });

  it('une las llaves de IA con el registro, lo más reciente primero, sin anotarlas dos veces', async () => {
    const { service } = build(
      [{ id: 'r1', createdAt: t('10:00:00'), accountId: null, actorId: 'op1', action: 'account.entered', entity: 'Account', entityId: 'a1', diff: { motivo: 'Revisar' } }],
      [{ id: 'k1', createdAt: t('11:00:00'), provider: 'groq', slot: 'PRIMARY', action: 'TEST', ok: false, userId: 'op1' }],
    );
    const { items } = await service.consultar(q());
    expect(items.map((i) => i.id)).toEqual(['k:k1', 'a:r1']);
    expect(items[0]).toMatchObject({ accion: 'ia.llave_probada', cuenta: null, detalle: 'groq · principal · falló' });
  });

  it('con una cuenta elegida no trae llaves (no son de ninguna cuenta)', async () => {
    const { service, cambios, listTeam } = build([]);
    await service.consultar(q({ cuentaId: 'a1' }));
    expect(cambios).not.toHaveBeenCalled();
    expect(listTeam).toHaveBeenCalledWith(expect.objectContaining({ cuentaId: 'a1' }));
  });

  it('un tipo de acción de llaves no consulta el registro, y uno del registro no consulta llaves', async () => {
    const a = build([]);
    await a.service.consultar(q({ accion: 'ia.llave_puesta' }));
    expect(a.listTeam).not.toHaveBeenCalled();
    expect(a.cambios).toHaveBeenCalledWith(expect.objectContaining({ acciones: ['SET'] }));
    const b = build([]);
    await b.service.consultar(q({ accion: 'account.entered' }));
    expect(b.cambios).not.toHaveBeenCalled();
  });

  it('pagina: entrega el cursor solo si hay más y vuelve a pedir desde ahí', async () => {
    const filas = [3, 2, 1].map((n) => ({ id: `r${n}`, createdAt: t(`10:00:0${n}`), accountId: null, actorId: 'op1', action: 'account.entered', entity: 'Account', entityId: 'a1', diff: { motivo: 'm' } }));
    const { service, listTeam } = build(filas);
    const pagina = await service.consultar(q({ limite: 2 }));
    expect(pagina.items).toHaveLength(2);
    expect(pagina.siguiente).toBe(`${t('10:00:02').toISOString()}|r2`);
    expect(listTeam).toHaveBeenCalledWith(expect.objectContaining({ take: 3 }));
    await service.consultar(q({ cursor: pagina.siguiente! }));
    expect(listTeam).toHaveBeenLastCalledWith(expect.objectContaining({ despuesDe: { at: t('10:00:02'), id: 'r2' } }));
    const completa = await build(filas.slice(0, 1)).service.consultar(q({ limite: 2 }));
    expect(completa.siguiente).toBeNull();
  });

  it('rechaza un cursor roto y fechas al revés', async () => {
    const { service } = build([]);
    await expect(service.consultar(q({ cursor: 'basura' }))).rejects.toThrow();
    await expect(service.consultar(q({ desde: '2027-02-01', hasta: '2027-01-01' }))).rejects.toThrow();
  });

  it('el filtro de fecha hasta incluye todo ese día', async () => {
    const { service, listTeam } = build([]);
    await service.consultar(q({ desde: '2027-01-05', hasta: '2027-01-05' }));
    expect(listTeam).toHaveBeenCalledWith(expect.objectContaining({ desde: new Date('2027-01-05T00:00:00.000Z'), hasta: new Date('2027-01-05T23:59:59.999Z') }));
  });

  it('el esquema rechaza un tipo de acción que no existe', () => {
    expect(consultaDeAuditoriaSchema.safeParse({ accion: 'inventada' }).success).toBe(false);
    expect(consultaDeAuditoriaSchema.safeParse({ limite: 500 }).success).toBe(false);
  });
});
