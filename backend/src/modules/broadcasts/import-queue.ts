import { HttpException, HttpStatus } from '@nestjs/common';

/** Cuántas confirmaciones de carga corren a la vez en este proceso: cada una retiene una conexión de la base y pide otras. */
export const MAX_CONCURRENT_CONFIRMATIONS = 3;
/** Cuántos de esos lugares puede ocupar a la vez una misma cuenta: así una cuenta con muchas cargas no deja afuera a las demás. */
export const MAX_CONFIRMATIONS_PER_ACCOUNT = 2;
/** Cuánto espera una confirmación en la fila antes de recibir 503. */
export const CONFIRM_QUEUE_WAIT_MS = 60_000;

const busy = () => new HttpException({ message: 'Hay muchas cargas confirmándose. Inténtalo en un momento.', code: 'IMPORT_BUSY' }, HttpStatus.SERVICE_UNAVAILABLE);

interface Waiter {
  accountId: string;
  start: () => void;
  timer: ReturnType<typeof setTimeout>;
}

/**
 * Semáforo en proceso con fila por orden de llegada: deja correr hasta `max` tareas a la vez y, de ellas, hasta `perAccount`
 * de una misma cuenta. Quien espera de una cuenta que ya llenó su tope se deja pasar por el de otra cuenta que sí tiene lugar
 * (por orden de llegada entre los que pueden entrar). Quien espera más de `waitMs` falla con 503 `IMPORT_BUSY`. El lugar se
 * libera siempre, también si la tarea falla.
 */
export class ImportQueue {
  private active = 0;
  private readonly perAccountActive = new Map<string, number>();
  private readonly line: Waiter[] = [];

  constructor(
    private readonly max = MAX_CONCURRENT_CONFIRMATIONS,
    private readonly perAccount = MAX_CONFIRMATIONS_PER_ACCOUNT,
    private readonly waitMs = CONFIRM_QUEUE_WAIT_MS,
  ) {}

  get running() {
    return this.active;
  }

  get waiting() {
    return this.line.length;
  }

  async run<T>(accountId: string, task: () => Promise<T>): Promise<T> {
    await this.enter(accountId);
    try {
      return await task();
    } finally {
      this.leave(accountId);
    }
  }

  private canEnter(accountId: string) {
    return this.active < this.max && (this.perAccountActive.get(accountId) ?? 0) < this.perAccount;
  }

  private take(accountId: string) {
    this.active++;
    this.perAccountActive.set(accountId, (this.perAccountActive.get(accountId) ?? 0) + 1);
  }

  private enter(accountId: string): Promise<void> {
    if (this.canEnter(accountId)) {
      this.take(accountId);
      return Promise.resolve();
    }
    return new Promise<void>((resolve, reject) => {
      const waiter: Waiter = {
        accountId,
        // El lugar ya lo tomó quien libera la fila (`pump`); aquí solo se despierta a quien esperaba.
        start: () => {
          clearTimeout(waiter.timer);
          resolve();
        },
        timer: setTimeout(() => {
          this.line.splice(this.line.indexOf(waiter), 1);
          reject(busy());
        }, this.waitMs),
      };
      this.line.push(waiter);
    });
  }

  private leave(accountId: string) {
    this.active--;
    const left = (this.perAccountActive.get(accountId) ?? 1) - 1;
    if (left <= 0) this.perAccountActive.delete(accountId);
    else this.perAccountActive.set(accountId, left);
    this.pump();
  }

  /** Mete a la fila de arranque, por orden de llegada, a todos los que ya caben (global y por cuenta). */
  private pump() {
    for (;;) {
      const at = this.line.findIndex((w) => this.canEnter(w.accountId));
      if (at < 0) return;
      const [next] = this.line.splice(at, 1);
      this.take(next.accountId);
      next.start();
    }
  }
}
