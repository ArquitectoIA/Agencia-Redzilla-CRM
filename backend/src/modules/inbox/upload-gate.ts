import { HttpException, HttpStatus } from '@nestjs/common';

/**
 * Protege al servidor de muchas subidas de archivos a la vez. Cada subida mantiene el archivo entero en memoria, y la
 * cuota de espacio de una cuenta se comprueba y se reserva en un solo paso. Vale para un solo servidor; si algún día hay
 * varios, la cuota tendría que moverse a la base de datos.
 */
export class UploadGate {
  private enCurso = 0;
  private readonly colas = new Map<string, Promise<void>>();

  constructor(private readonly max = 6) {}

  /** Deja subir hasta `max` archivos a la vez en todo el servidor; los demás reciben «inténtalo en unos segundos». */
  async limit<T>(fn: () => Promise<T>): Promise<T> {
    if (this.enCurso >= this.max) {
      throw new HttpException('Hay muchos archivos subiendo ahora mismo. Inténtalo de nuevo en unos segundos.', HttpStatus.TOO_MANY_REQUESTS);
    }
    this.enCurso++;
    try {
      return await fn();
    } finally {
      this.enCurso--;
    }
  }

  /** Corre los trabajos de una misma clave uno tras otro; claves distintas van en paralelo. */
  async exclusive<T>(key: string, fn: () => Promise<T>): Promise<T> {
    const anterior = this.colas.get(key) ?? Promise.resolve();
    let terminar: () => void = () => undefined;
    const cola = anterior.then(() => new Promise<void>((r) => (terminar = r)));
    this.colas.set(key, cola);
    await anterior;
    try {
      return await fn();
    } finally {
      terminar();
      if (this.colas.get(key) === cola) this.colas.delete(key);
    }
  }

  /** Cuántas claves tienen trabajo pendiente (para comprobar que no se acumulan). */
  clavesActivas() {
    return this.colas.size;
  }
}
