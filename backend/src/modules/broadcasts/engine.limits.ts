/** Deja pasar como mucho `max` tareas a la vez; las demás esperan su turno. */
export class Limiter {
  private active = 0;
  private readonly waiting: (() => void)[] = [];

  constructor(private readonly max: number) {
    if (!Number.isInteger(max) || max < 1) throw new Error('El tope de tareas a la vez debe ser un entero de 1 o más');
  }

  async run<T>(task: () => Promise<T>): Promise<T> {
    if (this.active >= this.max) await new Promise<void>((resolve) => this.waiting.push(resolve));
    else this.active++;
    try {
      return await task();
    } finally {
      // Si alguien espera, hereda el sitio sin que baje el contador.
      const next = this.waiting.shift();
      if (next) next();
      else this.active--;
    }
  }
}

/** Reparte turnos con una separación mínima entre uno y el siguiente: `perSecond` turnos por segundo. */
export class Pacer {
  private next = 0;
  private readonly gapMs: number;

  constructor(perSecond: number) {
    if (!(perSecond > 0)) throw new Error('El ritmo debe ser mayor que cero');
    this.gapMs = 1000 / perSecond;
  }

  async wait(): Promise<void> {
    const now = Date.now();
    const slot = Math.max(now, this.next);
    this.next = slot + this.gapMs;
    if (slot > now) await new Promise((r) => setTimeout(r, slot - now));
  }
}
