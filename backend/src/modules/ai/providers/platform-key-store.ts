export type KeySlot = 'PRIMARY' | 'BACKUP';
export const KEY_SLOTS: KeySlot[] = ['PRIMARY', 'BACKUP'];

/**
 * Llaves de la plataforma puestas desde el panel (D6), ya descifradas y solo en memoria.
 * Los proveedores preguntan sin esperar (hasPlatformKey), así que la base se lee al arrancar y al guardar, no en cada llamada.
 * Orden de uso: llave principal del panel, respaldo del panel y, al final, la de las variables del servidor.
 */
export class PlatformKeyStore {
  private readonly keys = new Map<string, Partial<Record<KeySlot, string>>>();

  replaceAll(rows: { provider: string; slot: string; key: string }[]) {
    this.keys.clear();
    for (const r of rows) this.set(r.provider, r.slot as KeySlot, r.key);
  }

  set(provider: string, slot: KeySlot, key: string) {
    this.keys.set(provider, { ...this.keys.get(provider), [slot]: key });
  }

  remove(provider: string, slot: KeySlot) {
    const cur = { ...this.keys.get(provider) };
    delete cur[slot];
    this.keys.set(provider, cur);
  }

  get(provider: string, slot: KeySlot): string | undefined {
    return this.keys.get(provider)?.[slot];
  }

  /** La llave que el proveedor usa cuando nadie le pasa una: la principal y, si falta, la de respaldo. */
  first(provider: string): string | undefined {
    return this.get(provider, 'PRIMARY') ?? this.get(provider, 'BACKUP');
  }
}

export const platformKeyStore = new PlatformKeyStore();
