import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { auditQuery, AuditController } from './audit.controller.js';

vi.mock('../../common/context/tenant-context.js', () => ({ TenantContext: { current: () => ({ accountId: 'a1' }) } }));

describe('auditQuery', () => {
  it('se puede describir en JSON Schema (el servidor arma su documentación al arrancar)', () => {
    expect(() => z.toJSONSchema(auditQuery)).not.toThrow();
  });

  it('acepta fechas ISO y rechaza lo que no es fecha, un tipo inventado o la plataforma', () => {
    expect(auditQuery.safeParse({ from: '2027-01-01T00:00:00.000Z', to: '2027-01-31T23:59:59.999Z' }).success).toBe(true);
    expect(auditQuery.safeParse({ from: 'ayer' }).success).toBe(false);
    expect(auditQuery.safeParse({ type: 'inventado' }).success).toBe(false);
    expect(auditQuery.safeParse({ kind: 'PLATFORM' }).success).toBe(false);
    expect(auditQuery.safeParse({ take: 500 }).success).toBe(false);
  });
});

describe('AuditController', () => {
  it('pide siempre la auditoría de la cuenta de la sesión, con las fechas ya convertidas', async () => {
    const audit = { listForAccount: vi.fn(async () => ({ items: [], nextCursor: null })) };
    await new AuditController(audit as never).list({ actorId: 'u1', from: '2027-01-01T00:00:00.000Z', to: '2027-01-02T00:00:00.000Z' } as never);
    expect(audit.listForAccount).toHaveBeenCalledWith('a1', { actorId: 'u1', from: new Date('2027-01-01T00:00:00.000Z'), to: new Date('2027-01-02T00:00:00.000Z') });
  });
});
