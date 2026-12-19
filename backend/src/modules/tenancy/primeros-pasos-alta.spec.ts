import { describe, expect, it, vi } from 'vitest';

vi.mock('./account-bootstrap.service.js', async (original) => ({ ...(await original<typeof import('./account-bootstrap.service.js')>()), createAccountDefaults: vi.fn(async () => undefined) }));

import { TenancyService } from './tenancy.service.js';

/** C2 · Toda cuenta nueva nace con la lista de primeros pasos encendida, por cualquiera de sus dos caminos de alta. */
function build() {
  const creadas: { data: Record<string, unknown> }[] = [];
  const tx = {
    agency: { upsert: vi.fn(async () => ({ id: 'ag1' })) },
    account: { create: vi.fn(async (args: { data: Record<string, unknown> }) => (creadas.push(args), { id: 'a1' })) },
    user: { findMany: vi.fn(async () => []), create: vi.fn(async () => ({ id: 'u1' })), findFirst: vi.fn(async () => null), findUnique: vi.fn(async () => null) },
    membership: { create: vi.fn(async () => ({})) },
    invitation: { create: vi.fn(async () => ({})) },
  };
  const prisma = { $transaction: vi.fn(async (fn: (t: typeof tx) => unknown) => fn(tx)), account: { count: vi.fn(async () => 0) } };
  const crypto = { randomToken: () => 'token-de-prueba-largo', sha256: (s: string) => `h-${s}` };
  const passwords = { hash: vi.fn(async () => 'hash') };
  const audit = { log: vi.fn(async () => undefined), logPlatform: vi.fn(async () => undefined), logFor: vi.fn(async () => undefined) };
  const bootstrap = { bootstrap: vi.fn(async () => undefined) };
  const service = new TenancyService(prisma as never, crypto as never, passwords as never, audit as never, bootstrap as never, {} as never);
  return { service, creadas };
}

describe('Alta de cuentas y primeros pasos (C2)', () => {
  it('la cuenta que crea el panel (por invitación) nace con los primeros pasos encendidos', async () => {
    const { service, creadas } = build();
    await service.createAccount({ agencyId: 'ag1', name: 'Negocio', slug: 'negocio', ownerEmail: 'a@b.co', ownerName: 'Ana' } as never, 'op1');
    expect(creadas).toHaveLength(1);
    expect(creadas[0]!.data.primerosPasosActivos).toBe(true);
  });

  it('la cuenta que crea el panel con contraseña nace con los primeros pasos encendidos', async () => {
    const { service, creadas } = build();
    await service.createAccount({ agencyId: 'ag1', name: 'Negocio', slug: 'negocio', ownerEmail: 'a@b.co', ownerName: 'Ana', ownerPassword: 'Redzy2026!' } as never, 'op1');
    expect(creadas[0]!.data.primerosPasosActivos).toBe(true);
  });

  it('la cuenta que se registra sola nace con los primeros pasos encendidos', async () => {
    const { service, creadas } = build();
    await service.createSelfServiceAccount({ email: 'a@b.co', businessName: 'Negocio', passwordHash: null }, async () => undefined);
    expect(creadas[0]!.data.primerosPasosActivos).toBe(true);
  });
});
