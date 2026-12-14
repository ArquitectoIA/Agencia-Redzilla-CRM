import { bootstrapAccountDefaults } from './account-bootstrap.service.js';

/** D5: la cuenta nueva nace con la IA en modo entrenamiento (propone, una persona envía). */
describe('Alta de cuenta: IA en entrenamiento', () => {
  it('crea la configuración de IA con trainingMode encendido', async () => {
    const llamadas: { modelo: string; metodo: string; args: any }[] = [];
    const tx = new Proxy(
      {},
      {
        get: (_o, modelo: string) =>
          new Proxy(
            {},
            {
              get: (_m, metodo: string) =>
                vi.fn(async (args: unknown) => {
                  llamadas.push({ modelo, metodo, args });
                  return { id: `${modelo}-id` };
                }),
            },
          ),
      },
    );
    const prisma = { $transaction: async (fn: (t: unknown) => Promise<unknown>) => fn(tx) };
    await bootstrapAccountDefaults(prisma as never, 'acc-1');
    const cfg = llamadas.find((l) => l.modelo === 'aiAgentConfig' && l.metodo === 'create');
    expect(cfg?.args.data.accountId).toBe('acc-1');
    expect(cfg?.args.data.trainingMode).toBe(true);
  });
});
