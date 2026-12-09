import { IdentityService } from './identity.service.js';

/** Usuario de WhatsApp: se anota para mostrarlo; un cambio retira el anterior; nunca reconoce a nadie. */
function montar(existente: { id: string; personId: string; retiredAt: Date | null } | null = null) {
  const tx = {
    personIdentifier: {
      findUnique: vi.fn(async () => existente),
      create: vi.fn(async () => ({})),
      update: vi.fn(async () => ({})),
      updateMany: vi.fn(async () => ({ count: 0 })),
    },
  };
  const prisma = { $transaction: vi.fn(async (fn: (t: typeof tx) => Promise<unknown>) => fn(tx)) };
  return { tx, service: new IdentityService(prisma as never, {} as never, {} as never, {} as never) };
}

describe('IdentityService.recordUsername', () => {
  it('busca el usuario con la clave completa: cuenta + tipo + valor + alcance vacío', async () => {
    const { service, tx } = montar();
    await service.recordUsername('acc', 'p1', 'ana.gomez');
    expect(tx.personIdentifier.findUnique).toHaveBeenCalledWith({ where: { accountId_type_value_scope: { accountId: 'acc', type: 'WA_USERNAME', value: 'ana.gomez', scope: '' } } });
  });

  it('guarda el usuario nuevo en minúsculas y sin la @', async () => {
    const { service, tx } = montar();
    expect(await service.recordUsername('acc', 'p1', '  @Ana.Gomez_9 ')).toBe(true);
    expect(tx.personIdentifier.create).toHaveBeenCalledWith({ data: { accountId: 'acc', type: 'WA_USERNAME', value: 'ana.gomez_9', scope: '', personId: 'p1', method: 'EXACT' } });
  });

  it('si la persona cambió de usuario, retira el anterior (y solo los suyos, no el nuevo)', async () => {
    const { service, tx } = montar();
    await service.recordUsername('acc', 'p1', 'nuevo.usuario');
    expect(tx.personIdentifier.updateMany).toHaveBeenCalledWith({
      where: { accountId: 'acc', personId: 'p1', type: 'WA_USERNAME', retiredAt: null, NOT: { value: 'nuevo.usuario' } },
      data: { retiredAt: expect.any(Date) },
    });
  });

  it('si ya lo tiene vigente no crea otro ni lo mueve', async () => {
    const { service, tx } = montar({ id: 'i1', personId: 'p1', retiredAt: null });
    await service.recordUsername('acc', 'p1', 'ana.gomez');
    expect(tx.personIdentifier.create).not.toHaveBeenCalled();
    expect(tx.personIdentifier.update).not.toHaveBeenCalled();
  });

  it('si lo había dejado y vuelve a usarlo, lo reactiva', async () => {
    const { service, tx } = montar({ id: 'i1', personId: 'p1', retiredAt: new Date('2026-01-01') });
    await service.recordUsername('acc', 'p1', 'ana.gomez');
    expect(tx.personIdentifier.update).toHaveBeenCalledWith({ where: { id: 'i1' }, data: { personId: 'p1', retiredAt: null } });
  });

  it('si el usuario figuraba en otra persona (lo dejó libre), pasa a esta', async () => {
    const { service, tx } = montar({ id: 'i9', personId: 'otra', retiredAt: null });
    await service.recordUsername('acc', 'p1', 'ana.gomez');
    expect(tx.personIdentifier.update).toHaveBeenCalledWith({ where: { id: 'i9' }, data: { personId: 'p1', retiredAt: null } });
  });

  it.each(['', '   ', 'ab', 'con espacio', 'ñandú', 'a'.repeat(36), 'Hola!', '@@x.y'])('no guarda un texto que no tiene el formato de Meta: «%s»', async (malo) => {
    const { service, tx } = montar();
    expect(await service.recordUsername('acc', 'p1', malo)).toBe(false);
    expect(tx.personIdentifier.create).not.toHaveBeenCalled();
  });

  it('acepta los extremos: 3 y 35 caracteres', async () => {
    const { service } = montar();
    expect(await service.recordUsername('acc', 'p1', 'abc')).toBe(true);
    expect(await service.recordUsername('acc', 'p1', 'a'.repeat(35))).toBe(true);
  });
});
