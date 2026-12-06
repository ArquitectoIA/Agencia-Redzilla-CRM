import { NotFoundException } from '@nestjs/common';
import { TenantContext } from '../../common/context/tenant-context.js';
import { InboxService } from './inbox.service.js';
import { noEsChatSilencioso } from './silent-chat.js';

function setup(rows: { id: string }[] = [], messageRows: { id: string }[] = []) {
  const findMany = vi.fn(async (_args: Record<string, unknown>) => rows);
  const findFirst = vi.fn(async (_args: Record<string, unknown>) => (rows[0] as unknown) ?? null);
  const messageFindMany = vi.fn(async (_args: Record<string, unknown>) => messageRows);
  const prisma = {
    conversation: { findMany, findFirst },
    message: { findMany: messageFindMany, groupBy: vi.fn(async () => []) },
    conversationUserState: { findMany: vi.fn(async () => []) },
    membership: { findFirst: vi.fn(async () => null) },
    $queryRaw: vi.fn(async () => []),
  };
  const service = new InboxService(prisma as never, {} as never, {} as never, {} as never, {} as never, {} as never);
  const as = <T>(accountId: string, fn: () => Promise<T>, role: 'VIEWER' | 'ADVISOR' = 'VIEWER') =>
    TenantContext.run({ userId: 'user-1', accountId, role, isPlatformAdmin: false }, fn);
  return { service, findMany, findFirst, messageFindMany, as };
}
const rowsOf = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `c${i + 1}` }));
const argsOf = (mock: ReturnType<typeof vi.fn>, call = 0) => mock.mock.calls[call][0] as Record<string, any>;

describe('InboxService.listPage (E5, E6, E9)', () => {
  it('E9: filtra siempre por la cuenta del contexto', async () => {
    const { service, findMany, as } = setup();
    await as('acc-1', () => service.listPage({}));
    expect(argsOf(findMany).where).toMatchObject({ accountId: 'acc-1' });
    await as('acc-2', () => service.listPage({}));
    expect(argsOf(findMany, 1).where).toMatchObject({ accountId: 'acc-2' });
  });

  it('E5: orden estable por último mensaje e id, sin la prioridad interna de la bandeja', async () => {
    const { service, findMany, as } = setup();
    await as('acc-1', () => service.listPage({ take: 10 }));
    const args = argsOf(findMany);
    expect(args.orderBy).toEqual([{ lastMessageAt: 'desc' }, { id: 'desc' }]);
    expect(JSON.stringify(args.orderBy)).not.toContain('priority');
    expect(args.take).toBe(11);
  });

  it('E5: 50 por defecto y nunca más de 100', async () => {
    const { service, findMany, as } = setup();
    await as('acc-1', () => service.listPage({}));
    expect(argsOf(findMany).take).toBe(51);
    await as('acc-1', () => service.listPage({ take: 5000 }));
    expect(argsOf(findMany, 1).take).toBe(101);
  });

  it('E5: con más filas que la página devuelve solo la página y el cursor es el último id devuelto', async () => {
    const { service, as } = setup(rowsOf(4));
    const page = await as('acc-1', () => service.listPage({ take: 3 }));
    expect(page.items.map((r) => r.id)).toEqual(['c1', 'c2', 'c3']);
    expect(page.nextCursor).toBe('c3');
  });

  it('E5: en la última página no hay cursor', async () => {
    const { service, as } = setup(rowsOf(2));
    const page = await as('acc-1', () => service.listPage({ take: 3 }));
    expect(page.nextCursor).toBeNull();
  });

  it('E5: con cursor continúa después de esa fila', async () => {
    const { service, findMany, as } = setup();
    await as('acc-1', () => service.listPage({ cursor: 'c3' }));
    expect(argsOf(findMany)).toMatchObject({ cursor: { id: 'c3' }, skip: 1 });
  });

  it('E6: filtra por estado y por persona, sin perder el filtro de cuenta', async () => {
    const { service, findMany, as } = setup();
    await as('acc-1', () => service.listPage({ status: 'RESOLVED', personId: 'p9' }));
    expect(argsOf(findMany).where).toEqual({ accountId: 'acc-1', status: 'RESOLVED', personId: 'p9', ...noEsChatSilencioso });
  });

  it('un asesor sigue viendo solo lo asignado a él', async () => {
    const { service, findMany, as } = setup();
    await as('acc-1', () => service.listPage({}), 'ADVISOR');
    expect(argsOf(findMany).where).toMatchObject({ accountId: 'acc-1', assigneeId: 'user-1' });
  });

  it('trae solo lo necesario: el asignado, pero sin mensajes, vista previa, resumen ni datos del canal', async () => {
    const { service, findMany, as } = setup();
    await as('acc-1', () => service.listPage({}));
    const { select } = argsOf(findMany);
    expect(Object.keys(select).sort()).toEqual(['assigneeId', 'channel', 'createdAt', 'id', 'lastInboundAt', 'lastMessageAt', 'personId', 'status']);
    expect(select.channel).toEqual({ select: { type: true } });
  });
});

describe('InboxService.findOne (E7, E9)', () => {
  it('E7/E9: busca por id dentro de la cuenta del contexto', async () => {
    const { service, findFirst, as } = setup(rowsOf(1));
    await as('acc-1', () => service.findOne('c1'));
    expect(argsOf(findFirst).where).toEqual({ id: 'c1', accountId: 'acc-1', ...noEsChatSilencioso });
  });

  it('E7: si no existe en esa cuenta responde 404', async () => {
    const { service, as } = setup([]);
    await expect(as('acc-2', () => service.findOne('c1'))).rejects.toBeInstanceOf(NotFoundException);
  });

  it('un asesor no ve conversaciones ajenas', async () => {
    const { service, findFirst, as } = setup(rowsOf(1));
    await as('acc-1', () => service.findOne('c1'), 'ADVISOR');
    expect(argsOf(findFirst).where).toEqual({ id: 'c1', accountId: 'acc-1', assigneeId: 'user-1', ...noEsChatSilencioso });
  });
});

describe('InboxService.messagesPage (E14–E17)', () => {
  it('E17: si la conversación no es de la cuenta responde 404 y no consulta mensajes', async () => {
    const { service, messageFindMany, as } = setup([]);
    await expect(as('acc-2', () => service.messagesPage('c1', {}))).rejects.toBeInstanceOf(NotFoundException);
    expect(messageFindMany).not.toHaveBeenCalled();
  });

  it('E17: comprueba la conversación dentro de la cuenta del contexto', async () => {
    const { service, findFirst, as } = setup(rowsOf(1));
    await as('acc-1', () => service.messagesPage('c1', {}));
    expect(argsOf(findFirst).where).toEqual({ id: 'c1', accountId: 'acc-1', ...noEsChatSilencioso });
  });

  it('E9/E17: los mensajes se piden por conversación y por cuenta', async () => {
    const { service, messageFindMany, as } = setup(rowsOf(1));
    await as('acc-1', () => service.messagesPage('c1', {}));
    expect(argsOf(messageFindMany).where).toMatchObject({ conversationId: 'c1', accountId: 'acc-1' });
  });

  it('E15: nunca pide las notas internas ni las del sistema', async () => {
    const { service, messageFindMany, as } = setup(rowsOf(1));
    await as('acc-1', () => service.messagesPage('c1', {}));
    expect(argsOf(messageFindMany).where.type).toEqual({ not: 'NOTE' });
  });

  it('E14: orden estable del más reciente al más antiguo, y una fila de más para saber si hay otra página', async () => {
    const { service, messageFindMany, as } = setup(rowsOf(1));
    await as('acc-1', () => service.messagesPage('c1', { take: 10 }));
    const args = argsOf(messageFindMany);
    expect(args.orderBy).toEqual([{ createdAt: 'desc' }, { id: 'desc' }]);
    expect(args.take).toBe(11);
  });

  it('E14: 50 por defecto y nunca más de 100', async () => {
    const { service, messageFindMany, as } = setup(rowsOf(1));
    await as('acc-1', () => service.messagesPage('c1', {}));
    expect(argsOf(messageFindMany).take).toBe(51);
    await as('acc-1', () => service.messagesPage('c1', { take: 5000 }));
    expect(argsOf(messageFindMany, 1).take).toBe(101);
  });

  it('E14: con más filas que la página devuelve solo la página y el cursor es el último id devuelto', async () => {
    const { service, as } = setup(rowsOf(1), [{ id: 'm1' }, { id: 'm2' }, { id: 'm3' }, { id: 'm4' }]);
    const page = await as('acc-1', () => service.messagesPage('c1', { take: 3 }));
    expect(page.items.map((m) => m.id)).toEqual(['m1', 'm2', 'm3']);
    expect(page.nextCursor).toBe('m3');
  });

  it('E14: en la última página no hay cursor, y con cursor continúa después de esa fila', async () => {
    const { service, messageFindMany, as } = setup(rowsOf(1), [{ id: 'm1' }, { id: 'm2' }]);
    const page = await as('acc-1', () => service.messagesPage('c1', { take: 3, cursor: 'm0' }));
    expect(page.nextCursor).toBeNull();
    expect(argsOf(messageFindMany)).toMatchObject({ cursor: { id: 'm0' }, skip: 1 });
  });

  it('E16: trae solo lo necesario del mensaje, sin archivos, ubicación, plantilla, canal, error ni modelo de IA', async () => {
    const { service, messageFindMany, as } = setup(rowsOf(1));
    await as('acc-1', () => service.messagesPage('c1', {}));
    const { select } = argsOf(messageFindMany);
    expect(Object.keys(select).sort()).toEqual(['body', 'createdAt', 'direction', 'id', 'senderType', 'senderUserId', 'status', 'type']);
  });

  it('un asesor no lee los mensajes de conversaciones que no son suyas', async () => {
    const { service, findFirst, as } = setup(rowsOf(1));
    await as('acc-1', () => service.messagesPage('c1', {}), 'ADVISOR');
    expect(argsOf(findFirst).where).toEqual({ id: 'c1', accountId: 'acc-1', assigneeId: 'user-1', ...noEsChatSilencioso });
  });
});

describe('InboxService.messages (E13: no cambia)', () => {
  it('la lectura de la bandeja sigue trayendo todo, incluidas las notas internas', async () => {
    const { service, messageFindMany, as } = setup(rowsOf(1));
    vi.spyOn(service, 'get').mockResolvedValue({} as never);
    await as('acc-1', () => service.messages('c1'));
    const args = argsOf(messageFindMany);
    expect(args.where).toEqual({ conversationId: 'c1' });
    expect(args.where).not.toHaveProperty('type');
  });
});

describe('InboxService.list (E13: no cambia)', () => {
  it('el listado de la bandeja se ordena por el último mensaje (sin prioridades que dejen chats pegados arriba) y trae sus datos completos', async () => {
    const { service, findMany, as } = setup();
    await as('acc-1', () => service.list({ view: 'all' }));
    const args = argsOf(findMany);
    expect(args.take).toBe(41);
    expect(args.orderBy).toEqual([{ lastMessageAt: 'desc' }, { id: 'desc' }]);
    expect(JSON.stringify(args.orderBy)).not.toContain('priority');
    expect(args.include).toBeDefined();
  });
});
