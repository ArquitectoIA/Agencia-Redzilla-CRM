import { COLUMN_TITLE_MAX, IMPORT_ROWS_TTL_DAYS, IMPORT_STORED_MAX_CHARS, ImportsService, MAX_PENDING_IMPORTS_PER_USER, UNCONFIRMED_IMPORT_TTL_HOURS, assertStorable, capTitles, importTagName } from './imports.service.js';
import { TenantContext } from '../../common/context/tenant-context.js';

describe('capTitles', () => {
  it('recorta a 120 caracteres y los que quedan iguales llevan « (2)», « (3)»…', () => {
    const titles = capTitles(Array.from({ length: 4 }, () => 'x'.repeat(1000)));
    expect(titles.every((t) => t.length <= COLUMN_TITLE_MAX)).toBe(true);
    expect(new Set(titles).size).toBe(4);
    expect(titles[1].endsWith(' (2)')).toBe(true);
    expect(titles[3].endsWith(' (4)')).toBe(true);
  });

  it('no parte un emoji ni cambia los títulos cortos', () => {
    expect(capTitles(['Teléfono', 'Nombre'])).toEqual(['Teléfono', 'Nombre']);
    const [t] = capTitles(['😀'.repeat(200)]);
    expect(Array.from(t)).toHaveLength(120);
  });

  it('un título que choca con uno generado también se vuelve a distinguir', () => {
    const titles = capTitles(['a'.repeat(200), 'a'.repeat(200), `${'a'.repeat(116)} (2)`]);
    expect(new Set(titles).size).toBe(3);
  });
});

describe('assertStorable', () => {
  it('una carga normal pasa', () => {
    expect(() => assertStorable(['a', 'b'], [['1', '2'], ['3', '4']])).not.toThrow();
  });

  it('200 columnas × 5 000 filas de 1 000 caracteres (lo que un .xlsx pequeño puede esconder) se rechaza con código y mensaje en español', () => {
    const value = 'x'.repeat(1000); // la misma cadena en todas las celdas: no ocupa memoria de más
    const row = Array.from({ length: 200 }, () => value);
    const rows = Array.from({ length: 5000 }, () => row);
    expect(() => assertStorable(['t'], rows)).toThrowError(expect.objectContaining({ response: expect.objectContaining({ code: 'IMPORT_TOO_MUCH_CONTENT', message: expect.stringContaining('demasiado contenido') }) }));
  });

  it('justo por debajo del tope pasa', () => {
    const rows = [['x'.repeat(IMPORT_STORED_MAX_CHARS - 100)]];
    expect(() => assertStorable([], rows)).not.toThrow();
  });
});

describe('importTagName', () => {
  it('es el mismo para la misma carga y distinto entre cargas del mismo archivo', () => {
    const a = { id: 'cmabcdefghij12345', fileName: 'clientes.csv', createdAt: new Date('2026-12-05T10:00:00Z') };
    expect(importTagName(a)).toBe(importTagName({ ...a }));
    expect(importTagName(a)).toBe('Carga clientes 2026-12-05 #12345');
    expect(importTagName({ ...a, id: 'otra-carga-67890' })).not.toBe(importTagName(a));
  });
});

describe('valores de contrato de la carga (con literales)', () => {
  it('título de columna 120, 20 sin confirmar por persona, 20 MB guardados, filas a 30 días y cargas abandonadas a 24 horas', () => {
    expect(COLUMN_TITLE_MAX).toBe(120);
    expect(MAX_PENDING_IMPORTS_PER_USER).toBe(20);
    expect(IMPORT_STORED_MAX_CHARS).toBe(20 * 1024 * 1024);
    expect(IMPORT_ROWS_TTL_DAYS).toBe(30);
    expect(UNCONFIRMED_IMPORT_TTL_HOURS).toBe(24);
  });

  it('un título de 120 caracteres se queda igual y uno de 121 se recorta a 120', () => {
    expect(capTitles(['t'.repeat(120)])[0]).toHaveLength(120);
    expect(capTitles(['t'.repeat(121)])[0]).toBe('t'.repeat(120));
  });

  it('con 19 cargas sin confirmar todavía se puede subir otra; con 20, no (429 IMPORT_TOO_MANY_PENDING con el texto de «se liberan solos en un día»)', async () => {
    const run = (pending: number) => {
      const prisma = { contactImport: { count: vi.fn(async () => pending) } };
      const service = new ImportsService(prisma as never, {} as never, {} as never, {} as never);
      return TenantContext.run({ userId: 'u1', accountId: 'acc-1', role: 'MANAGER', isPlatformAdmin: false }, () => service.assertRoomForNew());
    };
    await expect(run(19)).resolves.toBeUndefined();
    await expect(run(20)).rejects.toMatchObject({ status: 429, response: { code: 'IMPORT_TOO_MANY_PENDING', message: 'Tienes muchos archivos subidos sin terminar. Se liberan solos en un día; si necesitas subir ya, avisa a soporte.' } });
  });
});
