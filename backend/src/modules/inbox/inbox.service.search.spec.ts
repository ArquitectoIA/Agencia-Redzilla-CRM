import { TenantContext } from '../../common/context/tenant-context.js';
import { InboxService } from './inbox.service.js';

/** P0-5: al buscar, cada fila muestra el fragmento del mensaje donde se encontró, si no es el que ya se ve en la fila. */
function setup(rows: Record<string, unknown>[], hits: Record<string, unknown>[] = []) {
  const conversationFindMany = vi.fn(async (_args: Record<string, unknown>) => rows);
  const messageFindMany = vi.fn(async (_args: Record<string, unknown>) => hits);
  const prisma = {
    account: { findUnique: vi.fn(async () => ({ slaResolutionHours: null })) },
    conversation: { findMany: conversationFindMany },
    scheduledReminder: { findMany: vi.fn(async () => []) },
    conversationUserState: { findMany: vi.fn(async () => []) },
    message: { groupBy: vi.fn(async () => []), findMany: messageFindMany },
    membership: { findFirst: vi.fn(async () => null) },
    $queryRaw: vi.fn(async () => []),
  };
  const service = new InboxService(prisma as never, {} as never, {} as never, {} as never, {} as never, {} as never);
  const list = (search?: string, role: 'ADMIN' | 'ADVISOR' = 'ADMIN') =>
    TenantContext.run({ userId: 'u1', accountId: 'acc-1', role, isPlatformAdmin: false }, () => service.list({ search }));
  return { list, conversationFindMany, messageFindMany };
}
const conv = (id: string, lastMessagePreview: string) => ({ id, accountId: 'acc-1', lastMessagePreview, messages: [] });

describe('InboxService.list con búsqueda: fragmento encontrado', () => {
  it('trae el mensaje más reciente que coincide, solo de las conversaciones de la página y de la cuenta', async () => {
    const { list, messageFindMany } = setup([conv('c1', 'Gracias'), conv('c2', 'Listo')]);
    await list('descuento');
    const args = messageFindMany.mock.calls[0][0] as Record<string, any>;
    expect(args.where).toEqual({
      accountId: 'acc-1',
      conversationId: { in: ['c1', 'c2'] },
      type: { not: 'NOTE' },
      body: { contains: 'descuento', mode: 'insensitive' },
    });
    expect(args.orderBy).toEqual([{ createdAt: 'desc' }, { id: 'desc' }]);
    expect(args.distinct).toEqual(['conversationId']);
    expect(args.select).toEqual({ conversationId: true, body: true });
  });

  it('muestra el fragmento cuando el mensaje encontrado no es el que ya se ve en la fila', async () => {
    const { list } = setup([conv('c1', 'Gracias')], [{ conversationId: 'c1', body: 'Me pareció caro, ¿hay descuento por pago anual?' }]);
    const [item] = (await list('descuento')).items;
    expect(item.matchSnippet).toBe('Me pareció caro, ¿hay descuento por pago anual?');
  });

  it('no repite el fragmento si el último mensaje ya contiene lo buscado', async () => {
    const { list } = setup([conv('c1', 'El descuento aplica hoy')], [{ conversationId: 'c1', body: 'El descuento aplica hoy' }]);
    expect((await list('descuento')).items[0].matchSnippet).toBeNull();
  });

  it('una conversación que coincide solo por nombre o número no lleva fragmento', async () => {
    const { list } = setup([conv('c1', 'Gracias')], []);
    expect((await list('laura')).items[0].matchSnippet).toBeNull();
  });

  it('sin búsqueda no consulta mensajes extra y no añade fragmento', async () => {
    const { list, messageFindMany } = setup([conv('c1', 'Gracias')]);
    const [item] = (await list()).items;
    expect(messageFindMany).not.toHaveBeenCalled();
    expect(item.matchSnippet).toBeNull();
  });

  it('con una sola letra no busca fragmentos', async () => {
    const { list, messageFindMany } = setup([conv('c1', 'Gracias')]);
    await list('a');
    expect(messageFindMany).not.toHaveBeenCalled();
  });

  it('las condiciones de la búsqueda se combinan con el alcance de la cuenta y del asesor', async () => {
    const { list, conversationFindMany } = setup([]);
    await list('descuento', 'ADVISOR');
    const where = JSON.stringify((conversationFindMany.mock.calls[0][0] as Record<string, unknown>).where);
    expect(where).toContain('"accountId":"acc-1"');
    expect(where).toContain('"assigneeId":"u1"');
    expect(where).toContain('"body":{"contains":"descuento"');
  });
});
