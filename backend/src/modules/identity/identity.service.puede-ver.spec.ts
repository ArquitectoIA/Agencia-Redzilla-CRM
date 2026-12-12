import { IdentityService } from './identity.service.js';

/** ¿Puede esta persona del equipo ver a este contacto? Misma regla que la ficha: el asesor solo ve lo suyo. */
const scope = (role: string, userId = 'u1') => ({ userId, accountId: 'A', role, isPlatformAdmin: false }) as never;
function montar(person: unknown) {
  const findFirst = vi.fn(async (_a: Record<string, any>) => person);
  const service = new IdentityService({ person: { findFirst } } as never, {} as never, {} as never, {} as never);
  return { service, findFirst };
}

describe('IdentityService.puedeVer', () => {
  it('la gerencia ve a cualquier contacto de su cuenta', async () => {
    const { service } = montar({ ownerId: 'otro', assignees: [] });
    expect(await service.puedeVer(scope('MANAGER'), 'p1')).toBe(true);
  });

  it('el asesor ve al contacto si es suyo, si está asignado a él o si no tiene dueño', async () => {
    expect(await montar({ ownerId: 'u1', assignees: [] }).service.puedeVer(scope('ADVISOR'), 'p1')).toBe(true);
    expect(await montar({ ownerId: 'otro', assignees: [{ userId: 'u1' }] }).service.puedeVer(scope('ADVISOR'), 'p1')).toBe(true);
    expect(await montar({ ownerId: null, assignees: [] }).service.puedeVer(scope('ADVISOR'), 'p1')).toBe(true);
  });

  it('el asesor NO ve el contacto de otra persona del equipo', async () => {
    expect(await montar({ ownerId: 'otro', assignees: [] }).service.puedeVer(scope('ADVISOR'), 'p1')).toBe(false);
  });

  it('un contacto de otra cuenta o inexistente no se ve', async () => {
    const m = montar(null);
    expect(await m.service.puedeVer(scope('OWNER'), 'p9')).toBe(false);
    expect(m.findFirst.mock.calls[0]![0].where).toEqual({ id: 'p9', accountId: 'A' });
  });
});
