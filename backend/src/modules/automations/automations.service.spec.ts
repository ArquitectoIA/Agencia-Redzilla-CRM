import { AutomationsService } from './automations.service.js';
import { TenantContext } from '../../common/context/tenant-context.js';

type Fila = { id: string; accountId: string; name: string };

function setup(filas: Fila[]) {
  const prisma = {
    automation: {
      findMany: vi.fn(async (a: { where: { accountId: string; id?: { not: string } } }) =>
        filas.filter((f) => f.accountId === a.where.accountId && f.id !== a.where.id?.not).map((f) => ({ name: f.name }))),
      findFirst: vi.fn(async (a: { where: { id: string; accountId: string } }) => filas.find((f) => f.id === a.where.id && f.accountId === a.where.accountId) ?? null),
      create: vi.fn(async (a: { data: { name: string } }) => ({ id: 'nuevo', ...a.data })),
      update: vi.fn(async (a: { data: { name?: string } }) => ({ id: 'x', ...a.data })),
    },
    automationRun: { findMany: vi.fn(async () => []) },
  };
  const audit = { log: vi.fn(async () => undefined) };
  const service = new AutomationsService(prisma as never, audit as never);
  const como = <T>(accountId: string, fn: () => Promise<T>) => TenantContext.run({ userId: 'u1', accountId, role: 'OWNER', isPlatformAdmin: false }, fn);
  return { service, prisma, como };
}
const datos = { trigger: { type: 'MESSAGE_RECEIVED' } as never, graph: { nodes: [], edges: [] } as never };

describe('Nombres de automatizaciones sin repetir', () => {
  it('al crear con un nombre ya usado en la cuenta, agrega el número', async () => {
    const { service, como, prisma } = setup([{ id: 'a', accountId: 'acc-1', name: 'Bienvenida' }, { id: 'b', accountId: 'acc-1', name: 'Bienvenida (2)' }]);
    await como('acc-1', () => service.create({ name: 'Bienvenida', ...datos }));
    expect(prisma.automation.create.mock.calls[0][0].data.name).toBe('Bienvenida (3)');
  });

  it('solo mira los flujos de la misma cuenta: el nombre de otra cuenta no cuenta', async () => {
    const { service, como, prisma } = setup([{ id: 'a', accountId: 'acc-2', name: 'Bienvenida' }]);
    await como('acc-1', () => service.create({ name: 'Bienvenida', ...datos }));
    expect(prisma.automation.findMany.mock.calls[0][0].where.accountId).toBe('acc-1');
    expect(prisma.automation.create.mock.calls[0][0].data.name).toBe('Bienvenida');
  });

  it('al renombrar a un nombre de otro flujo de la cuenta, agrega el número', async () => {
    const { service, como, prisma } = setup([{ id: 'a', accountId: 'acc-1', name: 'Uno' }, { id: 'b', accountId: 'acc-1', name: 'Dos' }]);
    await como('acc-1', () => service.update('a', { name: 'dos' }));
    expect(prisma.automation.update.mock.calls[0][0].data.name).toBe('dos (2)');
  });

  it('si el nombre no cambia no se comprueba: un flujo ya repetido se puede seguir editando', async () => {
    const { service, como, prisma } = setup([{ id: 'a', accountId: 'acc-1', name: 'Igual' }, { id: 'b', accountId: 'acc-1', name: 'Igual' }]);
    await como('acc-1', () => service.update('a', { name: 'Igual', isActive: true }));
    expect(prisma.automation.update.mock.calls[0][0].data.name).toBe('Igual');
  });

  it('un flujo de otra cuenta no se puede renombrar', async () => {
    const { service, como } = setup([{ id: 'a', accountId: 'acc-2', name: 'Ajeno' }]);
    await expect(como('acc-1', () => service.update('a', { name: 'Mío' }))).rejects.toThrow('Automatización no encontrada');
  });
});
