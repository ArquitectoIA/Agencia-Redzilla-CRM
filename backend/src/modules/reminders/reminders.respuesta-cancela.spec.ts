import { RemindersService } from './reminders.service.js';

/** Si el cliente escribe, el mensaje programado de esa conversación se cancela solo y el chat lo dice. */
function setup(count = 1) {
  const updateMany = vi.fn(async (_a: Record<string, any>) => ({ count }));
  const inbox = { addSystemNote: vi.fn(async () => ({})), emitConversation: vi.fn(async () => undefined) };
  const service = new RemindersService({ scheduledReminder: { updateMany } } as never, inbox as never, {} as never, {} as never);
  return { service, updateMany, inbox };
}

describe('Cancelar el mensaje programado cuando el cliente responde', () => {
  it('cancela solo el texto pendiente de esa conversación y de esa cuenta, y deja una nota', async () => {
    const { service, updateMany, inbox } = setup();
    expect(await service.cancelTextOnInbound('acc-1', 'c1')).toBe(1);
    expect(updateMany).toHaveBeenCalledWith({ where: { accountId: 'acc-1', conversationId: 'c1', kind: 'TEXT', status: 'PENDING' }, data: { status: 'CANCELED' } });
    expect(inbox.addSystemNote).toHaveBeenCalledWith('acc-1', 'c1', '⏰ Se canceló el mensaje programado porque el cliente respondió');
    expect(inbox.emitConversation).toHaveBeenCalledWith('acc-1', 'c1');
  });

  it('si no había ninguno pendiente, no deja nota ni molesta a las pantallas', async () => {
    const { service, inbox } = setup(0);
    expect(await service.cancelTextOnInbound('acc-1', 'c1')).toBe(0);
    expect(inbox.addSystemNote).not.toHaveBeenCalled();
    expect(inbox.emitConversation).not.toHaveBeenCalled();
  });

  it('reacciona al evento «llegó un mensaje» con la cuenta y la conversación del evento', async () => {
    const { service, updateMany } = setup();
    await service.alResponderElCliente({ accountId: 'acc-9', payload: { conversationId: 'c7' } });
    expect(updateMany.mock.calls[0][0].where).toMatchObject({ accountId: 'acc-9', conversationId: 'c7' });
  });

  it('un fallo al cancelar no tumba el proceso del mensaje entrante', async () => {
    const { service, updateMany } = setup();
    updateMany.mockRejectedValue(new Error('base caída'));
    await expect(service.alResponderElCliente({ accountId: 'acc-1', payload: { conversationId: 'c1' } })).resolves.toBeUndefined();
  });
});
