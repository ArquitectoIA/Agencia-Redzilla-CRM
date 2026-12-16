import { InboxService } from './inbox.service.js';

/** Regla: enviar a mano pausa a la IA solo si ella respondía sola; en modo entrenamiento solo propone, así que sigue activa. */
function setup(opts: { trainingMode?: boolean; aiState?: string }) {
  const update = vi.fn().mockImplementation(async ({ data }) => ({ id: 'c1', ...data }));
  const prisma = {
    conversation: { update },
    aiAgentConfig: { findUnique: vi.fn().mockResolvedValue(opts.trainingMode === undefined ? null : { trainingMode: opts.trainingMode }) },
  };
  const realtime = { toAccount: vi.fn(), toUser: vi.fn() };
  const events = { publish: vi.fn() };
  const service = new InboxService(prisma as never, realtime as never, events as never, {} as never, {} as never, {} as never);
  const nota = vi.spyOn(service as never as { addSystemNote: () => Promise<void> }, 'addSystemNote').mockResolvedValue(undefined);
  vi.spyOn(service as never as { savePersonalState: () => Promise<void> }, 'savePersonalState').mockResolvedValue(undefined);
  vi.spyOn(service as never as { actorName: () => Promise<string> }, 'actorName').mockResolvedValue('Carlos');
  const conversation = { awaitingSince: null, slaDueAt: null, firstResponseAt: null, assigneeId: null, aiState: opts.aiState ?? 'ATTENDING' };
  const registrar = () =>
    (service as never as { registrarRespuestaHumana: (...a: unknown[]) => Promise<unknown> }).registrarRespuestaHumana('c1', conversation, { id: 'm1' }, { accountId: 'acc', userId: 'u1' });
  return { registrar, update, nota, prisma };
}

describe('Enviar a mano y la IA', () => {
  it('sin modo entrenamiento, la IA que atendía se pausa y queda la nota (como siempre)', async () => {
    const { registrar, update, nota } = setup({ trainingMode: false });
    await registrar();
    expect(update.mock.calls[0][0].data.aiState).toBe('PAUSED');
    expect(nota).toHaveBeenCalledWith('acc', 'c1', expect.stringContaining('Redzy se pausó'));
  });

  it('con modo entrenamiento, la IA sigue activa y no se anota ninguna pausa', async () => {
    const { registrar, update, nota } = setup({ trainingMode: true });
    await registrar();
    expect(update.mock.calls[0][0].data.aiState).toBe('ATTENDING');
    expect(nota).not.toHaveBeenCalled();
  });

  it('el entrenamiento mira la cuenta del chat, no otra', async () => {
    const { registrar, prisma } = setup({ trainingMode: true });
    await registrar();
    expect(prisma.aiAgentConfig.findUnique).toHaveBeenCalledWith(expect.objectContaining({ where: { accountId: 'acc' } }));
  });

  it('si la cuenta aún no tiene configuración de IA, se pausa como siempre', async () => {
    const { registrar, update } = setup({});
    await registrar();
    expect(update.mock.calls[0][0].data.aiState).toBe('PAUSED');
  });

  it('un chat que no estaba atendido por la IA no cambia de estado en ningún caso', async () => {
    for (const trainingMode of [true, false]) {
      const { registrar, update, nota } = setup({ trainingMode, aiState: 'PAUSED' });
      await registrar();
      expect(update.mock.calls[0][0].data.aiState).toBe('PAUSED');
      expect(nota).not.toHaveBeenCalled();
    }
  });
});
