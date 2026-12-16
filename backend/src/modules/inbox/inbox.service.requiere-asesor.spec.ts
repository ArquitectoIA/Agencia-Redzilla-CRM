import { describe, expect, it, vi } from 'vitest';
import { TenantContext } from '../../common/context/tenant-context.js';
import { INBOX_VIEWS } from './inbox.types.js';
import { InboxService } from './inbox.service.js';

/**
 * P2-1: «Requiere asesor» = la IA entregó el chat a una persona y el cliente sigue esperando respuesta. Y «devolver a la IA»
 * de verdad la pone a atender otra vez (antes solo cambiaba una marca y la IA seguía sin contestar).
 */
const como = <T>(fn: () => Promise<T>) => TenantContext.run({ userId: 'u1', accountId: 'acc-1', role: 'ADMIN', isPlatformAdmin: false }, fn);

function setup(conversation: Record<string, unknown> = { id: 'c1', status: 'OPEN', aiState: 'HANDED_OFF', aiEnabled: false }) {
  const count = vi.fn(async (_args: Record<string, unknown>) => 0);
  const update = vi.fn(async (args: Record<string, any>) => ({ id: 'c1', ...conversation, ...args.data }));
  const prisma = { account: { findUnique: vi.fn(async () => ({ slaResolutionHours: null })) }, conversation: { count, update, findMany: vi.fn(async () => []) }, message: { create: vi.fn(async (a: Record<string, any>) => a.data) }, user: { findUnique: vi.fn(async () => ({ name: 'Ana Pérez' })) }, membership: { findFirst: vi.fn(async () => ({ createdAt: new Date(0) })) }, $queryRaw: vi.fn(async () => []) };
  const realtime = { toAccount: vi.fn(), toUser: vi.fn() };
  const service = new InboxService(prisma as never, realtime as never, {} as never, {} as never, {} as never, {} as never);
  vi.spyOn(service, 'get').mockResolvedValue(conversation as never);
  return { service, count, update, realtime, prisma };
}

describe('Vista «Requiere asesor»', () => {
  it('es una vista más del contador', () => {
    expect(INBOX_VIEWS).toContain('handoff');
  });

  it('cuenta los chats entregados por la IA que siguen esperando a una persona, y no los resueltos', async () => {
    const { service, count } = setup();
    await como(() => service.counts());
    const donde = count.mock.calls.map(([a]) => JSON.stringify((a as { where: unknown }).where)).find((w) => w.includes('HANDED_OFF'));
    expect(donde).toBeDefined();
    const where = JSON.parse(donde!);
    const texto = JSON.stringify(where);
    expect(texto).toContain('"aiState":"HANDED_OFF"');
    expect(texto).toContain('"awaitingSince":{"not":null}');
    expect(texto).toContain('"status":{"not":"RESOLVED"}');
  });
});

describe('Devolver el chat a la IA', () => {
  it('lo vuelve a poner con la IA: estado de bot, atendiendo y sin reloj de respuesta humana', async () => {
    const { service, update } = setup();
    await como(() => service.setAi('c1', true));
    expect(update.mock.calls[0][0].data).toMatchObject({ aiEnabled: true, aiState: 'ATTENDING', status: 'BOT', awaitingSince: null, slaDueAt: null });
  });

  it('deja una nota para el equipo de que se devolvió a la IA', async () => {
    const { service, prisma } = setup();
    await como(() => service.setAi('c1', true));
    expect(prisma.message.create).toHaveBeenCalledOnce();
    expect(prisma.message.create.mock.calls[0][0].data).toMatchObject({ type: 'NOTE', body: '🤖 Ana Pérez devolvió el chat a Redzy: vuelve a atender.' });
  });

  it('un chat resuelto no se reabre solo por devolverlo a la IA', async () => {
    const { service, update } = setup({ id: 'c1', status: 'RESOLVED', aiState: 'PAUSED', aiEnabled: false });
    await como(() => service.setAi('c1', true));
    expect(update.mock.calls[0][0].data.status).toBeUndefined();
  });

  it('pausar a la IA no toca el estado ni los relojes, y deja escrito quién la desactivó', async () => {
    const { service, update, prisma } = setup({ id: 'c1', status: 'BOT', aiState: 'ATTENDING', aiEnabled: true });
    await como(() => service.setAi('c1', false));
    expect(update.mock.calls[0][0].data).toEqual({ aiEnabled: false, aiState: 'PAUSED' });
    expect(prisma.message.create.mock.calls[0][0].data).toMatchObject({ type: 'NOTE', body: '⏸️ Ana Pérez desactivó a Redzy en este chat.' });
  });

  it('activar el bot de un chat resuelto deja escrito quién lo activó', async () => {
    const { service, prisma } = setup({ id: 'c1', status: 'RESOLVED', aiState: 'PAUSED', aiEnabled: false });
    await como(() => service.setAi('c1', true));
    expect(prisma.message.create.mock.calls[0][0].data.body).toContain('Ana Pérez activó a Redzy en este chat.');
  });

  it('si el bot ya estaba desactivado y pausado, repetir la orden no llena el chat de avisos', async () => {
    const { service, prisma } = setup({ id: 'c1', status: 'OPEN', aiState: 'PAUSED', aiEnabled: false });
    await como(() => service.setAi('c1', false));
    expect(prisma.message.create).not.toHaveBeenCalled();
  });
});
