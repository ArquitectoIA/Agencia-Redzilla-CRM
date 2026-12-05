import { NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { TenantContext, type TenantScope } from '../../common/context/tenant-context.js';
import { BroadcastDefinitionService } from './definition.service.js';
import { createSchema, definitionSchema } from './definition.schema.js';
import { HEADER_TEXT_MAX } from './variables.service.js';

const owner: TenantScope = { userId: 'u-owner', accountId: 'acc-1', role: 'OWNER', isPlatformAdmin: false };
const body = { name: 'Promo', channelId: 'c1', template: { name: 'saludo', language: 'es' }, variables: { 'body.1': { kind: 'TEXT' as const, text: 'Hola' } }, audience: { all: true as const } };

describe('definitionSchema: largo de los textos de un hueco', () => {
  const withVars = (variables: unknown) => definitionSchema.safeParse({ ...body, variables });
  it('texto fijo y reserva de cabecera no pasan el límite de la cabecera', () => {
    const long = 'x'.repeat(HEADER_TEXT_MAX + 1);
    expect(withVars({ 'header.t': { kind: 'TEXT', text: long } }).success).toBe(false);
    expect(withVars({ 'header.t': { kind: 'FIELD', field: 'name', fallback: long } }).success).toBe(false);
    expect(withVars({ 'header.t': { kind: 'COLUMN', column: 'c', fallback: long } }).success).toBe(false);
    expect(withVars({ 'header.t': { kind: 'TEXT', text: 'x'.repeat(HEADER_TEXT_MAX) } }).success).toBe(true);
    expect(withVars({ 'body.1': { kind: 'TEXT', text: long } }).success).toBe(true);
  });

  it('la reserva se guarda limpia', () => {
    const r = withVars({ 'body.1': { kind: 'FIELD', field: 'name', fallback: 'a\n\n  b' } });
    expect(r.success && r.data.variables['body.1']).toMatchObject({ fallback: 'a b' });
  });
});

describe('createSchema (R37, R40)', () => {
  const create = (over: Record<string, unknown>) => createSchema.safeParse({ ...body, requestKey: 'llave-1', consent: true, ...over });
  it('exige la llave de la petición, y la recorta', () => {
    expect(createSchema.safeParse({ ...body, consent: true }).success).toBe(false);
    expect(create({ requestKey: '' }).success).toBe(false);
    expect(create({ requestKey: '   ' }).success).toBe(false);
    expect(create({ requestKey: 'x'.repeat(129) }).success).toBe(false);
    const ok = create({ requestKey: '  llave-1  ' });
    expect(ok.success && ok.data.requestKey).toBe('llave-1');
  });

  it('`at` es un instante ISO con zona; sin zona o con texto libre se rechaza', () => {
    expect(create({ at: '2030-01-01T10:00:00-05:00' }).success).toBe(true);
    expect(create({ at: '2030-01-01T10:00:00Z' }).success).toBe(true);
    expect(create({ at: '2030-01-01T10:00:00' }).success).toBe(false);
    expect(create({ at: 'mañana' }).success).toBe(false);
    expect(create({}).success).toBe(true);
  });

  it('no deja pasar estado, destinatarios ni quién dio la casilla (se descartan)', () => {
    const r = create({ status: 'SENDING', consentById: 'otro', recipientsCount: 9 });
    expect(r.success && Object.keys(r.data).sort()).toEqual(['audience', 'channelId', 'consent', 'name', 'requestKey', 'template', 'variables']);
  });
});

/** `inspect` con dobles: aquí se fija qué sale en `missing` y que nada se escribe; la base real está en el e2e. */
function setup(over: { template?: unknown; fileKind?: string | null; imp?: unknown; recipients?: number; cap?: number } = {}) {
  const template = 'template' in over ? over.template : { status: 'APPROVED', structure: { unsupported: null, headerMedia: null, needsMedia: false, slots: [{ key: 'body.1' }] } };
  const prisma = { broadcast: { create: vi.fn(), updateMany: vi.fn() } };
  const inbox = { broadcastTemplate: vi.fn(async () => template), libraryFileKind: vi.fn(async () => ('fileKind' in over ? over.fileKind : 'IMAGE')) };
  const channels = { findById: vi.fn(async () => ({ id: 'c1', status: 'CONNECTED' })), idsInAccount: vi.fn(async (_a: string, ids: string[]) => ids) };
  const audience = {
    findImport: vi.fn(async () => over.imp ?? null),
    requireImport: vi.fn(async () => over.imp ?? null),
    preview: vi.fn(async () => ({ recipients: over.recipients ?? 10, excluded: { NO_IDENTIFIER: 1, OPTED_OUT: 0, BLOCKED: 0 } })),
  };
  const limits = { recipientCap: vi.fn(async (_accountId: string, _channelId: string) => over.cap ?? 5_000) };
  const service = new BroadcastDefinitionService(audience as never, inbox as never, channels as never, {} as never, {} as never, {} as never, limits as never);
  return { service, inbox, prisma, channels, audience, limits };
}
const inspect = (service: BroadcastDefinitionService, def: Record<string, unknown> = {}) => TenantContext.run(owner, () => service.inspect(owner, { ...body, ...def } as never));

describe('inspect: qué le falta a la definición', () => {
  it('una definición completa no tiene faltantes', async () => {
    expect((await inspect(setup().service)).missing).toEqual([]);
  });

  it('una plantilla sin aprobar o que no se puede enviar sale como TEMPLATE (y nada más de la plantilla)', async () => {
    for (const template of [{ status: 'PENDING', structure: { unsupported: null, headerMedia: null, needsMedia: false, slots: [{ key: 'body.1' }] } }, { status: 'APPROVED', structure: { unsupported: 'carrusel', headerMedia: null, needsMedia: false, slots: [] } }]) {
      expect((await inspect(setup({ template }).service, { variables: {} })).missing).toEqual(['TEMPLATE']);
    }
  });

  it('una plantilla que no existe responde «no existe», no `missing`', async () => {
    await expect(inspect(setup({ template: null }).service)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('un hueco sin origen es VARIABLES; un hueco que la plantilla no tiene se rechaza', async () => {
    expect((await inspect(setup().service, { variables: {} })).missing).toEqual(['VARIABLES']);
    await expect(inspect(setup().service, { variables: { 'body.9': { kind: 'TEXT', text: 'x' } } })).rejects.toBeInstanceOf(UnprocessableEntityException);
  });

  it('una plantilla con cabecera de archivo sin archivo es MEDIA; con un archivo de otro tipo se rechaza', async () => {
    const template = { status: 'APPROVED', structure: { unsupported: null, headerMedia: 'IMAGE', needsMedia: true, slots: [{ key: 'body.1' }] } };
    expect((await inspect(setup({ template }).service)).missing).toEqual(['MEDIA']);
    expect((await inspect(setup({ template }).service, { mediaFileId: 'f1' })).missing).toEqual([]);
    await expect(inspect(setup({ template, fileKind: 'VIDEO' }).service, { mediaFileId: 'f1' })).rejects.toBeInstanceOf(UnprocessableEntityException);
    await expect(inspect(setup({ template, fileKind: null }).service, { mediaFileId: 'f1' })).rejects.toBeInstanceOf(NotFoundException);
  });

  it('una carga sin confirmar es AUDIENCE', async () => {
    const imp = { id: 'i1', columns: ['telefono'], confirmedAt: null };
    expect((await inspect(setup({ imp }).service, { audience: { importId: 'i1' } })).missing).toEqual(['AUDIENCE']);
    const confirmed = { ...imp, confirmedAt: new Date() };
    expect((await inspect(setup({ imp: confirmed }).service, { audience: { importId: 'i1' } })).missing).toEqual([]);
  });

  it('un hueco de columna sin carga, o con una columna que no existe, se rechaza', async () => {
    const col = (column: string) => ({ 'body.1': { kind: 'COLUMN', column, fallback: 'x' } });
    await expect(inspect(setup().service, { variables: col('saldo') })).rejects.toBeInstanceOf(UnprocessableEntityException);
    const imp = { id: 'i1', columns: ['telefono'], confirmedAt: new Date() };
    await expect(inspect(setup({ imp }).service, { variables: col('saldo'), audience: { importId: 'i1' } })).rejects.toBeInstanceOf(UnprocessableEntityException);
    expect((await inspect(setup({ imp: { ...imp, columns: ['saldo'] } }).service, { variables: col('saldo'), audience: { importId: 'i1' } })).missing).toEqual([]);
  });
});

describe('revalidate: lo mismo que `inspect`, al llegar la hora de una programada (sin lanzar)', () => {
  const revalidate = (service: BroadcastDefinitionService, def: Record<string, unknown> = {}) => service.revalidate(owner, { ...body, ...def } as never);
  const pending = { status: 'PENDING', structure: { unsupported: null, headerMedia: null, needsMedia: false, slots: [{ key: 'body.1' }] } };

  it('una definición completa con el canal conectado está lista', async () => {
    expect(await revalidate(setup().service)).toEqual({ ok: true });
  });

  it('plantilla retirada o no aprobada → TEMPLATE', async () => {
    expect(await revalidate(setup({ template: null }).service)).toMatchObject({ ok: false, cause: 'TEMPLATE' });
    expect(await revalidate(setup({ template: pending }).service)).toMatchObject({ ok: false, cause: 'TEMPLATE' });
  });

  it('canal que ya no existe o desconectado → CHANNEL', async () => {
    const gone = setup();
    (gone.channels.findById as ReturnType<typeof vi.fn>).mockResolvedValue(null);
    expect(await revalidate(gone.service)).toMatchObject({ ok: false, cause: 'CHANNEL' });
    for (const status of ['DISCONNECTED', 'ERROR']) {
      const off = setup();
      (off.channels.findById as ReturnType<typeof vi.fn>).mockResolvedValue({ id: 'c1', status });
      expect(await revalidate(off.service), status).toMatchObject({ ok: false, cause: 'CHANNEL' });
    }
  });

  it('archivo o carga borrados (lo que `inspect` responde como «no existe») → OTHER, sin lanzar', async () => {
    const template = { status: 'APPROVED', structure: { unsupported: null, headerMedia: 'IMAGE', needsMedia: true, slots: [{ key: 'body.1' }] } };
    expect(await revalidate(setup({ template, fileKind: null }).service, { mediaFileId: 'f1' })).toMatchObject({ ok: false, cause: 'OTHER' });
    const gone = setup();
    (gone.audience.requireImport as ReturnType<typeof vi.fn>).mockRejectedValue(new NotFoundException('Carga no encontrada'));
    expect(await revalidate(gone.service, { audience: { importId: 'i1' } })).toMatchObject({ ok: false, cause: 'OTHER' });
  });

  it('lo que falta en `missing` (huecos, archivo, carga sin confirmar) → OTHER con la lista; solo TEMPLATE en la lista cuenta como plantilla', async () => {
    expect(await revalidate(setup().service, { variables: {} })).toEqual({ ok: false, cause: 'OTHER', missing: ['VARIABLES'] });
  });

  it('un error que no es de «no existe» ni de «no es válido» sí se lanza (no se confunde con una definición mala)', async () => {
    const broken = setup();
    (broken.inbox.broadcastTemplate as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('base caída'));
    await expect(revalidate(broken.service)).rejects.toThrow('base caída');
  });
});

describe('preview con el tope de destinatarios (R45)', () => {
  const preview = (service: BroadcastDefinitionService) => TenantContext.run(owner, () => service.preview(body as never));

  it('con la audiencia justo en el tope pasa: dice el tope, no sobra nadie y no añade ningún faltante', async () => {
    const { service, limits } = setup({ recipients: 250, cap: 250 });
    expect(await preview(service)).toMatchObject({ missing: [], recipients: 250, cap: 250, over: 0 });
    expect(limits.recipientCap).toHaveBeenCalledWith('acc-1', 'c1');
  });

  it('con tope + 1 dice cuántos sobran y añade AUDIENCE_TOO_LARGE a lo que falta', async () => {
    const { service } = setup({ recipients: 251, cap: 250 });
    expect(await preview(service)).toMatchObject({ missing: ['AUDIENCE_TOO_LARGE'], recipients: 251, cap: 250, over: 1 });
  });

  it('conserva los otros faltantes y las exclusiones', async () => {
    const { service } = setup({ recipients: 6_000, cap: 5_000, template: { status: 'PENDING', structure: { unsupported: null, headerMedia: null, needsMedia: false, slots: [] } } });
    const out = await preview(service);
    expect(out.missing).toEqual(['TEMPLATE', 'AUDIENCE_TOO_LARGE']);
    expect(out.excluded).toEqual({ NO_IDENTIFIER: 1, OPTED_OUT: 0, BLOCKED: 0 });
    expect(out.over).toBe(1_000);
  });

  it('`inspect` (lo que usa crear y el reloj) no cambia: el tope se mira con la audiencia ya resuelta', async () => {
    const { service, limits } = setup({ recipients: 99_999, cap: 250 });
    expect((await inspect(service)).missing).toEqual([]);
    expect(limits.recipientCap).not.toHaveBeenCalled();
  });
});
