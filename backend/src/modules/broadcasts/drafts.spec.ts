import { ConflictException } from '@nestjs/common';
import { TenantContext, type TenantScope } from '../../common/context/tenant-context.js';
import { BroadcastDraftsService } from './drafts.service.js';
import { draftSchema } from './draft.schema.js';
import { HEADER_TEXT_MAX } from './variables.service.js';

const owner: TenantScope = { userId: 'u-owner', accountId: 'acc-1', role: 'OWNER', isPlatformAdmin: false };
const body = { name: 'Promo', channelId: 'c1', template: { name: 'saludo', language: 'es' }, variables: { 'body.1': { kind: 'TEXT' as const, text: 'Hola' } }, audience: { all: true as const } };

function setup(updated: number) {
  const prisma = { broadcast: { updateMany: vi.fn(async (_a: unknown) => ({ count: updated })) } };
  const broadcasts = { findVisible: vi.fn(async () => ({ id: 'b1', status: 'DRAFT' })), view: vi.fn((r: unknown) => r) };
  const channels = { findById: vi.fn(async () => ({ id: 'c1' })), idsInAccount: vi.fn(async (_a: string, ids: string[]) => ids) };
  const inbox = {
    broadcastTemplate: vi.fn(async () => ({ status: 'APPROVED', structure: { unsupported: null, headerMedia: null, needsMedia: false, slots: [{ key: 'body.1' }] } })),
    libraryFileKind: vi.fn(),
  };
  const audit = { log: vi.fn(async () => undefined) };
  const service = new BroadcastDraftsService(prisma as never, broadcasts as never, {} as never, inbox as never, channels as never, {} as never, {} as never, {} as never, audit as never);
  return { service, prisma, audit };
}

describe('drafts.update: la escritura va condicionada al estado', () => {
  it('el `where` del updateMany incluye cuenta y estado leído', async () => {
    const { service, prisma } = setup(1);
    await TenantContext.run(owner, () => service.update('b1', body));
    expect(prisma.broadcast.updateMany.mock.calls[0][0]).toMatchObject({ where: { id: 'b1', accountId: 'acc-1', status: 'DRAFT' } });
  });

  it('si el estado cambió entre la lectura y la escritura: 409 y no se escribe ni se audita nada más', async () => {
    const { service, audit } = setup(0);
    await expect(TenantContext.run(owner, () => service.update('b1', body))).rejects.toBeInstanceOf(ConflictException);
    expect(audit.log).not.toHaveBeenCalled();
  });
});

describe('draftSchema: largo de los textos de un hueco', () => {
  const withVars = (variables: unknown) => draftSchema.safeParse({ ...body, variables });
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
