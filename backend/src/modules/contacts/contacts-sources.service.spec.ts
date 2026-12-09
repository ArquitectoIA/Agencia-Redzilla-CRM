import { BadRequestException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ImportReadError } from '../broadcasts/import-reader.js';
import { ContactsSourcesService, MAX_FAILURES, createSourceSchema, friendlyError } from './contacts-sources.service.js';
import { SourceError } from './source-url.js';

const fetchPublicFile = vi.fn();
vi.mock('./source-url.js', async (original) => ({ ...(await original<typeof import('./source-url.js')>()), fetchPublicFile: (...a: unknown[]) => fetchPublicFile(...a) }));
vi.mock('../broadcasts/import-reader.js', async (original) => ({ ...(await original<typeof import('../broadcasts/import-reader.js')>()), readImportFile: vi.fn(async () => ({ columns: ['Teléfono'], rows: [['300']], sample: [], suggestedPhoneColumn: 0 })) }));

const base = { id: 's1', accountId: 'a1', name: 'Hoja', url: 'https://docs.google.com/spreadsheets/d/abc/edit', kind: 'GOOGLE_SHEET', mapping: { phone: 0, name: null, email: null, city: null, tags: null }, tagId: 't1', createdById: 'u1', everyMinutes: 60, enabled: true, nextRunAt: new Date('2026-12-09T10:00:00Z'), lastRunAt: null, lastStatus: null, lastError: null, lastSummary: null, failures: 0 };

function setup(row = base) {
  const update = vi.fn(async ({ data }: { data: object }) => ({ ...row, ...data }));
  const updateMany = vi.fn(async () => ({ count: 1 }));
  const findMany = vi.fn(async () => [row]);
  const prisma = { contactImportSource: { findMany, updateMany, update } };
  const files = { import: vi.fn(async () => ({ accepted: 3, created: 2, existing: 1, rejectedCount: 0 })), preview: vi.fn() };
  const service = new ContactsSourcesService(prisma as never, files as never, { log: vi.fn() } as never);
  return { service, update, updateMany, files };
}

describe('ContactsSourcesService', () => {
  beforeEach(() => fetchPublicFile.mockReset().mockResolvedValue({ buffer: Buffer.from('Teléfono\n300'), contentType: 'text/csv' }));

  it('lee las fuentes vencidas con la carga normal y guarda el resumen', async () => {
    const { service, update, files } = setup();
    await service.runDue(new Date('2026-12-09T10:01:00Z'));
    expect(files.import).toHaveBeenCalledOnce();
    expect(JSON.parse((files.import.mock.calls[0] as unknown[])[1] as string)).toEqual({ mapping: base.mapping, tagId: 't1' });
    expect(update.mock.calls[0][0].data).toMatchObject({ lastStatus: 'OK', failures: 0, lastSummary: { accepted: 3, created: 2, existing: 1, rejectedCount: 0 } });
  });

  it('si otro proceso ya reclamó la fuente, no se lee otra vez', async () => {
    const { service, updateMany, files } = setup();
    updateMany.mockResolvedValueOnce({ count: 0 });
    await service.runDue();
    expect(files.import).not.toHaveBeenCalled();
  });

  it('un fallo se guarda con un mensaje claro y la fuente sigue activa', async () => {
    fetchPublicFile.mockRejectedValueOnce(new SourceError('El enlace tardó demasiado en responder', 'TIMEOUT'));
    const { service, update } = setup({ ...base, failures: 1 });
    await service.runDue();
    expect(update.mock.calls[0][0].data).toMatchObject({ lastStatus: 'ERROR', lastError: 'El enlace tardó demasiado en responder', failures: 2 });
    expect(update.mock.calls[0][0].data).not.toHaveProperty('enabled');
  });

  it('tras varios fallos seguidos la fuente se pausa sola', async () => {
    fetchPublicFile.mockRejectedValueOnce(new SourceError('No se pudo conectar con el enlace', 'UNREACHABLE'));
    const { service, update } = setup({ ...base, failures: MAX_FAILURES - 1 });
    await service.runDue();
    expect(update.mock.calls[0][0].data).toMatchObject({ enabled: false, failures: MAX_FAILURES });
  });

  it('el reloj no corre si está apagado', async () => {
    const { service, files } = setup();
    service.enabled = () => false;
    await service.tick();
    expect(files.import).not.toHaveBeenCalled();
  });
});

describe('friendlyError', () => {
  it('muestra los mensajes conocidos y esconde el resto', () => {
    expect(friendlyError(new SourceError('x claro', 'BAD_URL'))).toBe('x claro');
    expect(friendlyError(new ImportReadError('FILE_EMPTY'))).toBe('El archivo está vacío.');
    expect(friendlyError(new BadRequestException('Elige la columna del teléfono'))).toBe('Elige la columna del teléfono');
    expect(friendlyError(new Error('connect ECONNREFUSED 10.0.0.1:5432'))).not.toContain('10.0.0.1');
  });
});

describe('createSourceSchema', () => {
  const ok = { name: 'Hoja', url: 'https://x.co/a.csv', mapping: { phone: 0, name: 1, email: null, city: null, tags: null }, everyMinutes: 60 };
  it('acepta lo válido y rechaza frecuencias inventadas', () => {
    expect(createSourceSchema.safeParse(ok).success).toBe(true);
    expect(createSourceSchema.safeParse({ ...ok, everyMinutes: 1 }).success).toBe(false);
    expect(createSourceSchema.safeParse({ ...ok, name: '' }).success).toBe(false);
  });
});
