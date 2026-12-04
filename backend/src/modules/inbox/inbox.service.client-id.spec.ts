import { describe, expect, it, vi } from 'vitest';
import { InboxService } from './inbox.service.js';
import { TenantContext } from '../../common/context/tenant-context.js';

/**
 * Enviar sin duplicados: si la pantalla repite el mismo envío (se cortó la conexión, doble clic, reintento automático),
 * el servidor devuelve el mensaje que ya creó en vez de mandar otro al cliente.
 */
function setup(existing: unknown = null) {
  const message = { findFirst: vi.fn().mockResolvedValue(existing) };
  const service = new InboxService({ message } as never, { toAccount: vi.fn(), toUser: vi.fn() } as never, {} as never, {} as never, {} as never, {} as never);
  const get = vi.spyOn(service, 'get').mockRejectedValue(new Error('no debería seguir enviando'));
  return { service, message, get };
}
const run = <T>(fn: () => Promise<T>) => TenantContext.run({ userId: 'u1', accountId: 'acc-1', role: 'ADVISOR', isPlatformAdmin: false }, fn);

describe('Envío sin duplicados', () => {
  it('si ese envío ya existe, devuelve el mismo mensaje y no vuelve a enviar', async () => {
    const ya = { id: 'm1', clientId: 'cli-12345678', status: 'SENT' };
    const { service, message, get } = setup(ya);
    const result = await run(() => service.sendFromUser('c1', { type: 'TEXT', body: 'Hola', clientId: 'cli-12345678' }));
    expect(result).toBe(ya);
    expect(message.findFirst).toHaveBeenCalledWith({ where: { accountId: 'acc-1', conversationId: 'c1', clientId: 'cli-12345678' } });
    expect(get).not.toHaveBeenCalled();
  });

  it('si dos peticiones iguales llegan a la vez, la que pierde devuelve el mensaje de la que ganó', async () => {
    const ganador = { id: 'm1', clientId: 'cli-12345678' };
    const { service, message } = setup();
    message.findFirst.mockResolvedValueOnce(null).mockResolvedValueOnce(ganador);
    vi.spyOn(service, 'get').mockResolvedValue({ send: { canSend: true, reason: null }, window: { isOpen: true } } as never);
    vi.spyOn(service, 'deliver').mockRejectedValue(Object.assign(new Error('unique'), { code: 'P2002' }));
    expect(await run(() => service.sendFromUser('c1', { type: 'TEXT', body: 'Hola', clientId: 'cli-12345678' }))).toBe(ganador);
  });

  it('sin identificador de envío no busca duplicados (el comportamiento de siempre)', async () => {
    const { service, message } = setup();
    await expect(run(() => service.sendFromUser('c1', { type: 'TEXT', body: 'Hola' }))).rejects.toThrow('no debería seguir enviando');
    expect(message.findFirst).not.toHaveBeenCalled();
  });
});
