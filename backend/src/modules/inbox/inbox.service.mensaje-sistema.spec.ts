import { describe, expect, it, vi } from 'vitest';
import { InboxService } from './inbox.service.js';

/** Lectura de un mensaje para otros módulos (por ejemplo la IA): solo de la cuenta pedida y solo lo que necesitan. */
function setup(row: Record<string, unknown> | null) {
  const findFirst = vi.fn(async (_args: Record<string, any>) => row);
  const prisma = { message: { findFirst } };
  const service = new InboxService(prisma as never, { toAccount: vi.fn(), toUser: vi.fn() } as never, {} as never, {} as never, {} as never, {} as never);
  return { service, findFirst };
}

describe('Leer un mensaje para otro módulo', () => {
  it('devuelve el mensaje de esa cuenta con lo mínimo necesario', async () => {
    const fila = { id: 'm1', conversationId: 'c1', type: 'TEXT', direction: 'OUTBOUND', senderType: 'USER', body: 'Hola', clientId: null };
    const { service, findFirst } = setup(fila);
    expect(await service.messageForSystem('acc-1', 'm1')).toEqual(fila);
    const args = findFirst.mock.calls[0][0];
    expect(args.where).toEqual({ id: 'm1', accountId: 'acc-1' });
    expect(args.select).toEqual({ id: true, conversationId: true, type: true, direction: true, senderType: true, body: true, clientId: true });
  });

  it('si no existe o es de otra cuenta devuelve null', async () => {
    expect(await setup(null).service.messageForSystem('acc-1', 'm9')).toBeNull();
  });
});
