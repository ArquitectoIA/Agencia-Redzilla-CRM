import { deflateRawSync } from 'node:zlib';

/**
 * Archivos de contactos: escritor de `.xlsx` y `.csv` y utilidades de la carga. Funciones puras (sin base de datos ni red) y
 * sin librerías externas, igual que el lector de `broadcasts/import-reader.ts`.
 *
 * Seguridad de las celdas: en el `.xlsx` todo texto va como texto en línea (`inlineStr`), nunca como fórmula, así que un valor
 * «=…» se queda en texto. En el `.csv` Excel sí evalúa lo que empieza por «=», «@», «+» o «-», así que esos valores llevan un
 * apóstrofo delante (salvo un teléfono o número normal, que se deja tal cual).
 */

// ───────────── Texto común

/** Quita los caracteres de control que no caben en un XML 1.0 ni en un CSV (se conservan salto de línea y tabulador). */
function limpio(value: string): string {
  // eslint-disable-next-line no-control-regex
  return value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, '');
}

const PARECE_NUMERO = /^[+-]?[\d\s().-]+$/;

/** Neutraliza la inyección de fórmulas en un CSV. */
export function neutralizarFormula(value: string): string {
  if (!value) return value;
  const first = value[0];
  if (first === '=' || first === '@' || first === '\t' || first === '\r') return `'${value}`;
  if ((first === '+' || first === '-') && !PARECE_NUMERO.test(value)) return `'${value}`;
  return value;
}

// ───────────── CSV

/** CSV para Excel en español: separado por punto y coma, con BOM UTF-8 (para que se vean bien las tildes). */
export function buildCsv(headers: string[], rows: string[][]): Buffer {
  const cell = (raw: string) => {
    const value = neutralizarFormula(limpio(raw));
    return /[";\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
  };
  const lines = [headers, ...rows].map((row) => row.map(cell).join(';'));
  return Buffer.from('﻿' + lines.join('\r\n') + '\r\n', 'utf8');
}

// ───────────── XLSX

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(data: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) c = CRC_TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** Arma un `.zip` con las partes dadas (todas comprimidas con deflate). */
export function zip(parts: { name: string; data: Buffer }[]): Buffer {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const part of parts) {
    const name = Buffer.from(part.name, 'utf8');
    const packed = deflateRawSync(part.data);
    const crc = crc32(part.data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4); // versión necesaria
    local.writeUInt16LE(0x0800, 6); // nombres en UTF-8
    local.writeUInt16LE(8, 8); // deflate
    local.writeUInt16LE(0, 10); // hora
    local.writeUInt16LE(0x21, 12); // fecha fija (1980-01-01): el archivo no depende del reloj
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(packed.length, 18);
    local.writeUInt32LE(part.data.length, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28);
    locals.push(local, name, packed);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(8, 10);
    central.writeUInt16LE(0, 12);
    central.writeUInt16LE(0x21, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(packed.length, 20);
    central.writeUInt32LE(part.data.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(offset, 42);
    centrals.push(central, name);
    offset += local.length + name.length + packed.length;
  }
  const centralSize = centrals.reduce((sum, b) => sum + b.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(parts.length, 8);
  end.writeUInt16LE(parts.length, 10);
  end.writeUInt32LE(centralSize, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, ...centrals, end]);
}

const xmlEscape = (value: string) => limpio(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Nombre de columna de Excel: 0 → A, 25 → Z, 26 → AA. */
export function columnName(index: number): string {
  let n = index;
  let out = '';
  do {
    out = String.fromCharCode(65 + (n % 26)) + out;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return out;
}

/** Un `.xlsx` de una hoja («Contactos») con la fila de títulos en negrita y fija arriba, y columnas con ancho razonable. */
export function buildXlsx(headers: string[], rows: string[][], sheetName = 'Contactos'): Buffer {
  const text = (ref: string, value: string, style?: number) =>
    value === '' ? '' : `<c r="${ref}" t="inlineStr"${style ? ` s="${style}"` : ''}><is><t xml:space="preserve">${xmlEscape(value)}</t></is></c>`;
  const widths = headers.map((h, i) => {
    const longest = Math.max(h.length, ...rows.slice(0, 200).map((r) => (r[i] ?? '').length));
    return Math.min(60, Math.max(10, longest + 2));
  });
  const sheetRows = [headers, ...rows]
    .map((row, r) => `<row r="${r + 1}">${row.map((value, c) => text(`${columnName(c)}${r + 1}`, value, r === 0 ? 1 : undefined)).join('')}</row>`)
    .join('');
  const sheet =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' +
    `<cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>` +
    `<sheetData>${sheetRows}</sheetData></worksheet>`;
  const styles =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>' +
    '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>' +
    '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
    '<cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs>' +
    '</styleSheet>';
  const workbook =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
    `<sheets><sheet name="${xmlEscape(sheetName).slice(0, 31)}" sheetId="1" r:id="rId1"/></sheets></workbook>`;
  const rel = (id: string, type: string, target: string) => `<Relationship Id="${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/${type}" Target="${target}"/>`;
  const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  return zip([
    {
      name: '[Content_Types].xml',
      data: Buffer.from(
        head +
          '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
          '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
          '<Default Extension="xml" ContentType="application/xml"/>' +
          '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
          '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
          '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
          '</Types>',
      ),
    },
    {
      name: '_rels/.rels',
      data: Buffer.from(head + `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rel('rId1', 'officeDocument', 'xl/workbook.xml')}</Relationships>`),
    },
    { name: 'xl/workbook.xml', data: Buffer.from(workbook) },
    {
      name: 'xl/_rels/workbook.xml.rels',
      data: Buffer.from(head + `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rel('rId1', 'worksheet', 'worksheets/sheet1.xml')}${rel('rId2', 'styles', 'styles.xml')}</Relationships>`),
    },
    { name: 'xl/styles.xml', data: Buffer.from(styles) },
    { name: 'xl/worksheets/sheet1.xml', data: Buffer.from(sheet) },
  ]);
}

// ───────────── Carga: sugerencia de columnas y etiquetas por fila

export const IMPORT_FIELDS = ['phone', 'name', 'email', 'city', 'tags'] as const;
export type ImportField = (typeof IMPORT_FIELDS)[number];
export type ImportMapping = Record<ImportField, number | null>;

const HEADER_HINTS: Record<Exclude<ImportField, 'phone'>, RegExp> = {
  name: /nombre|name|cliente|contacto|persona/i,
  email: /correo|e-?mail|mail/i,
  city: /ciudad|city|municipio/i,
  tags: /etiqueta|tag/i,
};

/** Propone qué columna es cada dato a partir de los títulos (y del teléfono que ya detectó el lector). Cada columna se usa una vez. */
export function suggestMapping(columns: string[], phoneColumn: number | null): ImportMapping {
  const used = new Set<number>();
  const mapping: ImportMapping = { phone: null, name: null, email: null, city: null, tags: null };
  if (phoneColumn !== null && phoneColumn < columns.length) {
    mapping.phone = phoneColumn;
    used.add(phoneColumn);
  }
  for (const field of ['name', 'email', 'city', 'tags'] as const) {
    const at = columns.findIndex((title, i) => !used.has(i) && HEADER_HINTS[field].test(title));
    if (at >= 0) {
      mapping[field] = at;
      used.add(at);
    }
  }
  return mapping;
}

export const MAX_TAGS_PER_ROW = 5;
export const MAX_TAG_NAME = 50;

/** «Interesado; Pregunta precio, VIP» → tres nombres, sin vacíos ni repetidos (sin distinguir mayúsculas), de largo acotado. */
export function splitTagNames(raw: string | undefined): string[] {
  if (!raw) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const piece of limpio(raw).split(/[;,|\n]/)) {
    const name = Array.from(piece.trim()).slice(0, MAX_TAG_NAME).join('');
    const key = name.toLowerCase();
    if (!name || seen.has(key)) continue;
    seen.add(key);
    out.push(name);
    if (out.length === MAX_TAGS_PER_ROW) break;
  }
  return out;
}

/** Un correo válido y normalizado, o `null`. */
export function cleanEmail(raw: string | undefined): string | null {
  const value = (raw ?? '').trim().toLowerCase();
  return value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value) ? value : null;
}
