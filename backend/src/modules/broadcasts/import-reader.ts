import { posix } from 'node:path';
import { createInflateRaw } from 'node:zlib';

/**
 * Lector del archivo de contactos de una difusión (T15; M13, M14, M17; R23). Función pura: recibe los bytes, no toca
 * disco, base de datos ni red, y no depende de ninguna librería externa (solo `node:zlib`).
 *
 * Decisiones (se explican aquí porque la seguridad depende de ellas):
 * - El tipo se decide por el CONTENIDO (firma de bytes), nunca por el nombre ni la extensión: el lector ni los recibe.
 * - El `.xlsx` es un `.zip`. Se lee el directorio del zip sin descomprimir nada, se rechaza si tiene demasiadas entradas
 *   o si DICE descomprimirse a más del tope, y solo se descomprimen las partes necesarias (libro, hoja, textos y
 *   estilos), en flujo y con un presupuesto total: al pasar el tope se corta ahí, aunque la cabecera haya mentido.
 * - El XML se lee con un escáner propio que NO admite `<!DOCTYPE` ni `<!ENTITY`: sin DTD no hay entidades externas ni
 *   expansión de entidades. Solo se decodifican las cinco entidades de XML y las referencias numéricas.
 * - Nada se evalúa: una celda con fórmula entrega el valor que Excel dejó guardado, y un texto «=…» es solo texto.
 * - Solo se lee la PRIMERA HOJA VISIBLE; las demás se ignoran.
 * - CSV: coma o punto y coma (el que más se repita en la primera línea), comillas, saltos de línea entre comillas, BOM.
 *   Se lee como UTF-8; si los bytes no son UTF-8 válido se leen como Windows-1252 (el «Latin-1» de Excel en español).
 */

export const IMPORT_LIMITS = {
  /** 5 MB del archivo tal como llega. */
  maxBytes: 5 * 1024 * 1024,
  /** Filas de datos (sin la fila de títulos). */
  maxRows: 5000,
  maxColumns: 200,
  /** Entradas del zip de un `.xlsx` (uno normal tiene entre 8 y 20). */
  maxEntries: 1000,
  /**
   * Total descomprimido que se permite leer de un `.xlsx`. Una celda de texto en línea ocupa unos 57 bytes de XML, así que
   * 40 MB admiten hojas de 5 000 filas por 120 columnas llenas (medido: 5 000 × 100 con texto en línea son 28 MB de XML).
   */
  maxInflatedBytes: 40 * 1024 * 1024,
  /** Celdas con contenido en toda la hoja (5 000 filas × 120 columnas). */
  maxCells: 600_000,
  /** Caracteres de salida en total, ya limpios (una cadena compartida usada en miles de celdas se cuenta cada vez). */
  maxTotalChars: 8_000_000,
  /** Etiquetas y marcas de XML que se procesan entre todas las partes del `.xlsx`. */
  maxXmlTokens: 6_000_000,
  /** Niveles de anidado que se admiten en el XML (uno real llega a unos 8). */
  maxXmlDepth: 64,
  /** Largo de una etiqueta XML con sus atributos. */
  maxTagChars: 4096,
  /** Largo de un número guardado; más largo se trata como texto. */
  maxNumberChars: 40,
  /** Largo de un formato de celda; más largo no se considera de fecha. */
  maxFormatChars: 255,
  /** Largo máximo de un valor; lo que pasa se recorta. */
  maxCellChars: 1000,
  sampleRows: 5,
} as const;

export type ImportReadErrorCode =
  | 'FILE_EMPTY'
  | 'FILE_TOO_LARGE'
  | 'FILE_TYPE_NOT_SUPPORTED'
  | 'FILE_CORRUPT'
  | 'FILE_UNSAFE'
  | 'FILE_TOO_MANY_ENTRIES'
  | 'FILE_TOO_BIG_UNPACKED'
  | 'FILE_TOO_MANY_ROWS'
  | 'FILE_TOO_MANY_COLUMNS'
  | 'FILE_TOO_MUCH_CONTENT'
  | 'FILE_NO_DATA';

const MESSAGES: Record<ImportReadErrorCode, string> = {
  FILE_EMPTY: 'El archivo está vacío.',
  FILE_TOO_LARGE: 'El archivo pesa más de 5 MB. Divídelo en partes más pequeñas e inténtalo de nuevo.',
  FILE_TYPE_NOT_SUPPORTED: 'Solo se aceptan archivos de Excel (.xlsx) o de texto separado por comas (.csv). Si tu archivo es de un Excel antiguo (.xls), guárdalo como .xlsx.',
  FILE_CORRUPT: 'No se pudo leer el archivo: parece dañado o protegido con contraseña. Guárdalo de nuevo desde Excel e inténtalo otra vez.',
  FILE_UNSAFE: 'El archivo trae contenido que no se permite por seguridad. Guárdalo de nuevo desde Excel, o como .csv, e inténtalo otra vez.',
  FILE_TOO_MANY_ENTRIES: 'El archivo es demasiado complejo por dentro. Guárdalo de nuevo desde Excel, o como .csv, e inténtalo otra vez.',
  FILE_TOO_BIG_UNPACKED: 'El archivo es demasiado grande por dentro. Guárdalo de nuevo desde Excel, o como .csv, con menos contenido.',
  FILE_TOO_MANY_ROWS: 'El archivo tiene más de 5.000 filas. Divídelo en partes de 5.000 filas o menos.',
  FILE_TOO_MANY_COLUMNS: 'El archivo tiene demasiadas columnas (el máximo es 200). Quita las que no necesitas.',
  FILE_TOO_MUCH_CONTENT: 'El archivo tiene demasiado contenido (demasiadas celdas con datos o textos muy largos). Quita columnas o textos que no necesitas e inténtalo de nuevo.',
  FILE_NO_DATA: 'El archivo no tiene filas de datos debajo de la fila de títulos.',
};

export class ImportReadError extends Error {
  constructor(readonly code: ImportReadErrorCode) {
    super(MESSAGES[code]);
    this.name = 'ImportReadError';
  }
}

export interface ImportReadResult {
  kind: 'xlsx' | 'csv';
  /** Títulos de la primera fila (los vacíos se llaman «Columna N»; los repetidos llevan « (2)», « (3)»…). */
  columns: string[];
  /** Filas de datos como texto; cada una tiene exactamente `columns.length` valores (vacío si la celda no tenía nada). */
  rows: string[][];
  /** Las primeras 5 filas. */
  sample: string[][];
  /** Posición (desde 0) de la columna que parece el teléfono, o `null` si no hay pista. */
  suggestedPhoneColumn: number | null;
}

/** Costura de pruebas: avisa de cada trozo descomprimido para poder comprobar que una bomba no se lee entera. */
export interface ImportReadProbe {
  onInflate?: (bytes: number) => void;
}

// ---------------------------------------------------------------------------------------------------------------------
// Entrada

export async function readImportFile(input: Uint8Array, probe?: ImportReadProbe): Promise<ImportReadResult> {
  const bytes = Buffer.from(input.buffer, input.byteOffset, input.byteLength);
  if (bytes.length === 0) throw new ImportReadError('FILE_EMPTY');
  if (bytes.length > IMPORT_LIMITS.maxBytes) throw new ImportReadError('FILE_TOO_LARGE');

  if (bytes[0] === 0x50 && bytes[1] === 0x4b && (bytes[2] === 3 || bytes[2] === 5)) return readXlsx(bytes, probe);
  if (hasForeignSignature(bytes) || looksBinary(bytes)) throw new ImportReadError('FILE_TYPE_NOT_SUPPORTED');
  return readCsv(bytes);
}

/** Firmas que, por sí solas, ya dicen que no es texto (traen bytes que un CSV no tiene). */
const BINARY_SIGNATURES: number[][] = [
  [0x89, 0x50, 0x4e, 0x47], // PNG
  [0xff, 0xd8, 0xff], // JPEG
  [0x1f, 0x8b], // gzip
  [0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c], // 7z
  [0x7f, 0x45, 0x4c, 0x46], // ejecutable de Linux
  [0xd0, 0xcf, 0x11, 0xe0], // Office antiguo (.xls, .doc)
];

/** Firmas que empiezan con letras y podrían ser el título de un CSV: se piden más bytes de la firma real. */
// eslint-disable-next-line no-control-regex
const TEXTLIKE_SIGNATURES: RegExp[] = [/^%PDF-\d/, /^GIF8[79]a/, /^Rar!\x1a\x07/, /^BZh[1-9]1AY&SY/];

function hasForeignSignature(b: Buffer): boolean {
  if (BINARY_SIGNATURES.some((sig) => sig.every((v, i) => b[i] === v))) return true;
  const head = b.toString('latin1', 0, 16);
  if (TEXTLIKE_SIGNATURES.some((re) => re.test(head))) return true;
  // «MZ» son dos letras: solo es un ejecutable si además tiene indicios binarios (los .exe traen bytes nulos al inicio).
  return b[0] === 0x4d && b[1] === 0x5a && b.subarray(0, 64).includes(0);
}

/** Un CSV es texto: sin bytes nulos (UTF-16, binarios) ni controles que no sean tabulación o saltos de línea. */
function looksBinary(b: Buffer): boolean {
  for (const v of b) {
    if (v === 0 || (v < 32 && v !== 9 && v !== 10 && v !== 13)) return true;
  }
  return false;
}

// ---------------------------------------------------------------------------------------------------------------------
// Limpieza de valores

// Controles C0 y C1, separadores de línea, dirección de texto, invisibles, etiquetas U+E0000, no-caracteres, la marca BOM
// y sustitutos sueltos (con la bandera `u`, un par válido es un solo carácter y no cae en D800-DFFF).
// eslint-disable-next-line no-control-regex
const INVISIBLE = new RegExp(
  '[\u0000-\u001F\u007F-\u009F\u00AD\u061C\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\uD800-\uDFFF\uFEFF\uFFF9-\uFFFB\uFFFE\uFFFF\u{E0000}-\u{E007F}]',
  'gu',
);
const LINE_BREAKS = new RegExp('[\t\n\r\u2028\u2029]+', 'g');
/** Lo que se junta de una celda antes de limpiarla: el doble del tope, para que los espacios de los bordes no coman texto útil. */
const ACCUMULATE = IMPORT_LIMITS.maxCellChars * 2;

export function cleanValue(raw: string): string {
  return raw.slice(0, ACCUMULATE).replace(LINE_BREAKS, ' ').replace(INVISIBLE, '').trim().slice(0, IMPORT_LIMITS.maxCellChars);
}

/** Trabajo hecho en una lectura: topes de contenido y cesión del turno al resto del servidor. */
class Work {
  tokens = 0;
  cells = 0;
  chars = 0;
  private last = performance.now();

  /** Anota una celda con contenido ya limpio. */
  cell(value: string): void {
    this.cells++;
    this.chars += value.length;
    if (this.cells > IMPORT_LIMITS.maxCells || this.chars > IMPORT_LIMITS.maxTotalChars) throw new ImportReadError('FILE_TOO_MUCH_CONTENT');
  }

  /** Anota una unidad de XML y, cada tanto, deja respirar al servidor. */
  async token(): Promise<void> {
    if (++this.tokens > IMPORT_LIMITS.maxXmlTokens) throw new ImportReadError('FILE_TOO_MUCH_CONTENT');
    if ((this.tokens & 255) === 0) await this.yield();
  }

  /** Si lleva más de unos milisegundos sin soltar el turno, lo suelta. */
  async yield(): Promise<void> {
    if (performance.now() - this.last < 8) return;
    await new Promise<void>((resolve) => setImmediate(resolve));
    this.last = performance.now();
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// CSV

async function readCsv(bytes: Buffer): Promise<ImportReadResult> {
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    text = new TextDecoder('windows-1252').decode(bytes);
  }
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  return buildResult('csv', await parseCsv(text, new Work()));
}

function detectDelimiter(text: string): string {
  let commas = 0;
  let semis = 0;
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (c === '"') quoted = !quoted;
    else if (!quoted && (c === '\n' || c === '\r')) break;
    else if (!quoted && c === ',') commas++;
    else if (!quoted && c === ';') semis++;
  }
  return semis > commas ? ';' : ',';
}

async function parseCsv(text: string, work: Work): Promise<string[][]> {
  const delimiter = detectDelimiter(text);
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  let nonEmpty = 0;

  const endField = () => {
    const value = cleanValue(field);
    if (value !== '') work.cell(value);
    row.push(value);
    field = '';
    if (row.length > IMPORT_LIMITS.maxColumns * 5) throw new ImportReadError('FILE_TOO_MANY_COLUMNS');
  };
  const endRow = () => {
    endField();
    if (row.some((v) => v !== '')) {
      rows.push(row);
      if (++nonEmpty > IMPORT_LIMITS.maxRows + 1) throw new ImportReadError('FILE_TOO_MANY_ROWS');
    }
    row = [];
  };
  // Lo que pasa del tope de una celda no se guarda: una celda de 5 MB no arma una cadena de 5 MB.
  const add = (c: string) => {
    if (field.length < ACCUMULATE) field += c;
  };

  for (let i = 0; i < text.length; i++) {
    if ((i & 0xffff) === 0xffff) await work.yield();
    const c = text[i]!;
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          add('"');
          i++;
        } else quoted = false;
      } else add(c);
    } else if (c === '"') quoted = true;
    else if (c === delimiter) endField();
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      endRow();
    } else add(c);
  }
  if (field !== '' || row.length > 0) endRow();
  return rows;
}

// ---------------------------------------------------------------------------------------------------------------------
// Resultado común: títulos, filas parejas, muestra y teléfono sugerido

function lastFilled(row: string[]): number {
  for (let i = row.length - 1; i >= 0; i--) if (row[i] !== '') return i;
  return -1;
}

function buildResult(kind: 'xlsx' | 'csv', all: string[][]): ImportReadResult {
  if (all.length < 2) throw new ImportReadError('FILE_NO_DATA');
  // Las columnas son las de la fila de títulos; lo que haya a la derecha sin título se ignora.
  const width = lastFilled(all[0]!) + 1;
  if (width > IMPORT_LIMITS.maxColumns) throw new ImportReadError('FILE_TOO_MANY_COLUMNS');

  const seen = new Set<string>();
  const columns = Array.from({ length: width }, (_, i) => {
    const base = all[0]![i] || `Columna ${i + 1}`;
    let name = base;
    for (let n = 2; seen.has(name); n++) name = `${base} (${n})`;
    seen.add(name);
    return name;
  });
  const rows = all.slice(1).map((r) => Array.from({ length: width }, (_, i) => r[i] ?? ''));
  return { kind, columns, rows, sample: rows.slice(0, IMPORT_LIMITS.sampleRows), suggestedPhoneColumn: suggestPhoneColumn(columns, rows) };
}

const PHONE_WORDS = new Set(['tel', 'telf', 'telefono', 'telefonos', 'cel', 'celular', 'celulares', 'cell', 'movil', 'whatsapp', 'wsp', 'wpp', 'phone', 'mobile', 'fono']);

function suggestPhoneColumn(columns: string[], rows: string[][]): number | null {
  const byTitle = columns.findIndex((c) =>
    c
      .normalize('NFD')
      .replace(/\p{Diacritic}/gu, '')
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .some((w) => PHONE_WORDS.has(w)),
  );
  if (byTitle >= 0) return byTitle;

  let best: number | null = null;
  let bestRatio = 0.6 - Number.EPSILON;
  columns.forEach((_, i) => {
    const values = rows.slice(0, 50).map((r) => r[i]!).filter((v) => v !== '');
    if (!values.length) return;
    const ratio = values.filter((v) => /^\d{7,15}$/.test(v.replace(/^\+/, '').replace(/[\s().-]/g, ''))).length / values.length;
    if (ratio > bestRatio) {
      best = i;
      bestRatio = ratio;
    }
  });
  return best;
}

// ---------------------------------------------------------------------------------------------------------------------
// ZIP (solo lo que hace falta para un .xlsx)

interface ZipEntry {
  method: number;
  compressedSize: number;
  declaredSize: number;
  localOffset: number;
}

function readZipDirectory(b: Buffer): Map<string, ZipEntry> {
  const corrupt = () => new ImportReadError('FILE_CORRUPT');
  let eocd = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 22 - 0xffff); i--) {
    if (b.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw corrupt();
  const count = b.readUInt16LE(eocd + 10);
  const cdSize = b.readUInt32LE(eocd + 12);
  const cdOffset = b.readUInt32LE(eocd + 16);
  if (count === 0xffff || count > IMPORT_LIMITS.maxEntries) throw new ImportReadError('FILE_TOO_MANY_ENTRIES');
  if (cdOffset + cdSize > b.length) throw corrupt();

  const entries = new Map<string, ZipEntry>();
  let pos = cdOffset;
  let declaredTotal = 0;
  for (let n = 0; n < count; n++) {
    if (pos + 46 > b.length || b.readUInt32LE(pos) !== 0x02014b50) throw corrupt();
    const flags = b.readUInt16LE(pos + 8);
    const nameLen = b.readUInt16LE(pos + 28);
    const extraLen = b.readUInt16LE(pos + 30);
    const commentLen = b.readUInt16LE(pos + 32);
    if (flags & 1) throw corrupt(); // cifrado
    const entry: ZipEntry = { method: b.readUInt16LE(pos + 10), compressedSize: b.readUInt32LE(pos + 20), declaredSize: b.readUInt32LE(pos + 24), localOffset: b.readUInt32LE(pos + 42) };
    if (pos + 46 + nameLen > b.length) throw corrupt();
    declaredTotal += entry.declaredSize;
    if (declaredTotal > IMPORT_LIMITS.maxInflatedBytes) throw new ImportReadError('FILE_TOO_BIG_UNPACKED');
    entries.set(b.toString('utf8', pos + 46, pos + 46 + nameLen), entry);
    pos += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

/** Descomprime una entrada en flujo contra un presupuesto total: al pasarse, corta y no sigue. */
class ZipReader {
  private used = 0;
  constructor(
    private readonly bytes: Buffer,
    readonly entries: Map<string, ZipEntry>,
    private readonly probe?: ImportReadProbe,
  ) {}

  has(name: string): boolean {
    return this.entries.has(name);
  }

  async read(name: string): Promise<string | null> {
    const e = this.entries.get(name);
    if (!e) return null;
    const o = e.localOffset;
    if (o + 30 > this.bytes.length || this.bytes.readUInt32LE(o) !== 0x04034b50) throw new ImportReadError('FILE_CORRUPT');
    const start = o + 30 + this.bytes.readUInt16LE(o + 26) + this.bytes.readUInt16LE(o + 28);
    const body = this.bytes.subarray(start, start + e.compressedSize);
    if (start + e.compressedSize > this.bytes.length) throw new ImportReadError('FILE_CORRUPT');
    if (e.method === 0) return this.account(body.length) ? body.toString('utf8') : this.tooBig();
    if (e.method !== 8) throw new ImportReadError('FILE_CORRUPT');
    return (await this.inflate(body)).toString('utf8');
  }

  private account(n: number): boolean {
    this.probe?.onInflate?.(n);
    this.used += n;
    return this.used <= IMPORT_LIMITS.maxInflatedBytes;
  }

  private tooBig(): never {
    throw new ImportReadError('FILE_TOO_BIG_UNPACKED');
  }

  private inflate(body: Buffer): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      const z = createInflateRaw();
      const chunks: Buffer[] = [];
      z.on('data', (chunk: Buffer) => {
        if (!this.account(chunk.length)) {
          z.destroy();
          reject(new ImportReadError('FILE_TOO_BIG_UNPACKED'));
          return;
        }
        chunks.push(chunk);
      });
      z.on('end', () => resolve(Buffer.concat(chunks)));
      z.on('error', () => reject(new ImportReadError('FILE_CORRUPT')));
      z.end(body);
    });
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// XML sin DTD ni entidades

interface XmlHandler {
  open?(name: string, attrs: Record<string, string>, stack: string[]): void;
  close?(name: string, stack: string[]): void;
  /** Texto sin decodificar. `raw` es verdadero si venía en CDATA (ya es literal). Quien lo recibe lo junta con `appendText`. */
  text?(text: string, raw: boolean, stack: string[]): void;
}

const NAMED = new Map([
  ['amp', '&'],
  ['lt', '<'],
  ['gt', '>'],
  ['quot', '"'],
  ['apos', "'"],
]);

/**
 * Decodifica en un solo recorrido y se detiene al juntar `room` caracteres: lo que sobra no se mira. Solo conoce las cinco
 * entidades de XML, las referencias numéricas y `_xHHHH_`; cualquier otra entidad queda como texto literal.
 */
function decodeBounded(s: string, room: number): string {
  let out = '';
  let i = 0;
  while (i < s.length && out.length < room) {
    let j = i;
    while (j < s.length && s.charCodeAt(j) !== 38 && s.charCodeAt(j) !== 95) j++; // «&» o «_»
    if (j > i) {
      out += s.slice(i, Math.min(j, i + room - out.length));
      i = j;
      continue;
    }
    if (s.charCodeAt(i) === 38) {
      const semi = s.slice(i + 1, i + 11).indexOf(';');
      const body = semi < 0 ? '' : s.slice(i + 1, i + 1 + semi);
      let decoded: string | undefined = NAMED.get(body);
      if (decoded === undefined && body.length > 1 && body[0] === '#') {
        const hex = body[1] === 'x';
        const digits = body.slice(hex ? 2 : 1);
        if (digits.length > 0 && (hex ? /^[0-9a-fA-F]{1,6}$/ : /^\d{1,7}$/).test(digits)) {
          const cp = parseInt(digits, hex ? 16 : 10);
          decoded = cp > 0 && cp <= 0x10ffff && !(cp >= 0xd800 && cp <= 0xdfff) ? String.fromCodePoint(cp) : '';
        }
      }
      if (decoded === undefined) {
        out += '&';
        i++;
      } else {
        out += decoded;
        i += semi + 2;
      }
    } else if (s.charCodeAt(i + 1) === 120 && /^_x[0-9A-Fa-f]{4}_$/.test(s.slice(i, i + 7))) {
      out += String.fromCharCode(parseInt(s.slice(i + 2, i + 6), 16));
      i += 7;
    } else {
      out += '_';
      i++;
    }
  }
  return out;
}

/** Junta texto a lo ya acumulado sin pasar del tope: lo que sobra se descarta sin construirlo. */
function appendText(acc: string, text: string, raw: boolean): string {
  const room = ACCUMULATE - acc.length;
  if (room <= 0) return acc;
  return acc + (raw ? text.slice(0, room) : decodeBounded(text, room));
}

const local = (name: string) => name.slice(name.indexOf(':') + 1);

function isSpace(c: number): boolean {
  return c === 32 || c === 9 || c === 10 || c === 13;
}

/** Atributos de una etiqueta (ya acotada a `maxTagChars`), con un recorrido lineal y sin expresiones regulares. */
function parseAttributes(body: string, from: number): Record<string, string> {
  const attrs: Record<string, string> = {};
  let i = from;
  const n = body.length;
  while (i < n) {
    while (i < n && isSpace(body.charCodeAt(i))) i++;
    if (i >= n) break;
    const keyStart = i;
    while (i < n && body[i] !== '=' && !isSpace(body.charCodeAt(i))) i++;
    const key = body.slice(keyStart, i);
    while (i < n && isSpace(body.charCodeAt(i))) i++;
    if (body[i] !== '=') throw new ImportReadError('FILE_UNSAFE');
    i++;
    while (i < n && isSpace(body.charCodeAt(i))) i++;
    const quote = body[i];
    if (quote !== '"' && quote !== "'") throw new ImportReadError('FILE_UNSAFE');
    const end = body.indexOf(quote, i + 1);
    if (end < 0) throw new ImportReadError('FILE_UNSAFE');
    attrs[local(key)] = decodeBounded(body.slice(i + 1, end), IMPORT_LIMITS.maxTagChars);
    i = end + 1;
  }
  return attrs;
}

/**
 * Escáner mínimo y acotado: un `<!DOCTYPE` o `<!ENTITY` corta el archivo (sin DTD no hay entidades externas ni expansión),
 * el anidado pasa de `maxXmlDepth` o una etiqueta de `maxTagChars` también lo cortan, y cada marca cuenta contra el
 * presupuesto de trabajo, que además cede el turno al resto del servidor.
 */
async function scanXml(xml: string, h: XmlHandler, work: Work): Promise<void> {
  if (xml.charCodeAt(0) === 0xfeff) xml = xml.slice(1);
  const stack: string[] = [];
  let i = 0;
  while (i < xml.length) {
    const lt = xml.indexOf('<', i);
    if (lt < 0) {
      h.text?.(xml.slice(i), false, stack);
      break;
    }
    if (lt > i) h.text?.(xml.slice(i, lt), false, stack);
    await work.token();
    if (xml.startsWith('<!--', lt)) {
      const end = xml.indexOf('-->', lt + 4);
      if (end < 0) throw new ImportReadError('FILE_CORRUPT');
      i = end + 3;
    } else if (xml.startsWith('<![CDATA[', lt)) {
      const end = xml.indexOf(']]>', lt + 9);
      if (end < 0) throw new ImportReadError('FILE_CORRUPT');
      h.text?.(xml.slice(lt + 9, end), true, stack);
      i = end + 3;
    } else if (xml.startsWith('<?', lt)) {
      const end = xml.indexOf('?>', lt + 2);
      if (end < 0) throw new ImportReadError('FILE_CORRUPT');
      i = end + 2;
    } else if (xml.startsWith('<!', lt)) {
      throw new ImportReadError('FILE_UNSAFE');
    } else {
      const limit = Math.min(xml.length, lt + 1 + IMPORT_LIMITS.maxTagChars);
      let j = lt + 1;
      let quote = '';
      for (; j < limit; j++) {
        const c = xml[j]!;
        if (quote) {
          if (c === quote) quote = '';
        } else if (c === '"' || c === "'") quote = c;
        else if (c === '>') break;
      }
      if (j >= limit) throw new ImportReadError(limit < xml.length ? 'FILE_UNSAFE' : 'FILE_CORRUPT');
      const tag = xml.slice(lt + 1, j);
      i = j + 1;
      if (tag[0] === '/') {
        h.close?.(local(tag.slice(1).trim()), stack);
        stack.pop();
        continue;
      }
      const selfClosing = tag.endsWith('/');
      const body = selfClosing ? tag.slice(0, -1) : tag;
      let nameEnd = 0;
      while (nameEnd < body.length && !isSpace(body.charCodeAt(nameEnd))) nameEnd++;
      const name = local(body.slice(0, nameEnd));
      if (stack.length >= IMPORT_LIMITS.maxXmlDepth) throw new ImportReadError('FILE_UNSAFE');
      stack.push(name);
      h.open?.(name, parseAttributes(body, nameEnd), stack);
      if (selfClosing) {
        h.close?.(name, stack);
        stack.pop();
      }
    }
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// XLSX

async function readXlsx(bytes: Buffer, probe?: ImportReadProbe): Promise<ImportReadResult> {
  const zip = new ZipReader(bytes, readZipDirectory(bytes), probe);
  const work = new Work();
  if (!zip.has('[Content_Types].xml') || !zip.has('xl/workbook.xml')) throw new ImportReadError('FILE_TYPE_NOT_SUPPORTED');

  const workbook = (await zip.read('xl/workbook.xml'))!;
  let date1904 = false;
  const sheets: { rid: string; state: string }[] = [];
  await scanXml(
    workbook,
    {
      open(name, a) {
        if (name === 'workbookPr') date1904 = a.date1904 === '1' || a.date1904 === 'true';
        if (name === 'sheet') sheets.push({ rid: a.id ?? '', state: a.state ?? 'visible' });
      },
    },
    work,
  );
  if (!sheets.length) throw new ImportReadError('FILE_CORRUPT');
  const first = sheets.find((s) => s.state === 'visible');
  if (!first) throw new ImportReadError('FILE_NO_DATA');

  const targets = new Map<string, string>();
  const rels = await zip.read('xl/_rels/workbook.xml.rels');
  if (!rels) throw new ImportReadError('FILE_CORRUPT');
  await scanXml(
    rels,
    {
      open(name, a) {
        if (name === 'Relationship' && a.Id && a.Target) targets.set(a.Id, a.Target);
      },
    },
    work,
  );
  const target = targets.get(first.rid);
  if (!target) throw new ImportReadError('FILE_CORRUPT');
  const sheetPath = posix.normalize(target.startsWith('/') ? target.slice(1) : `xl/${target}`);
  const sheetXml = await zip.read(sheetPath);
  if (sheetXml === null) throw new ImportReadError('FILE_CORRUPT');

  const sharedXml = await zip.read('xl/sharedStrings.xml');
  const stylesXml = await zip.read('xl/styles.xml');
  const shared = sharedXml === null ? [] : await parseSharedStrings(sharedXml, work);
  const dateStyles = stylesXml === null ? new Set<number>() : await parseDateStyles(stylesXml, work);
  return buildResult('xlsx', await parseSheet(sheetXml, shared, dateStyles, date1904, work));
}

async function parseSharedStrings(xml: string, work: Work): Promise<string[]> {
  const out: string[] = [];
  let cur = '';
  await scanXml(
    xml,
    {
      open(name) {
        if (name === 'si') cur = '';
      },
      text(t, raw, stack) {
        if (stack.at(-1) === 't' && stack.includes('si') && !stack.includes('rPh')) cur = appendText(cur, t, raw);
      },
      close(name) {
        if (name === 'si') out.push(cleanValue(cur));
      },
    },
    work,
  );
  return out;
}

const BUILTIN_DATE_IDS = new Set([14, 15, 16, 17, 18, 19, 20, 21, 22, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 45, 46, 47, 50, 51, 52, 53, 54, 55, 56, 57, 58]);

function isDateFormat(code: string): boolean {
  if (code.length > IMPORT_LIMITS.maxFormatChars) return false;
  const bare = code.replace(/"[^"]*"/g, '').replace(/\[[^\]]*\]/g, '').replace(/\\./g, '');
  return /[ymdhs]/i.test(bare);
}

/** Posiciones de estilo (`s=`) cuyo formato es de fecha u hora. */
async function parseDateStyles(xml: string, work: Work): Promise<Set<number>> {
  const custom = new Map<number, boolean>();
  const xfs: number[] = [];
  await scanXml(
    xml,
    {
      open(name, a, stack) {
        if (name === 'numFmt') custom.set(Number(a.numFmtId), isDateFormat(a.formatCode ?? ''));
        if (name === 'xf' && stack.includes('cellXfs')) xfs.push(Number(a.numFmtId ?? 0));
      },
    },
    work,
  );
  const out = new Set<number>();
  xfs.forEach((id, i) => {
    if (custom.has(id) ? custom.get(id) : BUILTIN_DATE_IDS.has(id)) out.add(i);
  });
  return out;
}

/** Columna (desde 0) de una referencia como «B7» o «b7»; sin letras no hay columna. */
function colIndex(ref: string): number {
  let n = 0;
  let letters = 0;
  for (const ch of ref) {
    const c = ch.toUpperCase().charCodeAt(0);
    if (c < 65 || c > 90 || ++letters > 3) break;
    n = n * 26 + (c - 64);
  }
  if (letters === 0) throw new ImportReadError('FILE_CORRUPT');
  return n - 1;
}

/** Número tal como lo guardó Excel; si viene en notación científica, se escribe con todos sus dígitos. */
function plainNumber(raw: string): string {
  const v = raw.trim();
  if (v.length > IMPORT_LIMITS.maxNumberChars) return v;
  const m = /^([+-]?)(\d*)\.?(\d*)[eE]([+-]?\d+)$/.exec(v);
  if (!m) return v;
  const exp = Number(m[4]);
  if (Math.abs(exp) > 400) return v;
  const digits = (m[2]! + m[3]!).replace(/^0+(?=\d)/, '');
  const point = m[2]!.length + exp;
  let out: string;
  if (point <= 0) out = `0.${'0'.repeat(-point)}${digits}`;
  else if (point >= digits.length) out = digits + '0'.repeat(point - digits.length);
  else out = `${digits.slice(0, point)}.${digits.slice(point)}`;
  if (out.includes('.')) out = out.replace(/0+$/, '').replace(/\.$/, '');
  return (m[1] === '-' ? '-' : '') + out;
}

function dateText(raw: string, date1904: boolean): string {
  const serial = raw.length > IMPORT_LIMITS.maxNumberChars ? NaN : Number(raw);
  if (!Number.isFinite(serial) || serial < 0 || serial > 2958465) return plainNumber(raw);
  const base = date1904 ? Date.UTC(1904, 0, 1) : serial >= 61 ? Date.UTC(1899, 11, 30) : Date.UTC(1899, 11, 31);
  const d = new Date(Math.round((base + serial * 86400000) / 60000) * 60000);
  const p = (n: number) => String(n).padStart(2, '0');
  const time = `${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`;
  if (serial < 1) return time;
  const day = `${p(d.getUTCDate())}/${p(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}`;
  return Number.isInteger(serial) ? day : `${day} ${time}`;
}

async function parseSheet(xml: string, shared: string[], dateStyles: Set<number>, date1904: boolean, work: Work): Promise<string[][]> {
  const rows: string[][] = [];
  let row: string[] = [];
  let cursor = 0;
  let col = 0;
  let type = '';
  let style = -1;
  let v = '';
  let inline = '';

  await scanXml(
    xml,
    {
      open(name, a) {
        if (name === 'row') {
          row = [];
          cursor = 0;
        } else if (name === 'c') {
          col = a.r ? colIndex(a.r) : cursor;
          cursor = col + 1;
          type = a.t ?? '';
          style = a.s === undefined ? -1 : Number(a.s);
          v = '';
          inline = '';
        }
      },
      text(t, raw, stack) {
        const top = stack.at(-1);
        if (top === 'v' && stack.at(-2) === 'c') v = appendText(v, t, raw);
        else if (top === 't' && stack.includes('is') && !stack.includes('rPh')) inline = appendText(inline, t, raw);
      },
      close(name) {
        if (name === 'c') {
          const value = cleanValue(cellText(type, style, v, inline, shared, dateStyles, date1904));
          if (value === '') return;
          if (col < 0 || col >= IMPORT_LIMITS.maxColumns) throw new ImportReadError('FILE_TOO_MANY_COLUMNS');
          work.cell(value);
          while (row.length < col) row.push('');
          row[col] = value;
        } else if (name === 'row') {
          if (row.some((x) => x !== '')) {
            rows.push(row);
            if (rows.length > IMPORT_LIMITS.maxRows + 1) throw new ImportReadError('FILE_TOO_MANY_ROWS');
          }
        }
      },
    },
    work,
  );
  return rows;
}

function cellText(type: string, style: number, v: string, inline: string, shared: string[], dateStyles: Set<number>, date1904: boolean): string {
  switch (type) {
    case 's':
      return shared[Number(v)] ?? '';
    case 'inlineStr':
      return inline;
    case 'b':
      return v.trim() === '1' ? 'TRUE' : 'FALSE';
    case 'str':
    case 'e':
    case 'd':
      return v;
    default:
      return dateStyles.has(style) ? dateText(v, date1904) : plainNumber(v);
  }
}
