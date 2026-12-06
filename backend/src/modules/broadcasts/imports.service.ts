import { HttpException, HttpStatus, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { z } from 'zod';
import { TenantContext, isAdvisorScoped } from '../../common/context/tenant-context.js';
import { PrismaService } from '../../infrastructure/prisma/prisma.service.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { IdentityService, type ImportRejection } from '../identity/identity.service.js';
import { classifyImportedPhone } from '../identity/phone.js';
import { TagsService } from '../tags/tags.service.js';
import { UsersService } from '../users/users.service.js';
import { ImportReadError, cleanValue, readImportFile } from './import-reader.js';
import { ImportQueue } from './import-queue.js';

/** Cuántas rechazadas se devuelven con su fila y motivo; el total siempre viene aparte. */
export const REJECTED_LIST_CAP = 500;
/** Cuánto tiempo se guardan las filas de una carga (R24). */
export const IMPORT_ROWS_TTL_DAYS = 30;
/** Cuánto vive una carga que NUNCA se confirmó (abandonada): pasadas 24 horas se borra entera. */
export const UNCONFIRMED_IMPORT_TTL_HOURS = 24;
/** Largo máximo de un título de columna al guardarlo. */
export const COLUMN_TITLE_MAX = 120;
/** Tope del tamaño total (en caracteres, como texto JSON) de lo que se guarda de una carga. */
export const IMPORT_STORED_MAX_CHARS = 20 * 1024 * 1024;
/** Cuántas cargas sin confirmar puede tener viva cada persona a la vez. */
export const MAX_PENDING_IMPORTS_PER_USER = 20;
const INSERT_CHUNK = 500;
const PURGE_CHUNK = 5000;
const UPDATE_CHUNK = 5000;
/** Llave del candado por carga (primera parte del par); la segunda es el hash del id de la carga. */
const LOCK_NAMESPACE = 7016;

export const confirmSchema = z.object({
  phoneColumn: z.string().min(1).max(1000),
  nameColumn: z.string().min(1).max(1000).optional(),
});
export type ConfirmInput = z.infer<typeof confirmSchema>;

export interface IncomingImportFile {
  buffer: Buffer;
  originalname: string;
}

export interface ImportConfirmation {
  importId: string;
  accepted: number;
  /** Cuántas filas se rechazaron en total. */
  rejectedCount: number;
  /** Las primeras rechazadas (hasta el tope), con su número de fila (1 = la primera fila de datos) y el motivo. */
  rejected: { row: number; reason: ImportRejection }[];
  /** `true` si hubo más rechazadas que las de la lista. */
  truncated: boolean;
  /** Las columnas que de verdad se usaron (las de la primera confirmación). */
  phoneColumn: string;
  nameColumn: string | null;
  tag: { id: string; name: string };
}

const unprocessable = (code: string, message: string) => new UnprocessableEntityException({ message, code });

/** Un nombre de archivo para mostrar: sin carpeta, sin caracteres de control y de largo acotado. */
function displayName(raw: string): string {
  const utf8 = Buffer.from(raw, 'latin1').toString('utf8'); // el navegador manda UTF-8 y la librería lo lee como latin1
  const base = cleanValue(utf8.split(/[\\/]/).pop() ?? '').trim();
  return (base || 'archivo').slice(0, 120);
}

/** Recorta a `max` caracteres completos (sin partir un emoji). */
const cut = (text: string, max: number) => Array.from(text).slice(0, max).join('');

/**
 * Los títulos tal como se guardan: de a lo sumo 120 caracteres, y sin repetidos aunque el recorte los haya vuelto iguales
 * (el segundo igual lleva « (2)», el tercero « (3)»…).
 */
export function capTitles(columns: string[]): string[] {
  const used = new Set<string>();
  return columns.map((column) => {
    const base = cut(column, COLUMN_TITLE_MAX);
    let title = base;
    for (let n = 2; used.has(title); n++) {
      const suffix = ` (${n})`;
      title = cut(base, COLUMN_TITLE_MAX - suffix.length) + suffix;
    }
    used.add(title);
    return title;
  });
}

/** Rechaza una carga que guardada pesaría demasiado (un `.xlsx` pequeño puede descomprimirse a muchísimo texto). */
export function assertStorable(columns: string[], rows: string[][]): void {
  let total = columns.reduce((sum, c) => sum + c.length + 3, 0);
  for (const row of rows) {
    for (const value of row) total += value.length + 3;
    if (total > IMPORT_STORED_MAX_CHARS) break;
  }
  if (total > IMPORT_STORED_MAX_CHARS) throw unprocessable('IMPORT_TOO_MUCH_CONTENT', 'El archivo tiene demasiado contenido. Quita columnas o filas que no necesites e inténtalo de nuevo.');
}

/** El nombre de la etiqueta de una carga: determinista, para poder reutilizarla si un intento anterior cayó a medias. */
export function importTagName(imp: { id: string; fileName: string; createdAt: Date }): string {
  const base = imp.fileName.replace(/\.(xlsx|csv)$/i, '').slice(0, 60);
  return `Carga ${base} ${imp.createdAt.toISOString().slice(0, 10)} #${imp.id.slice(-5)}`;
}

/** Valor de una columna de una fila guardada (el arreglo de valores por posición). */
const cellAt = (data: unknown, index: number): string => {
  if (!Array.isArray(data) || index < 0) return '';
  const value: unknown = data[index];
  return typeof value === 'string' ? value : '';
};

type ImportRecord = { id: string; accountId: string; fileName: string; columns: Prisma.JsonValue; uploadedById: string; tagId: string | null; confirmedAt: Date | null; createdAt: Date; accepted: number; rejected: number; phoneColumn: string | null; nameColumn: string | null };

/**
 * La carga de contactos desde un archivo (T16): `read` lee y guarda las filas sin confirmar; `confirm` convierte las filas en
 * contactos (con `identity.importContacts`), las deja con su persona y las etiqueta. El archivo no se guarda (R23, R24).
 */
@Injectable()
export class ImportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly identity: IdentityService,
    private readonly tags: TagsService,
    private readonly users: UsersService,
  ) {}

  /** Fila de espera de las confirmaciones de este proceso. */
  private readonly queue = new ImportQueue();

  private visibleWhere(importId: string): Prisma.ContactImportWhereInput {
    const scope = TenantContext.current();
    return { id: importId, accountId: scope.accountId, ...(isAdvisorScoped(scope) ? { uploadedById: scope.userId } : {}) };
  }

  /** Antes de recibir un archivo: que quien lo sube no tenga ya demasiadas cargas sin terminar. */
  async assertRoomForNew(): Promise<void> {
    const { accountId, userId } = TenantContext.current();
    const pending = await this.prisma.contactImport.count({ where: { accountId, uploadedById: userId, confirmedAt: null } });
    if (pending >= MAX_PENDING_IMPORTS_PER_USER) {
      throw new HttpException({ message: 'Tienes muchos archivos subidos sin terminar. Se liberan solos en un día; si necesitas subir ya, avisa a soporte.', code: 'IMPORT_TOO_MANY_PENDING' }, HttpStatus.TOO_MANY_REQUESTS);
    }
  }

  async read(file: IncomingImportFile | undefined) {
    const { accountId, userId } = TenantContext.current();
    if (!file?.buffer?.length) throw unprocessable('FILE_EMPTY', 'Elige un archivo de Excel (.xlsx) o CSV.');
    let parsed;
    try {
      parsed = await readImportFile(new Uint8Array(file.buffer.buffer, file.buffer.byteOffset, file.buffer.byteLength));
    } catch (e) {
      if (e instanceof ImportReadError) throw unprocessable(e.code, e.message);
      throw e;
    }
    const { rows } = parsed;
    const columns = capTitles(parsed.columns);
    assertStorable(columns, rows);
    const fileName = displayName(file.originalname);
    const created = await this.prisma.$transaction(
      async (tx) => {
        const imp = await tx.contactImport.create({ data: { accountId, fileName, columns, uploadedById: userId }, select: { id: true } });
        for (let i = 0; i < rows.length; i += INSERT_CHUNK) {
          // Cada fila es solo sus valores, por posición: los títulos ya viven una vez en `columns`.
          await tx.contactImportRow.createMany({ data: rows.slice(i, i + INSERT_CHUNK).map((values, j) => ({ accountId, importId: imp.id, rowNumber: i + j + 1, data: columns.map((_, k) => values[k] ?? '') })) });
        }
        return imp;
      },
      { timeout: 60_000 },
    );
    const phone = parsed.suggestedPhoneColumn === null ? undefined : columns[parsed.suggestedPhoneColumn];
    const name = columns.find((c) => c !== phone && /^\s*(nombres?|name|nombre completo|cliente|contacto)\s*$/i.test(c));
    return {
      importId: created.id,
      fileName,
      columns,
      sample: parsed.sample,
      rows: rows.length,
      suggested: { ...(phone !== undefined ? { phoneColumn: phone } : {}), ...(name !== undefined ? { nameColumn: name } : {}) },
    };
  }

  async confirm(importId: string, input: ConfirmInput): Promise<ImportConfirmation> {
    const scope = TenantContext.current();
    const { accountId, userId } = scope;
    const visible = await this.prisma.contactImport.findFirst({ where: this.visibleWhere(importId), select: { id: true } });
    if (!visible) throw new NotFoundException('Carga no encontrada');

    // Una sola confirmación a la vez por carga: la segunda espera al candado y, al entrar, ve lo que dejó la primera. Lo que la
    // confirmación escribe en la propia carga (personas de las filas, columnas, confirmada, auditoría) va en esta transacción. Los
    // contactos y la etiqueta se crean FUERA de ella (con otras conexiones): si algo cae a medias, la carga no queda confirmada, lo
    // ya creado se queda, y repetir la confirmación es seguro (los contactos existentes se reconocen y no se duplican).
    // Como cada confirmación retiene una conexión y pide otras, solo corren unas pocas a la vez en este proceso; el resto espera.
    return this.queue.run(accountId, () => this.confirmLocked(importId, input, scope));
  }

  /** Descarta una carga que nunca se confirmó (ficha y filas). Una confirmada no se borra: sus contactos y etiqueta ya existen. */
  async discard(importId: string): Promise<void> {
    const { accountId, userId } = TenantContext.current();
    const visible = await this.prisma.contactImport.findFirst({ where: this.visibleWhere(importId), select: { id: true } });
    if (!visible) throw new NotFoundException('Carga no encontrada');
    // El mismo candado por carga que la confirmación, pero SIN esperarlo: si la carga se está confirmando, se responde 409 al
    // momento (esperar retendría una conexión hasta el final de la confirmación, que puede tardar minutos).
    await this.prisma.$transaction(
      async (tx) => {
        const [lock] = await tx.$queryRaw<{ locked: boolean }[]>`SELECT pg_try_advisory_xact_lock(${LOCK_NAMESPACE}::int, hashtext(${importId})) AS locked`;
        if (!lock?.locked) throw new HttpException({ message: 'Esta carga se está confirmando ahora. Espera a que termine.', code: 'IMPORT_BUSY_CONFIRMING' }, HttpStatus.CONFLICT);
        const imp = await tx.contactImport.findFirst({ where: this.visibleWhere(importId), select: { id: true, confirmedAt: true } });
        if (!imp) throw new NotFoundException('Carga no encontrada');
        if (imp.confirmedAt) throw new HttpException({ message: 'Esta carga ya se confirmó y no se puede descartar.', code: 'IMPORT_ALREADY_CONFIRMED' }, HttpStatus.CONFLICT);
        const rows = await tx.contactImportRow.count({ where: { accountId, importId } });
        // Las filas caen con la ficha (borrado en cascada).
        await tx.contactImport.delete({ where: { id: importId } });
        await tx.auditLog.create({ data: { accountId, actorId: userId, action: 'contact_import.discarded', entity: 'ContactImport', entityId: importId, diff: { rows } } });
      },
      { timeout: 60_000, maxWait: 30_000 },
    );
  }

  private confirmLocked(importId: string, input: ConfirmInput, scope: ReturnType<typeof TenantContext.current>): Promise<ImportConfirmation> {
    const { accountId, userId } = scope;
    return this.prisma.$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(${LOCK_NAMESPACE}::int, hashtext(${importId}))`;
        const imp = await tx.contactImport.findFirst({ where: this.visibleWhere(importId) });
        if (!imp) throw new NotFoundException('Carga no encontrada');
        if (imp.confirmedAt) return this.stored(tx, imp);

        const columns = z.array(z.string()).parse(imp.columns);
        const phoneIndex = columns.indexOf(input.phoneColumn);
        const nameIndex = input.nameColumn === undefined ? -1 : columns.indexOf(input.nameColumn);
        if (phoneIndex < 0) throw unprocessable('COLUMN_NOT_FOUND', 'La columna de teléfono no está en el archivo.');
        if (input.nameColumn !== undefined && nameIndex < 0) throw unprocessable('COLUMN_NOT_FOUND', 'La columna de nombre no está en el archivo.');
        if (input.nameColumn === input.phoneColumn) throw unprocessable('COLUMN_REPEATED', 'La columna de nombre y la de teléfono deben ser distintas.');

        const rows = await tx.contactImportRow.findMany({ where: { accountId, importId }, orderBy: { rowNumber: 'asc' }, select: { rowNumber: true, data: true } });
        if (!rows.length) throw unprocessable('IMPORT_EXPIRED', 'Esta carga venció; sube el archivo otra vez.');

        // No se crean contactos a nombre de quien ya no está en la cuenta.
        const uploader = await this.users.memberOf(accountId, imp.uploadedById);
        if (!uploader) throw unprocessable('IMPORT_UPLOADER_GONE', 'Esta carga ya no se puede usar.');
        // Un asesor, o una carga subida por un asesor, solo alcanza a los contactos de ese asesor (M18).
        const restrictOwnerId = isAdvisorScoped(scope) ? userId : uploader.role === 'ADVISOR' ? imp.uploadedById : undefined;

        const tag = await this.ensureTag(tx, imp);
        const { results } = await this.identity.importContacts(
          accountId,
          rows.map((r) => ({ row: r.rowNumber, phone: cellAt(r.data, phoneIndex), name: nameIndex < 0 ? undefined : cellAt(r.data, nameIndex) })),
          { ownerId: imp.uploadedById, tagId: tag.id, restrictOwnerId },
        );

        const accepted = results.filter((r) => r.personId);
        // Una sola sentencia por grupo, con los valores en parámetros: la persona de cada fila aceptada.
        for (let i = 0; i < accepted.length; i += UPDATE_CHUNK) {
          const part = accepted.slice(i, i + UPDATE_CHUNK);
          await tx.$executeRaw`
            UPDATE "ContactImportRow" AS r SET "personId" = v.pid
            FROM unnest(${part.map((a) => a.personId!)}::text[], ${part.map((a) => a.row)}::int[]) AS v(pid, rn)
            WHERE r."importId" = ${importId} AND r."accountId" = ${accountId} AND r."rowNumber" = v.rn`;
        }
        const rejectedCount = results.length - accepted.length;
        await tx.contactImport.update({
          where: { id: importId },
          data: { accepted: accepted.length, rejected: rejectedCount, phoneColumn: input.phoneColumn, nameColumn: input.nameColumn ?? null, tagId: tag.id, confirmedAt: new Date() },
        });
        // R6/R25: cantidades y motivos, nunca teléfonos ni nombres. En la misma transacción: no hay confirmación sin auditoría.
        const reasons = { NO_PHONE: 0, DUPLICATE: 0, NOT_LOADED: 0 };
        for (const r of results) if (r.reason) reasons[r.reason]++;
        await tx.auditLog.create({
          data: { accountId, actorId: userId, action: 'contact_import.confirmed', entity: 'ContactImport', entityId: importId, diff: { accepted: accepted.length, rejected: rejectedCount, reasons, tagId: tag.id } },
        });
        const list = results.flatMap((r) => (r.reason ? [{ row: r.row, reason: r.reason }] : []));
        return {
          importId,
          accepted: accepted.length,
          rejectedCount,
          rejected: list.slice(0, REJECTED_LIST_CAP),
          truncated: list.length > REJECTED_LIST_CAP,
          phoneColumn: input.phoneColumn,
          nameColumn: input.nameColumn ?? null,
          tag: { id: tag.id, name: tag.name },
        };
      },
      { timeout: 180_000, maxWait: 60_000 },
    );
  }

  /**
   * La etiqueta de la carga: una por carga, con nombre determinista. Si ya está guardada en la carga, o si un intento anterior
   * la creó y cayó antes de guardarla (el nombre ya existe), se reutiliza.
   */
  private async ensureTag(tx: Prisma.TransactionClient, imp: ImportRecord): Promise<{ id: string; name: string }> {
    if (imp.tagId) {
      const existing = await tx.tag.findFirst({ where: { id: imp.tagId, accountId: imp.accountId }, select: { id: true, name: true } });
      if (existing) return existing;
    }
    const name = importTagName(imp);
    const byName = () => tx.tag.findFirst({ where: { accountId: imp.accountId, name }, select: { id: true, name: true } });
    const tag =
      (await byName()) ??
      (await this.tags.create({ name }).then(
        (t) => ({ id: t.id, name: t.name }),
        async (e: unknown) => {
          const again = await byName(); // otro proceso (o un intento anterior) ya la creó
          if (!again) throw e;
          return again;
        },
      ));
    await tx.contactImport.update({ where: { id: imp.id }, data: { tagId: tag.id } });
    return tag;
  }

  /** El resultado de una carga ya confirmada, sin tocar nada. Los motivos se deducen de las filas guardadas. */
  private async stored(db: Prisma.TransactionClient | PrismaService, imp: ImportRecord): Promise<ImportConfirmation> {
    const columns = z.array(z.string()).parse(imp.columns);
    const phoneIndex = imp.phoneColumn === null ? -1 : columns.indexOf(imp.phoneColumn);
    const rows = await db.contactImportRow.findMany({ where: { accountId: imp.accountId, importId: imp.id }, orderBy: { rowNumber: 'asc' }, select: { rowNumber: true, personId: true, data: true } });
    const seen = new Set<string>();
    const list: { row: number; reason: ImportRejection }[] = [];
    for (const r of rows) {
      const parsed = classifyImportedPhone(cellAt(r.data, phoneIndex));
      let reason: ImportRejection = 'NOT_LOADED';
      if (parsed.kind === 'empty') reason = 'NO_PHONE';
      else if (parsed.kind === 'ok' && seen.has(parsed.phone)) reason = 'DUPLICATE';
      if (parsed.kind === 'ok') seen.add(parsed.phone);
      if (!r.personId) list.push({ row: r.rowNumber, reason });
    }
    const tag = imp.tagId ? await db.tag.findFirst({ where: { id: imp.tagId, accountId: imp.accountId }, select: { id: true, name: true } }) : null;
    return {
      importId: imp.id,
      accepted: imp.accepted,
      rejectedCount: imp.rejected,
      rejected: list.slice(0, REJECTED_LIST_CAP),
      truncated: list.length > REJECTED_LIST_CAP,
      phoneColumn: imp.phoneColumn ?? '',
      nameColumn: imp.nameColumn,
      tag: tag ?? { id: imp.tagId ?? '', name: '' },
    };
  }

  /**
   * R24 con R41: lo que ya venció. Las cargas que nunca se confirmaron y tienen más de 24 horas se borran enteras (ficha y filas);
   * de las confirmadas se borran las filas de más de 30 días y se conserva la ficha (cantidades y etiqueta). Ni una ni otra se
   * toca si una difusión programada todavía usa la carga. Devuelve cuántas filas borró.
   */
  async purgeOldRows(now = new Date(), opts: { accountIds?: string[] } = {}): Promise<number> {
    const accountScope = opts.accountIds ? { accountId: { in: opts.accountIds } } : {};
    const scheduled = await this.prisma.broadcast.findMany({ where: { status: 'SCHEDULED', ...accountScope }, select: { audience: true } });
    const inUse = scheduled.flatMap((b) => {
      const id = (b.audience as { importId?: unknown } | null)?.importId;
      return typeof id === 'string' ? [id] : [];
    });
    const cutoff = new Date(now.getTime() - IMPORT_ROWS_TTL_DAYS * 86_400_000);
    const free = inUse.length ? { notIn: inUse } : undefined;
    const abandonedCutoff = new Date(now.getTime() - UNCONFIRMED_IMPORT_TTL_HOURS * 3_600_000);

    // Cargas nunca confirmadas: se van enteras (las filas caen con la ficha). `confirmedAt: null` se repite al borrar: si una
    // confirmación terminó entre buscar y borrar, esa carga ya no es abandonada y no se toca.
    for (;;) {
      const ids = await this.prisma.contactImport.findMany({ where: { confirmedAt: null, createdAt: { lt: abandonedCutoff }, ...(free ? { id: free } : {}), ...accountScope }, select: { id: true }, take: 500 });
      if (!ids.length) break;
      const { count } = await this.prisma.contactImport.deleteMany({ where: { id: { in: ids.map((i) => i.id) }, confirmedAt: null } });
      if (!count) break; // todas se confirmaron justo ahora: no volver a verlas en un ciclo
    }

    const where: Prisma.ContactImportRowWhereInput = { createdAt: { lt: cutoff }, ...(free ? { importId: free } : {}), ...accountScope };
    let total = 0;
    for (;;) {
      const ids = await this.prisma.contactImportRow.findMany({ where, select: { id: true }, take: PURGE_CHUNK });
      if (!ids.length) return total;
      total += (await this.prisma.contactImportRow.deleteMany({ where: { id: { in: ids.map((r) => r.id) } } })).count;
    }
  }
}
