import { crc32, deflateRawSync } from 'node:zlib';
import { IMPORT_LIMITS, ImportReadError, readImportFile } from './import-reader.js';

/**
 * El lector de archivos de la carga de contactos (T15, M13, M14, M17, R23). Todos los archivos se fabrican aquí,
 * incluidos los maliciosos: nada se descarga ni se abre de fuera.
 */

// ---------- ayudantes: fabrican un .zip / .xlsx a mano ----------

interface ZipEntry {
  name: string;
  data: Buffer;
  /** Para mentir en la cabecera (bomba): tamaño que dice tener al descomprimir. */
  declaredSize?: number;
  /** Datos ya comprimidos (si no, se comprimen `data`). */
  compressed?: Buffer;
  stored?: boolean;
}

function zip(entries: ZipEntry[]): Buffer {
  const locals: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  for (const e of entries) {
    const name = Buffer.from(e.name);
    const body = e.compressed ?? (e.stored ? e.data : deflateRawSync(e.data));
    const method = e.stored ? 0 : 8;
    const size = e.declaredSize ?? e.data.length;
    const crc = e.compressed ? 0 : crc32(e.data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(method, 8);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(body.length, 18);
    local.writeUInt32LE(size, 22);
    local.writeUInt16LE(name.length, 26);
    locals.push(local, name, body);
    const cd = Buffer.alloc(46);
    cd.writeUInt32LE(0x02014b50, 0);
    cd.writeUInt16LE(20, 4);
    cd.writeUInt16LE(20, 6);
    cd.writeUInt16LE(method, 10);
    cd.writeUInt32LE(crc, 16);
    cd.writeUInt32LE(body.length, 20);
    cd.writeUInt32LE(size, 24);
    cd.writeUInt16LE(name.length, 28);
    cd.writeUInt32LE(offset, 42);
    central.push(cd, name);
    offset += 30 + name.length + body.length;
  }
  const cdBuf = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(cdBuf.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cdBuf, end]);
}

const NS = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"';
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const colName = (i: number) => String.fromCharCode(65 + i);

type Cell = string | number | boolean | null | { raw: string };

/** Hoja con celdas en línea (`inlineStr`) o, si `shared`, con cadenas compartidas. */
function sheetXml(rows: Cell[][], shared?: string[]): string {
  const body = rows
    .map((row, r) => {
      const cells = row
        .map((c, i) => {
          const ref = `${colName(i)}${r + 1}`;
          if (c === null) return '';
          if (typeof c === 'object') return c.raw.replace('{ref}', ref);
          if (typeof c === 'number') return `<c r="${ref}"><v>${c}</v></c>`;
          if (typeof c === 'boolean') return `<c r="${ref}" t="b"><v>${c ? 1 : 0}</v></c>`;
          if (shared) {
            shared.push(c);
            return `<c r="${ref}" t="s"><v>${shared.length - 1}</v></c>`;
          }
          return `<c r="${ref}" t="inlineStr"><is><t>${esc(c)}</t></is></c>`;
        })
        .join('');
      return `<row r="${r + 1}">${cells}</row>`;
    })
    .join('');
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet ${NS}><sheetData>${body}</sheetData></worksheet>`;
}

interface XlsxOptions {
  sheets?: { name: string; rows: Cell[][]; state?: string }[];
  useShared?: boolean;
  styles?: string;
  workbookPr?: string;
  extra?: ZipEntry[];
  sheetXmlOverride?: string;
  /** Guarda la hoja sin comprimir (así la lectura no cede el turno por culpa del descompresor). */
  storeSheet?: boolean;
}

function xlsx(rowsOrOpts: Cell[][] | XlsxOptions): Buffer {
  const o: XlsxOptions = Array.isArray(rowsOrOpts) ? { sheets: [{ name: 'Hoja1', rows: rowsOrOpts }] } : rowsOrOpts;
  const sheets = o.sheets ?? [{ name: 'Hoja1', rows: [] }];
  const shared: string[] = [];
  const sheetFiles = sheets.map((s, i) => ({ name: `xl/worksheets/sheet${i + 1}.xml`, data: Buffer.from(o.sheetXmlOverride ?? sheetXml(s.rows, o.useShared ? shared : undefined)), stored: o.storeSheet }));
  const wb = `<?xml version="1.0"?><workbook ${NS} xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">${o.workbookPr ?? ''}<sheets>${sheets
    .map((s, i) => `<sheet name="${s.name}" sheetId="${i + 1}"${s.state ? ` state="${s.state}"` : ''} r:id="rId${i + 1}"/>`)
    .join('')}</sheets></workbook>`;
  const rels = `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets
    .map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`)
    .join('')}</Relationships>`;
  const entries: ZipEntry[] = [
    { name: '[Content_Types].xml', data: Buffer.from('<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>') },
    { name: 'xl/workbook.xml', data: Buffer.from(wb) },
    { name: 'xl/_rels/workbook.xml.rels', data: Buffer.from(rels) },
    ...sheetFiles,
  ];
  if (o.useShared) entries.push({ name: 'xl/sharedStrings.xml', data: Buffer.from(`<?xml version="1.0"?><sst ${NS}>${shared.map((s) => `<si><t>${esc(s)}</t></si>`).join('')}</sst>`) });
  if (o.styles) entries.push({ name: 'xl/styles.xml', data: Buffer.from(o.styles) });
  return zip([...entries, ...(o.extra ?? [])]);
}

const csv = (text: string | Buffer) => (typeof text === 'string' ? Buffer.from(text, 'utf8') : text);

async function failure(bytes: Uint8Array, probe?: Parameters<typeof readImportFile>[1]): Promise<ImportReadError> {
  try {
    await readImportFile(bytes, probe);
  } catch (e) {
    expect(e).toBeInstanceOf(ImportReadError);
    return e as ImportReadError;
  }
  throw new Error('Se esperaba que el lector rechazara el archivo');
}

const PEOPLE: Cell[][] = [
  ['Nombre', 'Teléfono', 'Saldo'],
  ['Ana', '573001112222', '120.000'],
  ['Luis', '573003334444', '0'],
];

// ---------- lectura buena ----------

describe('readImportFile · .xlsx', () => {
  it('devuelve columnas, filas como texto, muestra y la columna de teléfono sugerida', async () => {
    const r = await readImportFile(xlsx(PEOPLE));
    expect(r.kind).toBe('xlsx');
    expect(r.columns).toEqual(['Nombre', 'Teléfono', 'Saldo']);
    expect(r.rows).toEqual([
      ['Ana', '573001112222', '120.000'],
      ['Luis', '573003334444', '0'],
    ]);
    expect(r.sample).toEqual(r.rows);
    expect(r.suggestedPhoneColumn).toBe(1);
  });

  it('la muestra son las primeras 5 filas', async () => {
    const rows: Cell[][] = [['Nombre', 'Teléfono'], ...Array.from({ length: 9 }, (_, i) => [`P${i}`, `57300000000${i}`])];
    const r = await readImportFile(xlsx(rows));
    expect(r.rows).toHaveLength(9);
    expect(r.sample).toHaveLength(5);
    expect(r.sample[4]![0]).toBe('P4');
  });

  it('lee cadenas compartidas (sharedStrings) y celdas en línea', async () => {
    const shared = await readImportFile(xlsx({ sheets: [{ name: 'H', rows: PEOPLE }], useShared: true }));
    const inline = await readImportFile(xlsx(PEOPLE));
    expect(shared.columns).toEqual(inline.columns);
    expect(shared.rows).toEqual(inline.rows);
  });

  it('une el texto con formato (varios fragmentos) y no incluye la fonética', async () => {
    const rich = {
      raw: '<c r="{ref}" t="inlineStr"><is><r><t>Ma</t></r><r><t>ría</t></r><rPh><t>ruido</t></rPh></is></c>',
    };
    const r = await readImportFile(xlsx([['Nombre', 'Teléfono'], [rich, '573001112222']]));
    expect(r.rows[0]![0]).toBe('María');
  });

  it('decodifica las entidades normales (&amp; &lt; &#233; &#xE9;)', async () => {
    const cell = { raw: '<c r="{ref}" t="inlineStr"><is><t>A &amp; B &lt;C&gt; &#233; &#xE9;</t></is></c>' };
    const r = await readImportFile(xlsx([['Nombre', 'Teléfono'], [cell, '573001112222']]));
    expect(r.rows[0]![0]).toBe('A & B <C> é é');
  });

  it('una celda vacía a mitad de fila deja un texto vacío en su sitio', async () => {
    const r = await readImportFile(xlsx([['Nombre', 'Teléfono', 'Saldo'], ['Ana', null, '5']]));
    expect(r.rows[0]).toEqual(['Ana', '', '5']);
  });

  it('respeta la posición de la celda aunque falten celdas al principio de la fila', async () => {
    const sheet = `<worksheet ${NS}><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>Nombre</t></is></c><c r="B1" t="inlineStr"><is><t>Teléfono</t></is></c><c r="C1" t="inlineStr"><is><t>Saldo</t></is></c></row><row r="2"><c r="C2" t="inlineStr"><is><t>9</t></is></c></row></sheetData></worksheet>`;
    const r = await readImportFile(xlsx({ sheets: [{ name: 'H', rows: [] }], sheetXmlOverride: sheet }));
    expect(r.rows[0]).toEqual(['', '', '9']);
  });

  it('ignora las filas totalmente vacías', async () => {
    const r = await readImportFile(xlsx([['Nombre', 'Teléfono'], [null, null], ['Ana', '573001112222'], []]));
    expect(r.rows).toEqual([['Ana', '573001112222']]);
  });

  it('solo lee la primera hoja visible y lo dice: las demás se ignoran', async () => {
    const r = await readImportFile(
      xlsx({
        sheets: [
          { name: 'Oculta', rows: [['X', 'Y'], ['no', 'no']], state: 'hidden' },
          { name: 'Buena', rows: PEOPLE },
          { name: 'Otra', rows: [['Z'], ['no']] },
        ],
      }),
    );
    expect(r.columns).toEqual(['Nombre', 'Teléfono', 'Saldo']);
    expect(r.rows).toHaveLength(2);
  });

  it('si todas las hojas están ocultas, lo rechaza con un código estable', async () => {
    const e = await failure(xlsx({ sheets: [{ name: 'H', rows: PEOPLE, state: 'hidden' }] }));
    expect(e.code).toBe('FILE_NO_DATA');
  });

  it('títulos vacíos y repetidos reciben un nombre único', async () => {
    const r = await readImportFile(xlsx([['Nombre', '', 'Nombre', 'Teléfono'], ['Ana', 'x', 'Ana2', '573001112222']]));
    expect(r.columns).toEqual(['Nombre', 'Columna 2', 'Nombre (2)', 'Teléfono']);
    expect(r.suggestedPhoneColumn).toBe(3);
  });

  it('salta filas vacías antes de los títulos', async () => {
    const r = await readImportFile(xlsx([[null], PEOPLE[0]!, PEOPLE[1]!]));
    expect(r.columns[0]).toBe('Nombre');
    expect(r.rows).toHaveLength(1);
  });

  it('solo títulos y ninguna fila de datos: se rechaza', async () => {
    expect((await failure(xlsx([PEOPLE[0]!]))).code).toBe('FILE_NO_DATA');
  });
});

describe('readImportFile · todo se lee como texto', () => {
  it('una celda «=…» sale como texto y nunca se evalúa (cadena compartida y en línea)', async () => {
    const evil = '=HYPERLINK("http://x","a")+1';
    for (const useShared of [false, true]) {
      const r = await readImportFile(xlsx({ sheets: [{ name: 'H', rows: [['Nombre', 'Teléfono'], [evil, '=1+1']] }], useShared }));
      expect(r.rows[0]).toEqual([evil, '=1+1']);
    }
  });

  it('una celda con fórmula entrega el valor guardado, no la fórmula', async () => {
    const formula = { raw: '<c r="{ref}"><f>SUM(1,2)</f><v>3</v></c>' };
    const r = await readImportFile(xlsx([['Nombre', 'Total'], ['Ana', formula]]));
    expect(r.rows[0]).toEqual(['Ana', '3']);
  });

  it('un teléfono guardado como número conserva todos los dígitos', async () => {
    const r = await readImportFile(xlsx([['Nombre', 'Teléfono'], ['Ana', 573001112222], ['Luis', 3001112222]]));
    expect(r.rows.map((x) => x[1])).toEqual(['573001112222', '3001112222']);
  });

  it('un número en notación científica se escribe con todos sus dígitos', async () => {
    const sci = (v: string) => ({ raw: `<c r="{ref}"><v>${v}</v></c>` });
    const r = await readImportFile(xlsx([['Nombre', 'Teléfono'], ['a', sci('5.73001112222E+11')], ['b', sci('1.5E-3')], ['c', sci('-2.5E+2')], ['d', sci('1.2345678901234567E+19')]]));
    expect(r.rows.map((x) => x[1])).toEqual(['573001112222', '0.0015', '-250', '12345678901234567000']);
  });

  it('las fechas con formato de fecha salen como DD/MM/AAAA (y con hora si la tienen)', async () => {
    const styles = `<styleSheet ${NS}><numFmts count="1"><numFmt numFmtId="164" formatCode="dd/mm/yyyy\\ hh:mm"/></numFmts><cellXfs count="3"><xf numFmtId="0"/><xf numFmtId="14"/><xf numFmtId="164"/></cellXfs></styleSheet>`;
    const date = (v: number, s: number) => ({ raw: `<c r="{ref}" s="${s}"><v>${v}</v></c>` });
    const r = await readImportFile(xlsx({ sheets: [{ name: 'H', rows: [['Nombre', 'Fecha'], ['a', date(45000, 1)], ['b', date(45000.5, 2)], ['c', date(45000, 0)]] }], styles }));
    expect(r.rows.map((x) => x[1])).toEqual(['15/03/2023', '15/03/2023 12:00', '45000']);
  });

  it('respeta el sistema de fechas 1904', async () => {
    const styles = `<styleSheet ${NS}><cellXfs count="1"><xf numFmtId="14"/></cellXfs></styleSheet>`;
    const r = await readImportFile(xlsx({ sheets: [{ name: 'H', rows: [['N', 'F'], ['a', { raw: '<c r="{ref}" s="0"><v>1</v></c>' }]] }], styles, workbookPr: '<workbookPr date1904="1"/>' }));
    expect(r.rows[0]![1]).toBe('02/01/1904');
  });

  it('booleanos y errores salen como texto', async () => {
    const err = { raw: '<c r="{ref}" t="e"><v>#DIV/0!</v></c>' };
    const r = await readImportFile(xlsx([['A', 'B', 'C'], [true, false, err]]));
    expect(r.rows[0]).toEqual(['TRUE', 'FALSE', '#DIV/0!']);
  });
});

describe('readImportFile · limpieza de valores', () => {
  it('quita los caracteres de control, los de dirección de texto y los invisibles', async () => {
    const dirty = 'A\u0000n\u0007a‮​\u007F\u0085 B﻿';
    const r = await readImportFile(xlsx({ sheets: [{ name: 'H', rows: [['Nombre', 'Teléfono'], ['x', '573001112222']] }], sheetXmlOverride: `<worksheet ${NS}><sheetData><row><c t="inlineStr"><is><t>Nombre</t></is></c><c t="inlineStr"><is><t>Teléfono</t></is></c></row><row><c t="inlineStr"><is><t>${dirty.replaceAll('\u0000', '_x0000_')}</t></is></c><c t="inlineStr"><is><t>1</t></is></c></row></sheetData></worksheet>` }));
    expect(r.rows[0]![0]).toBe('Ana B');
  });

  it('los saltos de línea y tabulaciones dentro de una celda pasan a un espacio y se recorta', async () => {
    const r = await readImportFile(csv('Nombre,Teléfono\n"  Ana\nMaría\tR  ",573001112222\n'));
    expect(r.rows[0]![0]).toBe('Ana María R');
  });
});

// ---------- CSV ----------

describe('readImportFile · .csv', () => {
  it('separa por coma, con comillas, comillas dobles y saltos de línea dentro de comillas', async () => {
    const r = await readImportFile(csv('Nombre,Teléfono,Nota\r\n"Pérez, Ana",573001112222,"dijo ""hola""\nadiós"\r\nLuis,573003334444,\r\n'));
    expect(r.kind).toBe('csv');
    expect(r.columns).toEqual(['Nombre', 'Teléfono', 'Nota']);
    expect(r.rows).toEqual([
      ['Pérez, Ana', '573001112222', 'dijo "hola" adiós'],
      ['Luis', '573003334444', ''],
    ]);
    expect(r.suggestedPhoneColumn).toBe(1);
  });

  it('separa por punto y coma (Excel en español)', async () => {
    const r = await readImportFile(csv('Nombre;Teléfono;Saldo\nAna;573001112222;1,5\n'));
    expect(r.columns).toEqual(['Nombre', 'Teléfono', 'Saldo']);
    expect(r.rows[0]).toEqual(['Ana', '573001112222', '1,5']);
  });

  it('quita la marca BOM de UTF-8', async () => {
    const r = await readImportFile(csv(Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from('Nombre,Teléfono\nAna,573001112222\n')])));
    expect(r.columns[0]).toBe('Nombre');
  });

  it('un CSV en Latin-1 / Windows-1252 (Excel en español) se lee como tal', async () => {
    const latin = Buffer.from([...Buffer.from('Nombre;Tel'), 0xe9, ...Buffer.from('fono\nMu'), 0xf1, ...Buffer.from('oz;573001112222\n')]);
    const r = await readImportFile(latin);
    expect(r.columns).toEqual(['Nombre', 'Teléfono']);
    expect(r.rows[0]![0]).toBe('Muñoz');
  });

  it('una celda «=…» sale como texto', async () => {
    const r = await readImportFile(csv('Nombre,Teléfono\n=cmd|\' /C calc\'!A0,573001112222\n'));
    expect(r.rows[0]![0]).toBe("=cmd|' /C calc'!A0");
  });

  it('completa las filas cortas y recorta las largas al número de columnas', async () => {
    const r = await readImportFile(csv('A,B,C\n1\n1,2,3,4\n'));
    expect(r.rows).toEqual([
      ['1', '', ''],
      ['1', '2', '3'],
    ]);
  });

  it('ignora las líneas vacías', async () => {
    const r = await readImportFile(csv('Nombre,Teléfono\n\nAna,573001112222\n,\n'));
    expect(r.rows).toEqual([['Ana', '573001112222']]);
  });

  it('CSV con comillas sin cerrar: lo que queda es un solo valor, sin romperse', async () => {
    const r = await readImportFile(csv('Nombre,Teléfono\n"Ana,573001112222\n'));
    expect(r.rows).toHaveLength(1);
  });

  it('un archivo vacío o solo de espacios se rechaza', async () => {
    expect((await failure(Buffer.alloc(0))).code).toBe('FILE_EMPTY');
    expect((await failure(csv('  \n\n'))).code).toBe('FILE_NO_DATA');
  });
});

// ---------- columna de teléfono sugerida ----------

describe('columna de teléfono sugerida', () => {
  const header = async (titles: string[]) => (await readImportFile(csv(`${titles.join(',')}\n${titles.map(() => 'abc').join(',')}\n`))).suggestedPhoneColumn;

  it.each(['Teléfono', 'telefono', 'TELÉFONO MÓVIL', 'Celular', 'Móvil', 'WhatsApp', 'Phone', 'Cel.', 'Número de celular'])('por el título «%s»', async (t) => {
    expect(await header(['Nombre', t])).toBe(1);
  });

  it('si ningún título lo dice, la columna cuyos valores parecen teléfonos', async () => {
    const r = await readImportFile(csv('Nombre,Dato,Otro\nAna,+57 300 111 2222,x\nLuis,(601) 333-4444,y\nSol,3005556666,z\n'));
    expect(r.suggestedPhoneColumn).toBe(1);
  });

  it('si no hay ninguna pista, devuelve null', async () => {
    const r = await readImportFile(csv('Nombre,Ciudad\nAna,Cali\nLuis,Bogotá\n'));
    expect(r.suggestedPhoneColumn).toBeNull();
  });
});

// ---------- topes ----------

describe('topes de filas y de tamaño', () => {
  const rowsOf = (n: number): Cell[][] => [['Nombre', 'Teléfono'], ...Array.from({ length: n }, (_, i) => [`P${i}`, `573${String(i).padStart(9, '0')}`])];

  it('5 000 filas de datos pasan y 5 001 se rechazan (.xlsx)', async () => {
    expect((await readImportFile(xlsx(rowsOf(IMPORT_LIMITS.maxRows)))).rows).toHaveLength(5000);
    expect((await failure(xlsx(rowsOf(IMPORT_LIMITS.maxRows + 1)))).code).toBe('FILE_TOO_MANY_ROWS');
  });

  it('5 000 filas de datos pasan y 5 001 se rechazan (.csv)', async () => {
    const text = (n: number) => rowsOf(n).map((r) => r.map(String).join(',')).join('\n');
    expect((await readImportFile(csv(text(5000)))).rows).toHaveLength(5000);
    expect((await failure(csv(text(5001)))).code).toBe('FILE_TOO_MANY_ROWS');
  });

  it('5 MB justos pasan el tope de tamaño y 5 MB + 1 byte se rechazan', async () => {
    const head = 'Nombre,Teléfono\nAna,573001112222\n';
    const at = Buffer.from(head + 'x'.repeat(IMPORT_LIMITS.maxBytes - Buffer.byteLength(head)));
    expect(at.length).toBe(5 * 1024 * 1024);
    const ok = await readImportFile(at);
    expect(ok.rows).toHaveLength(2);
    const over = await failure(Buffer.concat([at, Buffer.from('x')]));
    expect(over.code).toBe('FILE_TOO_LARGE');
  });

  it('demasiadas columnas se rechazan', async () => {
    const wide = Array.from({ length: IMPORT_LIMITS.maxColumns + 1 }, (_, i) => `c${i}`).join(',');
    expect((await failure(csv(`${wide}\n${wide}\n`))).code).toBe('FILE_TOO_MANY_COLUMNS');
  });
});

// ---------- tipo por contenido ----------

describe('el tipo se decide por el contenido, no por la extensión', () => {
  it('un PDF (aunque lo llamen .xlsx o .csv) se rechaza', async () => {
    const e = await failure(Buffer.from('%PDF-1.7\n1 0 obj\n<<>>\nendobj\n'));
    expect(e.code).toBe('FILE_TYPE_NOT_SUPPORTED');
    expect(e.message).toMatch(/\.xlsx|\.csv/);
  });

  it('un .zip cualquiera (aunque lo llamen .xlsx) se rechaza', async () => {
    const e = await failure(zip([{ name: 'hola.txt', data: Buffer.from('hola') }]));
    expect(e.code).toBe('FILE_TYPE_NOT_SUPPORTED');
  });

  it('un Excel antiguo (.xls) se rechaza y se explica cómo guardarlo', async () => {
    const e = await failure(Buffer.concat([Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]), Buffer.alloc(100, 1)]));
    expect(e.code).toBe('FILE_TYPE_NOT_SUPPORTED');
  });

  it('imágenes, ejecutables y gzip se rechazan por su firma', async () => {
    for (const sig of [[0x89, 0x50, 0x4e, 0x47], [0xff, 0xd8, 0xff, 0xe0], [0x47, 0x49, 0x46, 0x38, 0x39, 0x61], [0x1f, 0x8b, 0x08], [0x4d, 0x5a, 0x90, 0x00]]) {
      expect((await failure(Buffer.from([...sig, ...Buffer.from('Nombre,Teléfono\nAna,1\n')]))).code).toBe('FILE_TYPE_NOT_SUPPORTED');
    }
  });

  it('un archivo binario cualquiera (bytes nulos o de control) no se toma por CSV', async () => {
    const bin = Buffer.from(Array.from({ length: 4000 }, (_, i) => (i * 37 + 11) % 256));
    expect((await failure(bin)).code).toBe('FILE_TYPE_NOT_SUPPORTED');
    expect((await failure(Buffer.from('Nombre,Teléfono\n\u0000\u0001\u0002\n'))).code).toBe('FILE_TYPE_NOT_SUPPORTED');
  });

  it('un texto en UTF-16 (tiene bytes nulos) no se toma por CSV', async () => {
    expect((await failure(Buffer.from('﻿Nombre,Teléfono\nAna,1\n', 'utf16le'))).code).toBe('FILE_TYPE_NOT_SUPPORTED');
  });

  it('un .xlsx se reconoce por su contenido aunque no tenga extensión (el lector no recibe el nombre)', async () => {
    expect((await readImportFile(xlsx(PEOPLE))).kind).toBe('xlsx');
  });

  it('un .xlsx sin hoja o con la hoja rota se rechaza como dañado', async () => {
    const broken = zip([
      { name: '[Content_Types].xml', data: Buffer.from('<Types/>') },
      { name: 'xl/workbook.xml', data: Buffer.from('<workbook/>') },
    ]);
    expect((await failure(broken)).code).toBe('FILE_CORRUPT');
    const garbled = zip([{ name: '[Content_Types].xml', data: Buffer.from('<Types/>') }, { name: 'xl/workbook.xml', data: Buffer.from('x'), compressed: Buffer.from('no es deflate'), declaredSize: 10 }]);
    expect((await failure(garbled)).code).toBe('FILE_CORRUPT');
  });

  it('un .zip cortado por la mitad se rechaza sin romperse', async () => {
    const good = xlsx(PEOPLE);
    expect((await failure(good.subarray(0, good.length - 30))).code).toMatch(/^FILE_(CORRUPT|TYPE_NOT_SUPPORTED)$/);
  });
});

// ---------- seguridad del .xlsx ----------

describe('seguridad del .xlsx (R23)', () => {
  it('un XML con entidad externa se rechaza', async () => {
    const evil = `<?xml version="1.0"?><!DOCTYPE worksheet [<!ENTITY xxe SYSTEM "file:///etc/passwd">]><worksheet ${NS}><sheetData><row><c t="inlineStr"><is><t>&xxe;</t></is></c></row></sheetData></worksheet>`;
    const e = await failure(xlsx({ sheets: [{ name: 'H', rows: [] }], sheetXmlOverride: evil }));
    expect(e.code).toBe('FILE_UNSAFE');
  });

  it('un DTD (aunque no tenga entidades) se rechaza, también en las cadenas compartidas', async () => {
    const dtd = `<?xml version="1.0"?><!DOCTYPE sst><sst ${NS}><si><t>a</t></si></sst>`;
    const e = await failure(xlsx({ sheets: [{ name: 'H', rows: PEOPLE }], extra: [{ name: 'xl/sharedStrings.xml', data: Buffer.from(dtd) }] }));
    expect(e.code).toBe('FILE_UNSAFE');
  });

  it('la expansión de entidades («billion laughs») se rechaza y no se expande', async () => {
    const lol = `<?xml version="1.0"?><!DOCTYPE lolz [<!ENTITY a "aaaaaaaaaa"><!ENTITY b "&a;&a;&a;&a;&a;&a;&a;&a;&a;&a;">]><worksheet ${NS}><sheetData><row><c t="inlineStr"><is><t>&b;</t></is></c></row></sheetData></worksheet>`;
    expect((await failure(xlsx({ sheets: [{ name: 'H', rows: [] }], sheetXmlOverride: lol }))).code).toBe('FILE_UNSAFE');
  });

  it('una entidad no declarada se deja como texto literal, sin expandirla', async () => {
    const cell = { raw: '<c r="{ref}" t="inlineStr"><is><t>&foo;</t></is></c>' };
    const r = await readImportFile(xlsx([['Nombre', 'Teléfono'], [cell, '573001112222']]));
    expect(r.rows[0]![0]).toBe('&foo;');
  });

  it('demasiadas entradas en el .xlsx se rechazan sin leerlas', async () => {
    const many: ZipEntry[] = Array.from({ length: IMPORT_LIMITS.maxEntries + 1 }, (_, i) => ({ name: `relleno/${i}.txt`, data: Buffer.from('x'), stored: true }));
    const e = await failure(xlsx({ sheets: [{ name: 'H', rows: PEOPLE }], extra: many }));
    expect(e.code).toBe('FILE_TOO_MANY_ENTRIES');
  });

  it('el número de entradas justo en el tope pasa', async () => {
    const base = xlsx({ sheets: [{ name: 'H', rows: PEOPLE }] });
    const baseCount = 4; // [Content_Types], workbook, rels, hoja
    expect(base.length).toBeGreaterThan(0);
    const fill: ZipEntry[] = Array.from({ length: IMPORT_LIMITS.maxEntries - baseCount }, (_, i) => ({ name: `relleno/${i}.txt`, data: Buffer.from('x'), stored: true }));
    expect((await readImportFile(xlsx({ sheets: [{ name: 'H', rows: PEOPLE }], extra: fill }))).rows).toHaveLength(2);
  });

  it('bomba de compresión con tamaño declarado honesto: se rechaza por la cabecera', async () => {
    const zeros = Buffer.alloc(IMPORT_LIMITS.maxInflatedBytes * 2);
    let inflated = 0;
    const e = await failure(xlsx({ sheets: [{ name: 'H', rows: PEOPLE }], extra: [{ name: 'xl/media/bomba.bin', data: zeros }] }), { onInflate: (n) => (inflated += n) });
    expect(e.code).toBe('FILE_TOO_BIG_UNPACKED');
    expect(inflated).toBe(0);
  }, 120_000);

  it('bomba que MIENTE sobre su tamaño (en la hoja): se corta al pasar el tope, sin descomprimirla entera', async () => {
    const zeros = Buffer.alloc(IMPORT_LIMITS.maxInflatedBytes * 3);
    const compressed = deflateRawSync(zeros);
    expect(compressed.length).toBeLessThan(IMPORT_LIMITS.maxBytes); // cabe en el tope de 5 MB: llega al lector
    let inflated = 0;
    const bomb = xlsx({ sheets: [{ name: 'H', rows: PEOPLE }], sheetXmlOverride: '<x/>' });
    // Reemplaza la hoja por la bomba que declara 100 bytes.
    const lying = zip([
      { name: '[Content_Types].xml', data: Buffer.from('<Types/>') },
      { name: 'xl/workbook.xml', data: Buffer.from(`<workbook ${NS} xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="H" sheetId="1" r:id="rId1"/></sheets></workbook>`) },
      { name: 'xl/_rels/workbook.xml.rels', data: Buffer.from('<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="x/worksheet" Target="worksheets/sheet1.xml"/></Relationships>') },
      { name: 'xl/worksheets/sheet1.xml', data: zeros.subarray(0, 100), compressed, declaredSize: 100 },
    ]);
    expect(bomb.length).toBeGreaterThan(0);
    const e = await failure(lying, { onInflate: (n) => (inflated += n) });
    expect(e.code).toBe('FILE_TOO_BIG_UNPACKED');
    expect(inflated).toBeGreaterThan(IMPORT_LIMITS.maxInflatedBytes);
    // Se detuvo cerca del tope, muy lejos de los 3 tantos que tenía de verdad.
    expect(inflated).toBeLessThan(IMPORT_LIMITS.maxInflatedBytes + 4 * 1024 * 1024);
  }, 120_000);

  it('una bomba en una entrada que no hace falta (declarada honesta) tampoco se lee', async () => {
    let inflated = 0;
    const small = xlsx({ sheets: [{ name: 'H', rows: PEOPLE }], extra: [{ name: 'docProps/relleno.bin', data: Buffer.alloc(1024 * 1024) }] });
    const r = await readImportFile(small, { onInflate: (n) => (inflated += n) });
    expect(r.rows).toHaveLength(2);
    expect(inflated).toBeLessThan(64 * 1024); // solo se descomprimieron las partes necesarias
  });

  it('las rutas con «..» o «\\» en el nombre de una entrada no afectan: nada toca el disco', async () => {
    const r = await readImportFile(xlsx({ sheets: [{ name: 'H', rows: PEOPLE }], extra: [{ name: '../../evil.txt', data: Buffer.from('x') }, { name: 'a\\b.txt', data: Buffer.from('x') }] }));
    expect(r.rows).toHaveLength(2);
  });

  it('un .xlsx cifrado (marca de cifrado en la entrada) se rechaza', async () => {
    const enc = xlsx(PEOPLE);
    // Marca el bit de cifrado en la primera entrada del directorio central.
    const cd = enc.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]));
    enc.writeUInt16LE(enc.readUInt16LE(cd + 8) | 1, cd + 8);
    expect((await failure(enc)).code).toBe('FILE_CORRUPT');
  });
});

describe('errores', () => {
  it('todos llevan un código estable y un mensaje en español sin datos internos', async () => {
    const cases = [Buffer.alloc(0), Buffer.from('%PDF-1.4'), zip([{ name: 'a.txt', data: Buffer.from('a') }]), csv('A,B\n')];
    for (const c of cases) {
      const e = await failure(c);
      expect(e.code).toMatch(/^FILE_[A-Z_]+$/);
      expect(e.message).toMatch(/[a-záéíóú]{4,}/);
      expect(e.message).not.toMatch(/node:|zlib|at \w+ \(|\\|\/[a-z]+\/|undefined|Error:/i);
    }
  });
});


// ---------- ataques de denegación de servicio (revisión de seguridad de T15) ----------

describe('denegación de servicio: cada ataque termina rápido y con un resultado seguro', () => {
  const sheetOnly = (inner: string) => `<worksheet ${NS}><sheetData>${inner}</sheetData></worksheet>`;
  const headRow = '<row><c r="A1" t="inlineStr"><is><t>Nombre</t></is></c><c r="B1" t="inlineStr"><is><t>Teléfono</t></is></c></row>';

  async function timed(bytes: Uint8Array, probe?: Parameters<typeof readImportFile>[1]) {
    const t0 = performance.now();
    let result: Awaited<ReturnType<typeof readImportFile>> | undefined;
    let error: ImportReadError | undefined;
    try {
      result = await readImportFile(bytes, probe);
    } catch (e) {
      error = e as ImportReadError;
    }
    return { ms: performance.now() - t0, result, error };
  }
  /** El mejor tiempo de varias lecturas del mismo archivo (descarta los picos de una máquina ocupada) y el último resultado. */
  async function best(bytes: Uint8Array, runs = 3) {
    let fastest = Infinity;
    let last!: Awaited<ReturnType<typeof timed>>;
    for (let i = 0; i < runs; i++) {
      last = await timed(bytes);
      fastest = Math.min(fastest, last.ms);
    }
    return { ...last, ms: fastest };
  }

  /**
   * Comprueba que el coste NO crece más rápido que el tamaño. El mismo ataque a un tamaño `small` y a uno 10 veces mayor:
   * si el trabajo es lineal el tiempo sube unas 10 veces; si es cuadrático, unas 100. Se exige menos de 40 veces. Como se
   * compara la máquina consigo misma, una máquina cargada o lenta no lo rompe (el umbral absoluto de antes sí se rompía).
   * `FLOOR_MS` evita dividir por un tiempo diminuto; `NET_MS` es una red holgada solo por si algo se cuelga.
   */
  const GROWTH = 10;
  const MAX_TIME_RATIO = 40;
  const FLOOR_MS = 5;
  const NET_MS = 10_000;
  async function expectBoundedGrowth(measure: (size: number) => Promise<number>, small: number) {
    const a = await measure(small);
    const b = await measure(small * GROWTH);
    expect(b).toBeLessThan(NET_MS);
    expect(b).toBeLessThan(Math.max(a, FLOOR_MS) * MAX_TIME_RATIO);
  }
  /** Lo mismo para un archivo que se fabrica según el tamaño; `verify` revisa el resultado de cada tamaño. */
  const scales = (build: (size: number) => Uint8Array, small: number, verify: (r: Awaited<ReturnType<typeof timed>>) => void) =>
    expectBoundedGrowth(async (size) => {
      const r = await best(build(size));
      verify(r);
      return r.ms;
    }, small);

  it('la comparación relativa detecta un coste cuadrático y deja pasar uno lineal (así sabemos que no es una prueba que siempre pasa)', async () => {
    const work = (quadratic: boolean) => async (n: number) => {
      const t0 = performance.now();
      let arr: number[] = [];
      for (let i = 0; i < n; i++) arr = quadratic ? arr.concat([i]) : (arr.push(i), arr); // copiar todo cada vez: n² / empujar: n
      return performance.now() - t0;
    };
    await expectBoundedGrowth(work(false), 50_000);
    await expect(expectBoundedGrowth(work(true), 5_000)).rejects.toThrow();
  }, 120_000);

  it('B1 · XML anidado a 100 000 niveles en la hoja se rechaza al pasar la profundidad máxima', async () => {
    const evil = (n: number) => sheetOnly(`${'<a>'.repeat(n)}${'<t>x</t>'.repeat(n)}`);
    await scales((n) => xlsx({ sheets: [{ name: 'H', rows: [] }], sheetXmlOverride: evil(n) }), 10_000, (r) => expect(r.error?.code).toBe('FILE_UNSAFE'));
  }, 120_000);

  it('B1 · lo mismo en las cadenas compartidas', async () => {
    const evil = (n: number) => `<sst ${NS}><si>${'<a>'.repeat(n)}${'<t>x</t>'.repeat(n)}</si></sst>`;
    await scales((n) => xlsx({ sheets: [{ name: 'H', rows: PEOPLE }], extra: [{ name: 'xl/sharedStrings.xml', data: Buffer.from(evil(n)) }] }), 10_000, (r) => expect(r.error?.code).toBe('FILE_UNSAFE'));
  }, 120_000);

  it('B1 · lo mismo en los estilos', async () => {
    const evil = (n: number) => `<styleSheet ${NS}><cellXfs>${'<a>'.repeat(n)}${'<xf numFmtId="14"/>'.repeat(n)}</cellXfs></styleSheet>`;
    await scales((n) => xlsx({ sheets: [{ name: 'H', rows: PEOPLE }], styles: evil(n) }), 10_000, (r) => expect(r.error?.code).toBe('FILE_UNSAFE'));
  }, 120_000);

  it('B1 · una profundidad normal (hasta el tope) sigue pasando', async () => {
    const r = await readImportFile(xlsx(PEOPLE));
    expect(r.rows).toHaveLength(2);
  });

  it('B2a · un valor numérico de 80 000 dígitos no cuelga el lector: se trata como texto recortado', async () => {
    await scales(
      (n) => xlsx([['Nombre', 'Teléfono'], ['a', { raw: `<c r="{ref}"><v>${'9'.repeat(n)}</v></c>` }]]),
      8_000,
      (r) => {
        expect(r.error).toBeUndefined();
        expect(r.result!.rows[0]![1]).toBe('9'.repeat(IMPORT_LIMITS.maxCellChars));
      },
    );
  }, 120_000);

  it('B2b · una etiqueta de 80 000 caracteres sin «=» se rechaza', async () => {
    const evil = (n: number) => sheetOnly(`${headRow}<row><c r="A2" ${'x'.repeat(n)}><v>1</v></c></row>`);
    await scales((n) => xlsx({ sheets: [{ name: 'H', rows: [] }], sheetXmlOverride: evil(n) }), 8_000, (r) => expect(r.error?.code).toBe('FILE_UNSAFE'));
  }, 120_000);

  it('B2c · un formatCode de 80 000 «[» se rechaza; uno largo pero permitido no cuenta como fecha', async () => {
    const evil = (n: number) => `<styleSheet ${NS}><numFmts count="1"><numFmt numFmtId="164" formatCode="${'['.repeat(n)}"/></numFmts><cellXfs count="1"><xf numFmtId="164"/></cellXfs></styleSheet>`;
    await scales((n) => xlsx({ sheets: [{ name: 'H', rows: PEOPLE }], styles: evil(n) }), 8_000, (r) => expect(r.error?.code).toBe('FILE_UNSAFE'));

    const longCode = `<styleSheet ${NS}><numFmts count="1"><numFmt numFmtId="164" formatCode="${'d'.repeat(300)}"/></numFmts><cellXfs count="1"><xf numFmtId="164"/></cellXfs></styleSheet>`;
    const cell = { raw: '<c r="{ref}" s="0"><v>45000</v></c>' };
    const b = await timed(xlsx({ sheets: [{ name: 'H', rows: [['N', 'F'], ['a', cell]] }], styles: longCode }));
    expect(b.result!.rows[0]![1]).toBe('45000');
  }, 120_000);

  it('B3 · 5 000 000 de «&amp;» en una celda en línea: no se acumula el texto y el resultado es el recortado', async () => {
    const build = (n: number) => xlsx([['Nombre', 'Teléfono'], [{ raw: `<c r="{ref}" t="inlineStr"><is><t>${'&amp;'.repeat(n)}</t></is></c>` }, '573001112222']]);
    const verify = (r: Awaited<ReturnType<typeof timed>>) => {
      expect(r.error).toBeUndefined();
      expect(r.result!.rows[0]![0]).toBe('&'.repeat(IMPORT_LIMITS.maxCellChars));
    };
    await scales(build, 500_000, verify);
    const bytes = build(5_000_000);
    expect(bytes.length).toBeLessThan(200_000);
    const before = process.memoryUsage().heapUsed;
    verify(await timed(bytes));
    expect(process.memoryUsage().heapUsed - before).toBeLessThan(150 * 1024 * 1024);
  }, 120_000);

  it('B3 · lo mismo en las cadenas compartidas', async () => {
    const cell = { raw: '<c r="{ref}" t="s"><v>0</v></c>' };
    const build = (n: number) => xlsx({ sheets: [{ name: 'H', rows: [['Nombre', 'Teléfono'], [cell, '573001112222']] }], extra: [{ name: 'xl/sharedStrings.xml', data: Buffer.from(`<sst ${NS}><si><t>${'&amp;'.repeat(n)}</t></si></sst>`) }] });
    const verify = (r: Awaited<ReturnType<typeof timed>>) => {
      expect(r.error).toBeUndefined();
      expect(r.result!.rows[0]![0]).toBe('&'.repeat(IMPORT_LIMITS.maxCellChars));
    };
    await scales(build, 500_000, verify);
    const bytes = build(5_000_000);
    const before = process.memoryUsage().heapUsed;
    verify(await timed(bytes));
    expect(process.memoryUsage().heapUsed - before).toBeLessThan(150 * 1024 * 1024);
  }, 120_000);

  it('I1 · pocas cadenas compartidas largas repetidas en muchas celdas: se rechaza por exceso de contenido', async () => {
    const strings = Array.from({ length: 400 }, (_, i) => `${i}`.padEnd(1200, 'a'));
    const sst = `<sst ${NS}>${strings.map((t) => `<si><t>${t}</t></si>`).join('')}</sst>`;
    const build = (rowCount: number) => {
      const rows = Array.from({ length: rowCount }, (_, r) => `<row>${Array.from({ length: 40 }, (_, c) => `<c r="${colName(c % 26)}${r + 1}" t="s"><v>${(r * 7 + c) % 400}</v></c>`).join('')}</row>`).join('');
      return xlsx({ sheets: [{ name: 'H', rows: [] }], sheetXmlOverride: sheetOnly(rows), extra: [{ name: 'xl/sharedStrings.xml', data: Buffer.from(sst) }] });
    };
    await scales(build, 500, (r) => {
      expect(r.error?.code).toBe('FILE_TOO_MUCH_CONTENT');
      expect(r.error?.message).toMatch(/demasiado contenido/);
    });
  }, 120_000);

  it('I1 · más celdas con contenido que el tope se rechaza', async () => {
    const cols = 121;
    const rows = Array.from({ length: 5000 }, (_, r) => `<row>${Array.from({ length: cols }, (_, c) => `<c t="inlineStr"><is><t>${r ? 'x' : `c${c}`}</t></is></c>`).join('')}</row>`).join('');
    const { error } = await timed(xlsx({ sheets: [{ name: 'H', rows: [] }], sheetXmlOverride: sheetOnly(rows) }));
    expect(error?.code).toBe('FILE_TOO_MUCH_CONTENT');
  }, 120_000);

  /**
   * Cuenta cuántas veces respiró el bucle de eventos mientras corre `work` y cuánto tardó. El lector suelta el turno cada ~8 ms
   * de trabajo, así que lo esperado depende del tiempo que tardó (no de un número fijo, que una máquina ocupada rompe): se
   * exige al menos una respiración por cada 32 ms, y nunca menos de 2.
   */
  async function breathingTurns(work: () => Promise<unknown>) {
    let turns = 0;
    let running = true;
    const spin = () => {
      if (!running) return;
      turns++;
      setImmediate(spin);
    };
    const t0 = performance.now();
    setImmediate(spin);
    const out = await work();
    running = false;
    const ms = performance.now() - t0;
    return { turns, out, ms, expected: Math.max(2, Math.floor(ms / 32)) };
  }

  it('I2 · el lector cede el control al resto del servidor mientras trabaja (hoja grande)', async () => {
    const rows = Array.from({ length: 5000 }, (_, r) => `<row>${Array.from({ length: 15 }, (_, c) => `<c t="inlineStr"><is><t>${r ? `v${r}-${c}` : `c${c}`}</t></is></c>`).join('')}</row>`).join('');
    const bytes = xlsx({ sheets: [{ name: 'H', rows: [] }], sheetXmlOverride: sheetOnly(rows), storeSheet: true });
    const { turns, out, expected, ms } = await breathingTurns(() => readImportFile(bytes));
    expect((out as { rows: unknown[] }).rows).toHaveLength(4999);
    expect(turns).toBeGreaterThanOrEqual(expected);
  }, 120_000);

  it('I2 · el CSV también cede el control', async () => {
    const head = Array.from({ length: 200 }, (_, c) => `c${c}`).join(',');
    const body = Array.from({ length: 2000 }, (_, r) => Array.from({ length: 200 }, (_, c) => `v${r}-${c}`).join(',')).join('\n');
    const text = `${head}\n${body}`;
    const { turns, out, expected, ms } = await breathingTurns(() => readImportFile(csv(text)));
    expect((out as { rows: unknown[] }).rows).toHaveLength(2000);
    expect(turns).toBeGreaterThanOrEqual(expected);
  }, 120_000);
});

describe('limpieza reforzada y referencias', () => {
  const cellOf = (t: string) => ({ raw: `<c r="{ref}" t="inlineStr"><is><t>${t}</t></is></c>` });

  it('M1 · un sustituto suelto (_xD800_) o desparejado se quita; un par válido se conserva', async () => {
    const r = await readImportFile(xlsx([['N', 'T'], [cellOf('a_xD800_b_xDC00_c'), cellOf('😀 ok')]]));
    expect(r.rows[0]).toEqual(['abc', '😀 ok']);
  });

  it('M2 · quita más invisibles: U+061C, U+00AD, U+FFF9-FFFB, U+FFFE, U+FFFF y las etiquetas U+E0000-E007F', async () => {
    const dirty = 'a\u061Cb\u00ADc\uFFF9d\uFFFAe\uFFFBf\uFFFEg\uFFFFh\u{E0041}\u{E007F}i';
    const r = await readImportFile(xlsx([['N', 'T'], [cellOf(dirty), '1']]));
    expect(r.rows[0]![0]).toBe('abcdefghi');
  });

  it('M3 · un CSV cuyo primer título parece una firma (MZ, %PDF, GIF8, Rar!, BZh) se lee como CSV', async () => {
    for (const title of ['MZ', '%PDF', 'GIF8', 'Rar!', 'BZh', 'BZh9']) {
      const r = await readImportFile(csv(`${title},Teléfono\nAna,573001112222\n`));
      expect(r.columns[0]).toBe(title);
    }
  });

  it('M3 · las firmas reales con sus indicios siguen rechazadas', async () => {
    const reals = [Buffer.from('%PDF-1.7\n'), Buffer.concat([Buffer.from('GIF89a'), Buffer.from([1, 0, 1, 0])]), Buffer.concat([Buffer.from('MZ'), Buffer.from([0x90, 0, 3, 0, 0, 0])]), Buffer.from('Rar!\x1a\x07\x00'), Buffer.from('BZh91AY&SY')];
    for (const b of reals) expect((await failure(Buffer.concat([b, Buffer.from('Nombre,Teléfono\nAna,1\n')]))).code).toBe('FILE_TYPE_NOT_SUPPORTED');
  });

  it('M4 · una referencia de celda en minúsculas (a1) se entiende', async () => {
    const sheet = `<worksheet ${NS}><sheetData><row r="1"><c r="a1" t="inlineStr"><is><t>Nombre</t></is></c><c r="b1" t="inlineStr"><is><t>Teléfono</t></is></c></row><row r="2"><c r="a2" t="inlineStr"><is><t>Ana</t></is></c><c r="b2" t="inlineStr"><is><t>573001112222</t></is></c></row></sheetData></worksheet>`;
    const r = await readImportFile(xlsx({ sheets: [{ name: 'H', rows: [] }], sheetXmlOverride: sheet }));
    expect(r.rows[0]).toEqual(['Ana', '573001112222']);
  });

  it('M4 · una referencia sin letras se rechaza como dañada', async () => {
    const sheet = `<worksheet ${NS}><sheetData><row><c r="1" t="inlineStr"><is><t>x</t></is></c></row></sheetData></worksheet>`;
    expect((await failure(xlsx({ sheets: [{ name: 'H', rows: [] }], sheetXmlOverride: sheet }))).code).toBe('FILE_CORRUPT');
  });
});

// ---------- mutantes que sobrevivían (T4): cada prueba fija un valor que antes nadie vigilaba ----------

describe('columna de teléfono sugerida por los valores: el umbral es 60 %', () => {
  /** Dos columnas sin pistas en el título: «Nombre» (nunca teléfonos) y «Dato», con `phones` de `total` valores que parecen teléfono. */
  const suggest = async (phones: number, total: number, phoneLike = '3001112233') => {
    const lines = Array.from({ length: total }, (_, i) => `Ana,${i < phones ? phoneLike : 'abc'}`);
    return (await readImportFile(csv(`Nombre,Dato\n${lines.join('\n')}\n`))).suggestedPhoneColumn;
  };

  it('55 % de teléfonos no se sugiere; 60 % justo y 65 % sí', async () => {
    expect(await suggest(11, 20)).toBeNull();
    expect(await suggest(12, 20)).toBe(1);
    expect(await suggest(13, 20)).toBe(1);
  });

  it('solo se miran las primeras 50 filas', async () => {
    // 32 de las primeras 50 (64 %) parecen teléfono; las 50 siguientes no: si se miraran todas, serían 32 %.
    const lines = Array.from({ length: 100 }, (_, i) => `Ana,${i < 32 ? '3001112233' : 'abc'}`);
    expect((await readImportFile(csv(`Nombre,Dato\n${lines.join('\n')}\n`))).suggestedPhoneColumn).toBe(1);
  });

  it('un teléfono tiene de 7 a 15 dígitos (6 y 16 no)', async () => {
    expect(await suggest(20, 20, '123456')).toBeNull();
    expect(await suggest(20, 20, '1234567')).toBe(1);
    expect(await suggest(20, 20, '123456789012345')).toBe(1);
    expect(await suggest(20, 20, '1234567890123456')).toBeNull();
  });

  it('las celdas vacías no cuentan en la proporción', async () => {
    const lines = ['Ana,3001112233', 'Luis,', 'Sol,', 'Eva,', 'Pía,3002223344', 'Rex,'];
    expect((await readImportFile(csv(`Nombre,Dato\n${lines.join('\n')}\n`))).suggestedPhoneColumn).toBe(1);
  });
});

describe('texto fonético en cadenas compartidas', () => {
  it('lo que va dentro de «rPh» no se mezcla con el texto de la celda (cadena compartida)', async () => {
    const sst = `<sst ${NS}><si><r><t>Ma</t></r><r><t>ría</t></r><rPh sb="0" eb="2"><t>ruido</t></rPh></si><si><t>Teléfono</t></si></sst>`;
    const sheet = `<worksheet ${NS}><sheetData><row><c r="A1" t="s"><v>1</v></c><c r="B1" t="inlineStr"><is><t>Nombre</t></is></c></row><row><c r="A2" t="inlineStr"><is><t>573001112222</t></is></c><c r="B2" t="s"><v>0</v></c></row></sheetData></worksheet>`;
    const r = await readImportFile(xlsx({ sheets: [{ name: 'H', rows: [] }], sheetXmlOverride: sheet, extra: [{ name: 'xl/sharedStrings.xml', data: Buffer.from(sst) }] }));
    expect(r.rows[0]![1]).toBe('María');
  });
});

describe('delimitador del CSV', () => {
  it('en empate de comas y puntos y coma gana la coma', async () => {
    const a = await readImportFile(csv('a,b;c\n1,2;3\n'));
    expect(a.columns).toEqual(['a', 'b;c']);
    expect(a.rows).toEqual([['1', '2;3']]);
    const b = await readImportFile(csv('a;b,c\n1;2,3\n'));
    expect(b.columns).toEqual(['a;b', 'c']);
  });

  it('con más puntos y coma gana el punto y coma; con más comas, la coma', async () => {
    expect((await readImportFile(csv('a;b;c,d\n1;2;3,4\n'))).columns).toEqual(['a', 'b', 'c,d']);
    expect((await readImportFile(csv('a,b,c;d\n1,2,3;4\n'))).columns).toEqual(['a', 'b', 'c;d']);
  });

  it('las comas sobrantes al final de la fila de títulos (típico de Excel) no crean columnas fantasma', async () => {
    const r = await readImportFile(csv('a,b,,,\n1,2,,,\n'));
    expect(r.columns).toEqual(['a', 'b']);
    expect(r.rows).toEqual([['1', '2']]);
  });

  it('las comas entre comillas no cuentan, y solo se mira la primera línea', async () => {
    expect((await readImportFile(csv('"x,y,z";b\n1;2\n'))).columns).toEqual(['x,y,z', 'b']);
    expect((await readImportFile(csv('a,b\n1;2;3;4;5\n'))).columns).toEqual(['a', 'b']);
  });
});

describe('controles en un CSV', () => {
  it('un byte de control como 0x1F (o 0x08, 0x1E) lo vuelve binario: se rechaza; el espacio (0x20), la tabulación y los saltos no', async () => {
    for (const code of [0x08, 0x1e, 0x1f]) {
      const bad = Buffer.from(`Nombre,Teléfono\nAna${String.fromCharCode(code)}Gómez,573001112222\n`);
      expect((await failure(bad)).code).toBe('FILE_TYPE_NOT_SUPPORTED');
    }
    const r = await readImportFile(csv('Nombre,Teléfono\nAna Gómez\tR,573001112222\r\n'));
    expect(r.rows[0]![0]).toBe('Ana Gómez R');
  });
});

describe('fechas de Excel: casos de borde de la serie', () => {
  const styles = `<styleSheet ${NS}><cellXfs count="1"><xf numFmtId="14"/></cellXfs></styleSheet>`;
  const dates = async (serials: (number | string)[], workbookPr?: string) =>
    (await readImportFile(xlsx({ sheets: [{ name: 'H', rows: [['N', 'F'], ...serials.map((v) => ['a', { raw: `<c r="{ref}" s="0"><v>${v}</v></c>` }] as Cell[])] }], styles, workbookPr }))).rows.map((x) => x[1]);

  it('serie 1 es el 1 de enero de 1900; 59 es el 28 de febrero', async () => {
    expect(await dates([1, 2, 59])).toEqual(['01/01/1900', '02/01/1900', '28/02/1900']);
  });

  it('el 29/02/1900 que Excel inventa (serie 60) cae en el 1 de marzo, igual que la 61; la 62 es el 2', async () => {
    expect(await dates([60, 61, 62])).toEqual(['01/03/1900', '01/03/1900', '02/03/1900']);
  });

  it('una serie menor que 1 es solo una hora, y 1 ya es un día', async () => {
    expect(await dates([0, 0.5, 0.75, 1, 1.5])).toEqual(['00:00', '12:00', '18:00', '01/01/1900', '01/01/1900 12:00']);
  });

  it('los límites: 2 958 465 es el 31/12/9999; 2 958 466, un negativo y un texto largo se dejan como están', async () => {
    expect(await dates([2958465, 2958466, -1, 'x'.repeat(41)])).toEqual(['31/12/9999', '2958466', '-1', 'x'.repeat(41)]);
  });

  it('en el sistema 1904 la serie 0 es una hora y la 1 es el 2 de enero', async () => {
    expect(await dates([0, 1], '<workbookPr date1904="1"/>')).toEqual(['00:00', '02/01/1904']);
  });
});

describe('acumulación de una celda en un CSV', () => {
  it('lo que pasa de 2 000 caracteres de una celda no se guarda (antes de recortar los espacios)', async () => {
    // 1 990 espacios + 100 letras: solo caben 10 letras en los 2 000 que se acumulan.
    const r = await readImportFile(csv(`Nombre,Teléfono\n${' '.repeat(1990)}${'a'.repeat(100)},573001112222\n`));
    expect(r.rows[0]![0]).toBe('a'.repeat(10));
  });

  it('cada celda acumula por separado: una larga no deja sin sitio a la siguiente, y el valor final se recorta a 1 000', async () => {
    const r = await readImportFile(csv(`Nombre,Teléfono,Nota\n${'x'.repeat(5000)},573001112222,hola\n"${'y'.repeat(1500)}",573003334444,"${'z'.repeat(999)}"\n`));
    expect(r.rows[0]).toEqual(['x'.repeat(1000), '573001112222', 'hola']);
    expect(r.rows[1]![0]).toHaveLength(1000);
    expect(r.rows[1]![2]).toBe('z'.repeat(999));
  });
});

// ---------- valores de contrato fijados con literales (T3) ----------

describe('valores de contrato del lector (con literales, no con las constantes)', () => {
  it('5 MB, 5 000 filas, 200 columnas, 1 000 entradas, profundidad 64 y celda de 1 000 caracteres', () => {
    expect(IMPORT_LIMITS).toMatchObject({ maxBytes: 5_242_880, maxRows: 5000, maxColumns: 200, maxEntries: 1000, maxXmlDepth: 64, maxCellChars: 1000 });
  });

  it('5 242 880 bytes pasan y 5 242 881 se rechazan', async () => {
    const head = 'Nombre,Teléfono\nAna,573001112222\n';
    const at = Buffer.from(head + 'x'.repeat(5_242_880 - Buffer.byteLength(head)));
    expect(at.length).toBe(5_242_880);
    await expect(readImportFile(at)).resolves.toBeDefined();
    expect((await failure(Buffer.concat([at, Buffer.from('x')]))).code).toBe('FILE_TOO_LARGE');
  });

  it('200 columnas pasan y 201 se rechazan', async () => {
    const titles = (n: number) => Array.from({ length: n }, (_, i) => `c${i}`).join(',');
    expect((await readImportFile(csv(`${titles(200)}\n${titles(200)}\n`))).columns).toHaveLength(200);
    expect((await failure(csv(`${titles(201)}\n${titles(201)}\n`))).code).toBe('FILE_TOO_MANY_COLUMNS');
  });

  it('1 000 entradas en el .xlsx pasan y 1 001 se rechazan', async () => {
    const fill = (n: number): ZipEntry[] => Array.from({ length: n }, (_, i) => ({ name: `relleno/${i}.txt`, data: Buffer.from('x'), stored: true }));
    const withEntries = (total: number) => xlsx({ sheets: [{ name: 'H', rows: PEOPLE }], extra: fill(total - 4) }); // 4 entradas son del propio libro
    expect((await readImportFile(withEntries(1000))).rows).toHaveLength(2);
    expect((await failure(withEntries(1001))).code).toBe('FILE_TOO_MANY_ENTRIES');
  });

  it('profundidad de XML 64 pasa y 65 se rechaza', async () => {
    const rowXml = '<row><c r="A1" t="inlineStr"><is><t>Nombre</t></is></c></row><row><c r="A2" t="inlineStr"><is><t>Ana</t></is></c></row>';
    // <worksheet> y <sheetData> ya son 2 niveles; los `<a>` suman el resto.
    const nested = (levels: number) => `<worksheet ${NS}><sheetData>${'<a>'.repeat(levels - 2)}${'</a>'.repeat(levels - 2)}${rowXml}</sheetData></worksheet>`;
    const file = (levels: number) => xlsx({ sheets: [{ name: 'H', rows: [] }], sheetXmlOverride: nested(levels) });
    expect((await readImportFile(file(64))).rows).toEqual([['Ana']]);
    expect((await failure(file(65))).code).toBe('FILE_UNSAFE');
  });

  it('una celda de 1 000 caracteres se conserva y una de 1 001 se recorta a 1 000 (CSV y .xlsx)', async () => {
    const csvCell = async (n: number) => (await readImportFile(csv(`Nombre,Teléfono\n${'a'.repeat(n)},573001112222\n`))).rows[0]![0]!;
    expect(await csvCell(1000)).toHaveLength(1000);
    expect(await csvCell(1001)).toHaveLength(1000);
    const xlsxCell = async (n: number) => (await readImportFile(xlsx([['Nombre', 'Teléfono'], ['a'.repeat(n), '573001112222']]))).rows[0]![0]!;
    expect(await xlsxCell(1000)).toHaveLength(1000);
    expect(await xlsxCell(1001)).toHaveLength(1000);
  });
});
