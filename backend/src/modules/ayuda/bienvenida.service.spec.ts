import { describe, expect, it, vi } from 'vitest';
import { BienvenidaService } from './bienvenida.service.js';

type Fila = { id: string; bienvenidaVistaAt: Date | null; tourVistoAt?: Date | null };

function build(inicial: Fila[]) {
  const filas = inicial.map((f) => ({ ...f }));
  const prisma = {
    user: {
      updateMany: vi.fn(async ({ where, data }) => {
        let count = 0;
        for (const f of filas) {
          const cumple = (campo: 'bienvenidaVistaAt' | 'tourVistoAt') => !(campo in where) || (where[campo] === null ? (f[campo] ?? null) === null : true);
          if (f.id === where.id && cumple('bienvenidaVistaAt') && cumple('tourVistoAt')) {
            Object.assign(f, data);
            count++;
          }
        }
        return { count };
      }),
    },
  };
  return { service: new BienvenidaService(prisma as never), filas, prisma };
}

describe('BienvenidaService (C1)', () => {
  it('marca la bienvenida como vista solo para la persona que la cierra', async () => {
    const { service, filas } = build([
      { id: 'u1', bienvenidaVistaAt: null },
      { id: 'u2', bienvenidaVistaAt: null },
    ]);
    expect(await service.marcarVista('u1')).toEqual({ vista: true });
    expect(filas.find((f) => f.id === 'u1')!.bienvenidaVistaAt).toBeInstanceOf(Date);
    // Otra persona (de otra cuenta o de la misma) no se toca: regla 7.
    expect(filas.find((f) => f.id === 'u2')!.bienvenidaVistaAt).toBeNull();
  });

  it('marcarla de nuevo no cambia la fecha de la primera vez', async () => {
    const primera = new Date('2026-12-01T10:00:00Z');
    const { service, filas } = build([{ id: 'u1', bienvenidaVistaAt: primera }]);
    expect(await service.marcarVista('u1')).toEqual({ vista: true });
    expect(filas[0]!.bienvenidaVistaAt).toEqual(primera);
  });

  it('una persona que no existe no rompe nada ni toca a otra', async () => {
    const { service, filas } = build([{ id: 'u1', bienvenidaVistaAt: null }]);
    await service.marcarVista('otro');
    expect(filas[0]!.bienvenidaVistaAt).toBeNull();
  });

  describe('tour (C4)', () => {
    it('anota el tour como hecho solo para la persona que lo termina o lo salta', async () => {
      const { service, filas } = build([
        { id: 'u1', bienvenidaVistaAt: null, tourVistoAt: null },
        { id: 'u2', bienvenidaVistaAt: null, tourVistoAt: null },
      ]);
      expect(await service.marcarTourVisto('u1')).toEqual({ visto: true });
      expect(filas.find((f) => f.id === 'u1')!.tourVistoAt).toBeInstanceOf(Date);
      // Otra persona (de otra cuenta o de la misma) no se toca: regla 7.
      expect(filas.find((f) => f.id === 'u2')!.tourVistoAt).toBeNull();
    });

    it('repetirlo no mueve la fecha de la primera vez', async () => {
      const primera = new Date('2026-12-01T10:00:00Z');
      const { service, filas } = build([{ id: 'u1', bienvenidaVistaAt: null, tourVistoAt: primera }]);
      expect(await service.marcarTourVisto('u1')).toEqual({ visto: true });
      expect(filas[0]!.tourVistoAt).toEqual(primera);
    });
  });
});
