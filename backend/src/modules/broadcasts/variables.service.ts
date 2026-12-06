import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../infrastructure/prisma/prisma.service.js';
import { IdentityService } from '../identity/identity.service.js';
import { BODY_TEXT_MAX, HEADER_TEXT_MAX, cleanSlotText as clean, slotMax, type Variables, type VarSource } from './definition.schema.js';

export { BODY_TEXT_MAX, HEADER_TEXT_MAX };

export type PersonFields = { name: string | null; firstName: string | null };
/** Valor de cada hueco de la plantilla para una persona, por su llave (`header.<nombre>`, `body.<nombre>`). */
export type SlotValues = Record<string, string>;

const BATCH_SIZE = 500;

/**
 * El valor que cabe en el hueco: si el dato pasa el largo, va la reserva (limpia) y, si ni la reserva cabe, se recorta.
 * Así nadie se queda sin mensaje por un dato largo.
 */
function fit(key: string, value: string, fallback?: string): string {
  const max = slotMax(key);
  if (value && value.length <= max) return value;
  const spare = fallback ? clean(fallback) : '';
  return cut(spare || value, max).trim();
}

/** Recorta a `max` unidades sin partir un carácter: se cuenta por caracteres completos (un emoji ocupa dos unidades). */
function cut(text: string, max: number): string {
  if (text.length <= max) return text;
  let out = '';
  for (const char of text) {
    if (out.length + char.length > max) break;
    out += char;
  }
  return out;
}

function fromField(source: Extract<VarSource, { kind: 'FIELD' }>, person?: PersonFields): string {
  const name = person?.name?.trim() ?? '';
  const value = source.field === 'name' ? name : person?.firstName?.trim() || name.split(/\s+/)[0] || '';
  return clean(value);
}

/**
 * Los valores de una persona: dato del contacto, texto fijo o columna del archivo. Sin dato (o sin fila en el archivo,
 * R26) cada hueco usa su texto de reserva. Pura: no consulta nada.
 */
export function resolveValues(variables: Variables, person?: PersonFields, row?: Record<string, unknown>): SlotValues {
  const out: SlotValues = {};
  for (const [key, source] of Object.entries(variables)) {
    if (source.kind === 'TEXT') out[key] = fit(key, clean(source.text));
    else if (source.kind === 'FIELD') out[key] = fit(key, fromField(source, person), source.fallback);
    else {
      const cell = row?.[source.column];
      out[key] = fit(key, typeof cell === 'string' ? clean(cell) : '', source.fallback);
    }
  }
  return out;
}

/** Resuelve los huecos de una difusión para muchas personas, por lotes y siempre con la cuenta de la difusión. */
@Injectable()
export class VariablesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly identity: IdentityService,
  ) {}

  /** Los valores de este grupo de personas. Solo pide a la base lo que los huecos necesitan. */
  async resolveBatch(accountId: string, variables: Variables, personIds: string[], importId?: string): Promise<Map<string, SlotValues>> {
    const sources = Object.values(variables);
    const people = new Map<string, PersonFields>();
    if (personIds.length && sources.some((s) => s.kind === 'FIELD')) {
      for (const p of await this.identity.fieldsFor(accountId, personIds)) people.set(p.personId, { name: p.name, firstName: p.firstName });
    }
    const rows = new Map<string, Record<string, unknown>>();
    if (personIds.length && importId && sources.some((s) => s.kind === 'COLUMN')) {
      // Cada fila guarda sus valores por posición: el título de cada posición está en la carga.
      const imp = await this.prisma.contactImport.findFirst({ where: { id: importId, accountId }, select: { columns: true } });
      const columns = Array.isArray(imp?.columns) ? (imp.columns as unknown[]).map(String) : [];
      const found = await this.prisma.contactImportRow.findMany({
        where: { accountId, importId, personId: { in: personIds } },
        orderBy: { rowNumber: 'desc' },
        select: { personId: true, data: true },
      });
      // Si una persona figura en varias filas, vale la primera del archivo (se recorre al revés).
      for (const r of found) {
        if (!r.personId || !Array.isArray(r.data)) continue;
        // Sin prototipo: un título como «__proto__» o «constructor» es una llave más y no toca nada.
        const byColumn: Record<string, unknown> = Object.create(null) as Record<string, unknown>;
        columns.forEach((title, i) => {
          byColumn[title] = (r.data as unknown[])[i];
        });
        rows.set(r.personId, byColumn);
      }
    }
    return new Map(personIds.map((id) => [id, resolveValues(variables, people.get(id), rows.get(id))]));
  }

  /** Lo mismo para una lista larga: entrega un grupo a la vez, sin tener a todas las personas en memoria. */
  async *resolveAll(accountId: string, variables: Variables, personIds: string[], importId?: string, size = BATCH_SIZE): AsyncGenerator<Map<string, SlotValues>> {
    for (let i = 0; i < personIds.length; i += size) {
      yield await this.resolveBatch(accountId, variables, personIds.slice(i, i + size), importId);
    }
  }
}
