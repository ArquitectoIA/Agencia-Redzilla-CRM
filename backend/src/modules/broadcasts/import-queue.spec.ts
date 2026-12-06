import { ImportQueue } from './import-queue.js';

const gate = () => {
  let open!: () => void;
  const wait = new Promise<void>((r) => (open = r));
  return { open, wait };
};

describe('ImportQueue (fila de espera de confirmaciones)', () => {
  it('deja correr hasta el máximo a la vez; las demás esperan y entran por orden de llegada', async () => {
    const queue = new ImportQueue(2, 60_000);
    const order: string[] = [];
    const gates = { a: gate(), b: gate(), c: gate(), d: gate() };
    const run = (name: keyof typeof gates) =>
      queue.run(async () => {
        order.push(`entra ${name}`);
        await gates[name].wait;
        order.push(`sale ${name}`);
      });
    const all = [run('a'), run('b'), run('c'), run('d')];
    await vi.waitFor(() => expect(order).toEqual(['entra a', 'entra b']));
    expect(queue.running).toBe(2);
    expect(queue.waiting).toBe(2);
    gates.a.open();
    await vi.waitFor(() => expect(order).toContain('entra c'));
    expect(order).not.toContain('entra d');
    gates.b.open();
    await vi.waitFor(() => expect(order).toContain('entra d'));
    gates.c.open();
    gates.d.open();
    await Promise.all(all);
    expect(order.filter((o) => o.startsWith('entra'))).toEqual(['entra a', 'entra b', 'entra c', 'entra d']);
    expect(queue.running).toBe(0);
    expect(queue.waiting).toBe(0);
  });

  it('libera el lugar aunque la tarea falle: la siguiente entra y el error llega a quien lo causó', async () => {
    const queue = new ImportQueue(1, 60_000);
    const first = queue.run(async () => {
      throw new Error('falló');
    });
    const second = queue.run(async () => 'ok');
    await expect(first).rejects.toThrow('falló');
    await expect(second).resolves.toBe('ok');
    expect(queue.running).toBe(0);
  });

  it('quien espera más del tiempo máximo recibe 503 IMPORT_BUSY y sale de la fila sin ocupar un lugar después', async () => {
    vi.useFakeTimers();
    try {
      const queue = new ImportQueue(1, 60_000);
      const g = gate();
      const holder = queue.run(() => g.wait);
      let ran = false;
      const waiter = queue.run(async () => {
        ran = true;
      });
      const caught = waiter.catch((e: unknown) => e);
      await vi.advanceTimersByTimeAsync(60_001);
      expect(await caught).toMatchObject({ status: 503, response: { code: 'IMPORT_BUSY', message: 'Hay muchas cargas confirmándose. Inténtalo en un momento.' } });
      expect(queue.waiting).toBe(0);
      g.open();
      await holder;
      expect(ran).toBe(false);
      expect(queue.running).toBe(0);
      // El lugar quedó libre de verdad.
      await expect(queue.run(async () => 'libre')).resolves.toBe('libre');
    } finally {
      vi.useRealTimers();
    }
  });

  it('quien espera menos del máximo sí entra, y su espera no deja temporizadores vivos', async () => {
    vi.useFakeTimers();
    try {
      const queue = new ImportQueue(1, 60_000);
      const g = gate();
      const holder = queue.run(() => g.wait);
      const waiter = queue.run(async () => 'entró');
      await vi.advanceTimersByTimeAsync(59_000);
      g.open();
      await holder;
      await expect(waiter).resolves.toBe('entró');
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });
});
