import { HttpException, HttpStatus } from '@nestjs/common';

/** Cuántas confirmaciones de carga corren a la vez en este proceso: cada una retiene una conexión de la base y pide otras. */
export const MAX_CONCURRENT_CONFIRMATIONS = 3;
/** Cuánto espera una confirmación en la fila antes de recibir 503. */
export const CONFIRM_QUEUE_WAIT_MS = 60_000;

const busy = () => new HttpException({ message: 'Hay muchas cargas confirmándose. Inténtalo en un momento.', code: 'IMPORT_BUSY' }, HttpStatus.SERVICE_UNAVAILABLE);

interface Waiter {
  start: () => void;
  timer: ReturnType<typeof setTimeout>;
}

/**
 * Semáforo en proceso con fila por orden de llegada: deja correr hasta `max` tareas a la vez; las demás esperan hasta `waitMs`
 * y luego fallan con 503 `IMPORT_BUSY`. El lugar se libera siempre, también si la tarea falla.
 */
export class ImportQueue {
  private active = 0;
  private readonly line: Waiter[] = [];

  constructor(
    private readonly max = MAX_CONCURRENT_CONFIRMATIONS,
    private readonly waitMs = CONFIRM_QUEUE_WAIT_MS,
  ) {}

  get running() {
    return this.active;
  }

  get waiting() {
    return this.line.length;
  }

  async run<T>(task: () => Promise<T>): Promise<T> {
    await this.enter();
    try {
      return await task();
    } finally {
      this.leave();
    }
  }

  private enter(): Promise<void> {
    if (this.active < this.max) {
      this.active++;
      return Promise.resolve();
    }
    return new Promise<void>((resolve, reject) => {
      const waiter: Waiter = {
        // El lugar pasa directo a quien espera (sin bajar y subir el contador).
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

  private leave() {
    const next = this.line.shift();
    if (next) next.start();
    else this.active--;
  }
}
