import { describe, expect, it, vi } from 'vitest';
import { ContactsExportProgressService } from './contacts-export-progress.service.js';

describe('avance en vivo de la exportación', () => {
  it('cuenta los contactos y deja las líneas más nuevas primero', () => {
    const s = new ContactsExportProgressService();
    s.iniciar('a1', 'exp-12345678', 3);
    s.chat('a1', 'exp-12345678', 'Juan Pérez', 37, 1);
    s.archivo('a1', 'exp-12345678', 'foto.jpg', 'Juan-300/imagenes');
    s.chat('a1', 'exp-12345678', 'Víctor Ríos', 1, 2);
    const a = s.leer('a1', 'exp-12345678')!;
    expect(a.total).toBe(3);
    expect(a.hechos).toBe(2);
    expect(a.terminado).toBe(false);
    expect(a.recientes.map((l) => l.texto)).toEqual(['Víctor Ríos', 'foto.jpg', 'Juan Pérez']);
    expect(a.recientes[0].detalle).toBe('1 mensaje');
    expect(a.recientes[2].detalle).toBe('37 mensajes');
  });

  it('solo guarda las últimas 8 líneas y al terminar marca todo hecho', () => {
    const s = new ContactsExportProgressService();
    s.iniciar('a1', 'exp-12345678', 20);
    for (let i = 0; i < 12; i++) s.archivo('a1', 'exp-12345678', `f${i}.jpg`, 'c/imagenes');
    expect(s.leer('a1', 'exp-12345678')!.recientes).toHaveLength(8);
    s.terminar('a1', 'exp-12345678');
    expect(s.leer('a1', 'exp-12345678')).toMatchObject({ hechos: 20, terminado: true });
  });

  it('una cuenta no ve el avance de otra', () => {
    const s = new ContactsExportProgressService();
    s.iniciar('a1', 'exp-12345678', 2);
    expect(s.leer('a2', 'exp-12345678')).toBeNull();
  });

  it('descarta el avance que lleva más de 15 minutos sin tocarse', () => {
    vi.useFakeTimers();
    try {
      const s = new ContactsExportProgressService();
      s.iniciar('a1', 'viejo-12345678', 1);
      vi.advanceTimersByTime(16 * 60_000);
      s.iniciar('a1', 'nuevo-12345678', 1); // al iniciar otro se limpia lo viejo
      expect(s.leer('a1', 'viejo-12345678')).toBeNull();
      expect(s.leer('a1', 'nuevo-12345678')).not.toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});
