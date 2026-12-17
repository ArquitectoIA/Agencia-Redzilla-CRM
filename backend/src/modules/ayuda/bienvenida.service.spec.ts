import { describe, expect, it, vi } from 'vitest';
import { BienvenidaService } from './bienvenida.service.js';

type Fila = { id: string; bienvenidaVistaAt: Date | null };

function build(inicial: Fila[]) {
  const filas = inicial.map((f) => ({ ...f }));
  const prisma = {
    user: {
      updateMany: vi.fn(async ({ where, data }) => {
        let count = 0;
        for (const f of filas) {
          if (f.id === where.id && (where.bienvenidaVistaAt === null ? f.bienvenidaVistaAt === null : true)) {
            f.bienvenidaVistaAt = data.bienvenidaVistaAt;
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
});
