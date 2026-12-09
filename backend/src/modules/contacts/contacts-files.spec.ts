import { describe, expect, it } from 'vitest';
import { readImportFile } from '../broadcasts/import-reader.js';
import { buildCsv, buildXlsx, cleanEmail, columnName, neutralizarFormula, splitTagNames, suggestMapping } from './contacts-files.js';

describe('neutralizarFormula', () => {
  it('protege lo que Excel evaluaría como fórmula', () => {
    expect(neutralizarFormula('=SUMA(A1:A2)')).toBe("'=SUMA(A1:A2)");
    expect(neutralizarFormula('@cmd')).toBe("'@cmd");
    expect(neutralizarFormula('-2+3+cmd|x')).toBe("'-2+3+cmd|x");
    expect(neutralizarFormula('+HYPERLINK("http://x")')).toBe("'+HYPERLINK(\"http://x\")");
  });
  it('deja tal cual un teléfono o un texto normal', () => {
    expect(neutralizarFormula('+57 318 508 3892')).toBe('+57 318 508 3892');
    expect(neutralizarFormula('María Fernanda')).toBe('María Fernanda');
    expect(neutralizarFormula('')).toBe('');
  });
});

describe('buildCsv', () => {
  it('lleva BOM, separa con punto y coma y escapa comillas, separadores y saltos de línea', () => {
    const csv = buildCsv(['Nombre', 'Nota'], [['Ana; "la jefa"', 'línea 1\nlínea 2']]).toString('utf8');
    expect(csv.startsWith('﻿')).toBe(true);
    expect(csv).toBe('﻿Nombre;Nota\r\n"Ana; ""la jefa""";"línea 1\nlínea 2"\r\n');
  });
  it('neutraliza fórmulas en las celdas', () => {
    expect(buildCsv(['A'], [['=1+1']]).toString('utf8')).toContain("'=1+1");
  });
});

describe('buildXlsx', () => {
  it('genera un archivo que el lector del proyecto entiende, con tildes, símbolos XML y el «+» del teléfono', async () => {
    const headers = ['Nombre', 'Teléfono', 'Etiquetas'];
    const rows = [
      ['Ana & <Co>', '+57 318 508 3892', 'VIP, Interesado'],
      ['José Ñandú', '300 123 4567', ''],
      ['=1+1', '', 'x'],
    ];
    const read = await readImportFile(buildXlsx(headers, rows));
    expect(read.kind).toBe('xlsx');
    expect(read.columns).toEqual(headers);
    expect(read.rows).toEqual(rows);
  });
  it('soporta una lista vacía (solo los títulos)', async () => {
    await expect(readImportFile(buildXlsx(['A', 'B'], []))).rejects.toMatchObject({ code: 'FILE_NO_DATA' });
  });
  it('quita caracteres de control que romperían el XML', async () => {
    const read = await readImportFile(buildXlsx(['A'], [['a\u0001b']]));
    expect(read.rows[0][0]).toBe('ab');
  });
});

describe('columnName', () => {
  it('numera como Excel', () => {
    expect([0, 25, 26, 27, 51, 52, 701, 702].map(columnName)).toEqual(['A', 'Z', 'AA', 'AB', 'AZ', 'BA', 'ZZ', 'AAA']);
  });
});

describe('suggestMapping', () => {
  it('reconoce títulos en español e inglés y no repite columnas', () => {
    const m = suggestMapping(['Cliente', 'Celular', 'E-mail', 'Ciudad', 'Etiquetas'], 1);
    expect(m).toEqual({ phone: 1, name: 0, email: 2, city: 3, tags: 4 });
  });
  it('deja en blanco lo que no reconoce', () => {
    expect(suggestMapping(['Col 1', 'Col 2'], null)).toEqual({ phone: null, name: null, email: null, city: null, tags: null });
  });
});

describe('splitTagNames', () => {
  it('separa por coma, punto y coma o barra; sin vacíos ni repetidos', () => {
    expect(splitTagNames(' VIP; Interesado , vip | Frío ')).toEqual(['VIP', 'Interesado', 'Frío']);
  });
  it('acota cantidad y largo', () => {
    expect(splitTagNames('a,b,c,d,e,f,g')).toHaveLength(5);
    expect(splitTagNames('x'.repeat(80))[0]).toHaveLength(50);
    expect(splitTagNames(undefined)).toEqual([]);
  });
});

describe('cleanEmail', () => {
  it('normaliza los válidos y descarta los demás', () => {
    expect(cleanEmail('  Ana@Correo.CO ')).toBe('ana@correo.co');
    expect(cleanEmail('no es correo')).toBeNull();
    expect(cleanEmail('a@b')).toBeNull();
    expect(cleanEmail(undefined)).toBeNull();
  });
});
