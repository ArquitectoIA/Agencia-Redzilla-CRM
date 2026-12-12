import { describe, expect, it, vi } from 'vitest';
import type { TenantScope } from '../../common/context/tenant-context.js';
import { TenantContext } from '../../common/context/tenant-context.js';
import { ContactsFilesService } from './contacts-files.service.js';
import { ContactsImportBatchService } from './contacts-import-batch.service.js';

const csv = (lines: string[]) => ({ buffer: Buffer.from(`﻿${lines.join('\r\n')}\r\n`), originalname: 'x.csv' });
const mapping = { phone: 1, name: 0, email: null, city: null, tags: null };
const options = JSON.stringify({ mapping });
const as = <T>(fn: () => T) => TenantContext.run({ accountId: 'a1', userId: 'u1', role: 'MANAGER' } as TenantScope, fn);

function files(existing: string[] = []) {
  const identity = { existingPhones: vi.fn(async () => new Set(existing)) };
  return { service: new ContactsFilesService({} as never, identity as never, { log: vi.fn() } as never, {} as never, {} as never), identity };
}

describe('revisión de una carga antes de importar', () => {
  it('cuenta nuevos, existentes y problemas sin crear nada', async () => {
    const { service, identity } = files(['573001112233']);
    const r = await as(() =>
      service.check(csv(['Nombre;Teléfono', 'Ana;300 111 2233', 'Beto;300 444 5566', 'Caro;', 'Dani;abc', 'Eva;300 444 5566']), options),
    );
    expect(r).toMatchObject({ total: 5, willCreate: 1, existing: 1, noPhone: 1, invalid: 1, duplicates: 1, truncated: false });
    expect(r.issues.map((i) => [i.row, i.reason])).toEqual([[3, 'NO_PHONE'], [4, 'INVALID'], [5, 'DUPLICATE']]);
    expect(r.issues[1]).toMatchObject({ name: 'Dani', phone: 'abc' });
    expect(identity.existingPhones).toHaveBeenCalledTimes(1);
  });

  it('exige la columna del teléfono', async () => {
    const { service } = files();
    await expect(as(() => service.check(csv(['Nombre;Teléfono', 'Ana;300 111 2233']), JSON.stringify({ mapping: { ...mapping, phone: null } })))).rejects.toThrow('teléfono');
  });

  it('la plantilla es un Excel con las columnas que entiende la carga', () => {
    const { service } = files();
    const t = service.template();
    expect(t.filename).toBe('plantilla-contactos.xlsx');
    expect(t.buffer.subarray(0, 2).toString()).toBe('PK'); // un .xlsx es un zip
  });
});

describe('historial de cargas y descargas', () => {
  const rows = [
    { id: '1', action: 'contacts.imported', actorId: 'u1', createdAt: new Date(), diff: { manual: true, accepted: 10, created: 8, rejected: 2, file: 'a.xlsx' } },
    { id: '2', action: 'contacts.imported', actorId: 'u1', createdAt: new Date(), diff: { manual: false, accepted: 99 } },
    { id: '3', action: 'contacts.exported', actorId: 'u2', createdAt: new Date(), diff: { rows: 40, file: 'contactos-2026-12-12.xlsx' } },
  ];
  const prisma = { auditLog: { findMany: vi.fn(async () => rows) }, user: { findMany: vi.fn(async () => [{ id: 'u1', name: 'Laura' }]) } };
  const service = new ContactsImportBatchService(prisma as never, {} as never, {} as never);

  it('muestra las cargas manuales y las descargas, no las automáticas', async () => {
    const h = await as(() => service.history());
    expect(h.map((x) => x.id)).toEqual(['1', '3']);
    expect(h[0]).toMatchObject({ kind: 'IMPORT', count: 10, created: 8, rejected: 2, userName: 'Laura', file: 'a.xlsx' });
    expect(h[1]).toMatchObject({ kind: 'EXPORT', count: 40, userName: null });
  });
});

describe('asesor de una carga', () => {
  function conMembresia(found: object | null) {
    const prisma = { membership: { findFirst: vi.fn(async () => found) } };
    const service = new ContactsFilesService(prisma as never, {} as never, { log: vi.fn() } as never, {} as never, {} as never);
    const owner = (id?: string) => (service as unknown as { loadOwner(a: string, me: string, o?: string): Promise<string> }).loadOwner('a1', 'u1', id);
    return { prisma, owner };
  }

  it('sin elegir, o eligiéndose a sí misma, queda a nombre de quien importa', async () => {
    const { prisma, owner } = conMembresia(null);
    expect(await owner()).toBe('u1');
    expect(await owner('u1')).toBe('u1');
    expect(prisma.membership.findFirst).not.toHaveBeenCalled();
  });

  it('un asesor activo del equipo se acepta; uno que no lo es, no', async () => {
    expect(await conMembresia({ userId: 'u2' }).owner('u2')).toBe('u2');
    const { prisma, owner } = conMembresia(null);
    await expect(owner('otra-cuenta')).rejects.toThrow('persona activa');
    expect(prisma.membership.findFirst).toHaveBeenCalledWith({ where: { accountId: 'a1', userId: 'otra-cuenta', isActive: true, role: { not: 'VIEWER' } }, select: { userId: true } });
  });
});

describe('línea de una carga', () => {
  function servicio(found: object | null) {
    const prisma = { channelConnection: { findFirst: vi.fn(async () => found) } };
    const service = new ContactsFilesService(prisma as never, {} as never, { log: vi.fn() } as never, {} as never, {} as never);
    return { prisma, linea: (id?: string) => (service as unknown as { loadLine(a: string, c?: string): Promise<string | null> }).loadLine('a1', id) };
  }
  it('sin elegir no hay línea', async () => {
    const { prisma, linea } = servicio(null);
    expect(await linea()).toBeNull();
    expect(prisma.channelConnection.findFirst).not.toHaveBeenCalled();
  });
  it('acepta una línea de la cuenta y rechaza otra', async () => {
    expect(await servicio({ id: 'c1' }).linea('c1')).toBe('c1');
    await expect(servicio(null).linea('ajena')).rejects.toThrow('línea conectada');
  });
});
