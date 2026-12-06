import { CONFIRM_QUEUE_WAIT_MS, ImportQueue, MAX_CONCURRENT_CONFIRMATIONS, MAX_CONFIRMATIONS_PER_ACCOUNT } from './import-queue.js';

const gate = () => {
  let open!: () => void;
  const wait = new Promise<void>((r) => (open = r));
  return { open, wait };
};

describe('ImportQueue (fila de espera de confirmaciones)', () => {
  it('deja correr hasta el máximo a la vez; las demás esperan y entran por orden de llegada', async () => {
    const queue = new ImportQueue(2, 2, 60_000);
    const order: string[] = [];
    const gates = { a: gate(), b: gate(), c: gate(), d: gate() };
    const run = (name: keyof typeof gates) =>
      queue.run('A', async () => {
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

  it('quien espera con su cuenta al tope no estorba: al liberarse un lugar entra el siguiente de OTRA cuenta que sí cabe', async () => {
    const queue = new ImportQueue(3, 2, 60_000);
    const order: string[] = [];
    const gates = { a1: gate(), a2: gate(), b1: gate(), a3: gate(), c1: gate() };
    const run = (account: string, name: keyof typeof gates) =>
      queue.run(account, async () => {
        order.push(name);
        await gates[name].wait;
      });
    const all = [run('A', 'a1'), run('A', 'a2'), run('B', 'b1'), run('A', 'a3'), run('C', 'c1')];
    await vi.waitFor(() => expect(order).toEqual(['a1', 'a2', 'b1']));
    expect(queue.waiting).toBe(2);
    gates.b1.open(); // se libera un lugar: a3 llegó antes, pero A ya tiene 2; entra c1
    await vi.waitFor(() => expect(order).toEqual(['a1', 'a2', 'b1', 'c1']));
    expect(queue.waiting).toBe(1);
    gates.a1.open(); // ahora A baja a 1 y a3 puede entrar
    await vi.waitFor(() => expect(order).toEqual(['a1', 'a2', 'b1', 'c1', 'a3']));
    gates.a2.open();
    gates.a3.open();
    gates.c1.open();
    await Promise.all(all);
    expect(queue.running).toBe(0);
  });

  it('libera el lugar aunque la tarea falle: la siguiente entra y el error llega a quien lo causó', async () => {
    const queue = new ImportQueue(1, 1, 60_000);
    const first = queue.run('A', async () => {
      throw new Error('falló');
    });
    const second = queue.run('A', async () => 'ok');
    await expect(first).rejects.toThrow('falló');
    await expect(second).resolves.toBe('ok');
    expect(queue.running).toBe(0);
  });

  it('quien espera más del tiempo máximo recibe 503 IMPORT_BUSY y sale de la fila sin ocupar un lugar después', async () => {
    vi.useFakeTimers();
    try {
      const queue = new ImportQueue(1, 1, 60_000);
      const g = gate();
      const holder = queue.run('A', () => g.wait);
      let ran = false;
      const waiter = queue.run('A', async () => {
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
      await expect(queue.run('A', async () => 'libre')).resolves.toBe('libre');
    } finally {
      vi.useRealTimers();
    }
  });

  it('quien espera menos del máximo sí entra, y su espera no deja temporizadores vivos', async () => {
    vi.useFakeTimers();
    try {
      const queue = new ImportQueue(1, 1, 60_000);
      const g = gate();
      const holder = queue.run('A', () => g.wait);
      const waiter = queue.run('A', async () => 'entró');
      await vi.advanceTimersByTimeAsync(59_000);
      g.open();
      await holder;
      await expect(waiter).resolves.toBe('entró');
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });
  describe('justicia entre cuentas (máximo global 3, máximo 2 por cuenta)', () => {
    it('los valores de contrato son 3 en total y 2 por cuenta', () => {
      expect(MAX_CONCURRENT_CONFIRMATIONS).toBe(3);
      expect(MAX_CONFIRMATIONS_PER_ACCOUNT).toBe(2);
      expect(CONFIRM_QUEUE_WAIT_MS).toBe(60_000);
    });

    it('una cuenta con 5 en cola y otra con 1: la de la otra cuenta entra en el tercer hueco, antes que las demás de la primera', async () => {
      const queue = new ImportQueue(3, 2, 60_000);
      const entered: string[] = [];
      const gates = new Map<string, ReturnType<typeof gate>>();
      const run = (account: string, name: string) => {
        const g = gate();
        gates.set(name, g);
        return queue.run(account, async () => {
          entered.push(name);
          await g.wait;
        });
      };
      const all = [run('A', 'a1'), run('A', 'a2'), run('A', 'a3'), run('A', 'a4'), run('A', 'a5'), run('B', 'b1')];
      await vi.waitFor(() => expect(entered).toEqual(['a1', 'a2', 'b1']));
      expect(queue.running).toBe(3);
      expect(queue.waiting).toBe(3);
      gates.get('a1')!.open(); // sale una de A: entra la siguiente de A (FIFO), no hay otra cuenta esperando
      await vi.waitFor(() => expect(entered).toEqual(['a1', 'a2', 'b1', 'a3']));
      for (const name of ['a2', 'b1', 'a3']) gates.get(name)!.open();
      await vi.waitFor(() => expect(entered).toHaveLength(6));
      expect(entered.slice(4)).toEqual(['a4', 'a5']);
      gates.get('a4')!.open();
      gates.get('a5')!.open();
      await Promise.all(all);
      expect(queue.running).toBe(0);
      expect(queue.waiting).toBe(0);
    });

    it('nunca hay más de 2 de la misma cuenta a la vez, ni más de 3 en total', async () => {
      const queue = new ImportQueue(3, 2, 60_000);
      const live = { A: 0, B: 0, C: 0 } as Record<string, number>;
      let peakTotal = 0;
      let peakA = 0;
      const jobs = ['A', 'A', 'A', 'A', 'B', 'A', 'C', 'B', 'A'].map((account) =>
        queue.run(account, async () => {
          live[account]++;
          peakTotal = Math.max(peakTotal, live.A + live.B + live.C);
          peakA = Math.max(peakA, live.A);
          await new Promise((r) => setTimeout(r, 5));
          live[account]--;
        }),
      );
      await Promise.all(jobs);
      expect(peakA).toBeLessThanOrEqual(2);
      expect(peakTotal).toBeLessThanOrEqual(3);
      expect(peakTotal).toBe(3);
      expect(queue.running).toBe(0);
    });

    it('con un solo tipo de cuenta, el tope por cuenta manda aunque sobren huecos globales', async () => {
      const queue = new ImportQueue(3, 2, 60_000);
      const g = gate();
      const started: string[] = [];
      const jobs = ['a1', 'a2', 'a3'].map((n) => queue.run('A', async () => { started.push(n); await g.wait; }));
      await vi.waitFor(() => expect(started).toEqual(['a1', 'a2']));
      expect(queue.running).toBe(2);
      expect(queue.waiting).toBe(1);
      g.open();
      await Promise.all(jobs);
      expect(started).toEqual(['a1', 'a2', 'a3']);
    });

    it('quien espera por el tope de su cuenta también recibe 503 al vencer su tiempo, y no deja fugas', async () => {
      vi.useFakeTimers();
      try {
        const queue = new ImportQueue(3, 2, 60_000);
        const g = gate();
        const holders = [queue.run('A', () => g.wait), queue.run('A', () => g.wait)];
        const waiter = queue.run('A', async () => 'no');
        const caught = waiter.catch((e: unknown) => e);
        await vi.advanceTimersByTimeAsync(60_001);
        expect(await caught).toMatchObject({ status: 503, response: { code: 'IMPORT_BUSY' } });
        expect(queue.waiting).toBe(0);
        expect(queue.running).toBe(2);
        // Otra cuenta sigue entrando: el hueco global libre no se perdió.
        await expect(queue.run('B', async () => 'b')).resolves.toBe('b');
        g.open();
        await Promise.all(holders);
        expect(queue.running).toBe(0);
        expect(vi.getTimerCount()).toBe(0);
        // La cuenta A vuelve a tener sus 2 lugares completos.
        const g2 = gate();
        const again = [queue.run('A', () => g2.wait), queue.run('A', () => g2.wait)];
        expect(queue.running).toBe(2);
        expect(queue.waiting).toBe(0);
        g2.open();
        await Promise.all(again);
      } finally {
        vi.useRealTimers();
      }
    });

    it('si una tarea falla, su lugar (global y de su cuenta) se libera y pasa al siguiente elegible', async () => {
      const queue = new ImportQueue(2, 1, 60_000);
      const g = gate();
      const first = queue.run('A', async () => {
        await g.wait;
        throw new Error('falló');
      });
      const second = queue.run('A', async () => 'segunda de A');
      const other = queue.run('B', async () => 'B');
      await expect(other).resolves.toBe('B');
      expect(queue.waiting).toBe(1);
      g.open();
      await expect(first).rejects.toThrow('falló');
      await expect(second).resolves.toBe('segunda de A');
      expect(queue.running).toBe(0);
      expect(queue.waiting).toBe(0);
    });
  });
});
