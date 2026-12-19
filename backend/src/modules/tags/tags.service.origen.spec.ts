import { describe, expect, it, vi } from 'vitest';
import { TagsService } from './tags.service.js';

/** G2 · Lo que etiqueta la IA o un flujo queda en la auditoría de la cuenta, con quién lo hizo, y solo si la etiqueta se puso de verdad. */
describe('TagsService: etiquetas puestas por la IA o por un flujo', () => {
  const nuevo = (creadas = 1) => {
    const prisma = {
      tag: {
        findFirst: vi.fn(async () => ({ id: 't1', name: 'VIP' })),
        findMany: vi.fn(async () => [{ id: 't1', name: 'VIP' }]),
      },
      personTag: { createMany: vi.fn(async () => ({ count: creadas })) },
    };
    const audit = { logFor: vi.fn(async () => undefined) };
    const svc = new TagsService(prisma as never, { publish: vi.fn() } as never, audit as never);
    return { svc, audit };
  };

  it('la IA: anota la etiqueta como puesta por la IA, sin autor', async () => {
    const { svc, audit } = nuevo();
    await svc.tagPersonByNames('a1', 'p1', ['VIP'], 0.8, { kind: 'AI' });
    expect(audit.logFor).toHaveBeenCalledWith('a1', null, 'person.tag.added', 'Person', 'p1', { tag: 'VIP' }, { kind: 'AI' });
  });

  it('un flujo: anota la etiqueta como automática con el flujo que la puso (no como IA)', async () => {
    const { svc, audit } = nuevo();
    const origen = { kind: 'AUTOMATION' as const, sourceId: 'f1', sourceName: 'Bienvenida' };
    await svc.tagPersonByNames('a1', 'p1', ['VIP'], undefined, origen);
    expect(audit.logFor).toHaveBeenCalledWith('a1', null, 'person.tag.added', 'Person', 'p1', { tag: 'VIP' }, origen);
  });

  it('si la persona ya tenía la etiqueta no se anota nada', async () => {
    const { svc, audit } = nuevo(0);
    await svc.tagPersonByNames('a1', 'p1', ['VIP'], 0.8, { kind: 'AI' });
    expect(audit.logFor).not.toHaveBeenCalled();
  });

  it('sin origen (quien llama ya anota por su cuenta) no anota doble', async () => {
    const { svc, audit } = nuevo();
    await svc.tagPerson('a1', 'p1', 't1', 'MANUAL', { userId: 'u1' });
    expect(audit.logFor).not.toHaveBeenCalled();
  });
});
