import { TasksService } from './tasks.service.js';

/** Cerrar la «siguiente acción» al programar un mensaje: solo esa tarea, solo de esa conversación y solo si sigue abierta. */
function setup(count = 1) {
  const updateMany = vi.fn(async (_a: Record<string, any>) => ({ count }));
  const service = new TasksService({ task: { updateMany } } as never, {} as never, {} as never, {} as never, {} as never);
  return { service, updateMany };
}

describe('Cerrar la siguiente acción de una conversación', () => {
  it('cierra solo la siguiente acción abierta de esa conversación y de esa cuenta', async () => {
    const { service, updateMany } = setup(1);
    expect(await service.dismissNextAction('acc-1', 'c1')).toBe(1);
    const args = updateMany.mock.calls[0][0];
    expect(args.where).toEqual({ accountId: 'acc-1', conversationId: 'c1', isNextAction: true, status: 'OPEN' });
    expect(args.data).toMatchObject({ status: 'DISMISSED' });
    expect(args.data.completedAt).toBeInstanceOf(Date);
  });

  it('si no había ninguna, devuelve cero y no falla', async () => {
    expect(await setup(0).service.dismissNextAction('acc-1', 'c1')).toBe(0);
  });
});
