import { PrimerContactoService } from './primer-contacto.service.js';
import { TenantContext } from '../../common/context/tenant-context.js';

const pos = { x: 0, y: 0 };
const grafo = (action: 'send_template' | 'send_message') => ({
  nodes: [
    { id: 't', position: pos, data: { kind: 'trigger' } },
    { id: 'a', position: pos, data: { kind: 'action', action, templateName: 'saludo', templateLanguage: 'es', text: 'hola' } },
  ],
  edges: [{ id: 'e', source: 't', target: 'a' }],
});
const sinEscribir = { applies: true, expiresAt: null, isOpen: false };

function setup(f: { window?: object; canSend?: boolean; templates?: object[]; recent?: { status: string; log: { result: string }[] }[]; nombre?: string | null; run?: { ok: boolean; reason?: string; aviso?: string } } = {}) {
  const conversation = { window: f.window ?? sinEscribir, send: { canSend: f.canSend ?? true, reason: f.canSend === false ? 'BLOCKED' : 'WINDOW_CLOSED' }, person: { name: f.nombre === undefined ? 'Ana' : f.nombre } };
  const prisma = {
    automation: {
      findMany: vi.fn(async (_a: unknown) => [
        { id: 'bueno', name: 'Bienvenida', graph: grafo('send_template') },
        { id: 'malo', name: 'Texto', graph: grafo('send_message') },
      ]),
    },
    automationRun: { findMany: vi.fn(async (_a: unknown) => f.recent ?? []) },
  };
  const inbox = {
    get: vi.fn(async (_id: string) => conversation),
    sendableTemplates: vi.fn(async (_id: string) => f.templates ?? [{ name: 'saludo', language: 'es', structure: { slots: [] } }]),
    addSystemNote: vi.fn(async (..._a: unknown[]) => undefined),
  };
  const engine = { runFirstContact: vi.fn(async (..._a: unknown[]) => f.run ?? { ok: true }) };
  const service = new PrimerContactoService(prisma as never, inbox as never, engine as never);
  const as = <T>(fn: () => Promise<T>) => TenantContext.run({ userId: 'u1', accountId: 'acc-1', role: 'ADVISOR', isPlatformAdmin: false }, fn);
  return { service, prisma, inbox, engine, as };
}

describe('Primer contacto: flujos al momento', () => {
  it('solo ofrece los flujos que empiezan con una plantilla que se puede enviar sola, y solo de su cuenta', async () => {
    const { service, as, prisma } = setup();
    expect(await as(() => service.flows('c1'))).toEqual([{ id: 'bueno', name: 'Bienvenida' }]);
    expect(prisma.automation.findMany.mock.calls[0][0]).toMatchObject({ where: { accountId: 'acc-1', isActive: true } });
  });

  it.each([
    ['la plantilla no sale por este canal', { templates: [] }],
    ['pide un archivo', { templates: [{ name: 'saludo', language: 'es', structure: { slots: [], needsMedia: true } }] }],
    ['pide varios datos', { templates: [{ name: 'saludo', language: 'es', structure: { slots: [{}, {}] } }] }],
    ['pide el nombre y no lo hay', { templates: [{ name: 'saludo', language: 'es', structure: { slots: [{}] } }], nombre: null }],
  ])('no ofrece el flujo si %s', async (_caso, f) => {
    const { service, as } = setup(f);
    expect(await as(() => service.flows('c1'))).toEqual([]);
  });

  it('un paso sin idioma con la plantilla en varios idiomas no se ofrece: el envío la rechazaría', async () => {
    const { service, as, prisma } = setup({ templates: [{ name: 'saludo', language: 'es', structure: { slots: [] } }, { name: 'saludo', language: 'en', structure: { slots: [] } }] });
    const sinIdioma = grafo('send_template');
    delete (sinIdioma.nodes[1]!.data as { templateLanguage?: string }).templateLanguage;
    prisma.automation.findMany.mockResolvedValueOnce([{ id: 'x', name: 'Sin idioma', graph: sinIdioma }]);
    expect(await as(() => service.flows('c1'))).toEqual([]);
  });

  it('lanza el flujo al momento y deja la nota en el chat', async () => {
    const { service, as, engine, inbox } = setup();
    await as(() => service.run('c1', 'bueno'));
    expect(engine.runFirstContact).toHaveBeenCalledWith('acc-1', 'bueno', 'c1');
    expect(inbox.addSystemNote).toHaveBeenCalledWith('acc-1', 'c1', '⚡ Flujo iniciado: Bienvenida');
  });

  it.each([
    ['ya escribió (ventana cerrada)', { window: { applies: true, expiresAt: new Date(0), isOpen: false } }],
    ['la ventana está abierta', { window: { applies: true, expiresAt: new Date(Date.now() + 1000), isOpen: true } }],
    ['el canal no tiene ventana', { window: { applies: false, expiresAt: null, isOpen: true } }],
    ['no se le puede escribir', { canSend: false }],
  ])('no lanza nada si %s', async (_caso, f) => {
    const { service, as, engine } = setup(f);
    await expect(as(() => service.run('c1', 'bueno'))).rejects.toMatchObject({ status: 422 });
    expect(engine.runFirstContact).not.toHaveBeenCalled();
  });

  it('no lanza un flujo que no está en la lista (de texto libre o de otra cuenta)', async () => {
    const { service, as, engine } = setup();
    await expect(as(() => service.run('c1', 'malo'))).rejects.toMatchObject({ status: 422 });
    await expect(as(() => service.run('c1', 'ajeno'))).rejects.toMatchObject({ status: 422 });
    expect(engine.runFirstContact).not.toHaveBeenCalled();
  });

  it('no lo manda dos veces: ni recién lanzado ni con dos toques a la vez', async () => {
    const reciente = setup({ recent: [{ status: 'FAILED', log: [{ result: 'plantilla enviada' }, { result: 'error: webhook' }] }] });
    await expect(reciente.as(() => reciente.service.run('c1', 'bueno'))).rejects.toMatchObject({ status: 409 });
    expect(reciente.engine.runFirstContact).not.toHaveBeenCalled();

    const doble = setup();
    const res = await doble.as(() => Promise.allSettled([doble.service.run('c1', 'bueno'), doble.service.run('c1', 'bueno')]));
    expect(res.map((r) => r.status).sort()).toEqual(['fulfilled', 'rejected']);
    expect(doble.engine.runFirstContact).toHaveBeenCalledTimes(1);
  });

  it('un intento en el que la plantilla no salió no bloquea volver a intentarlo', async () => {
    const { service, as, engine } = setup({ recent: [{ status: 'COMPLETED', log: [{ result: 'plantilla no enviada: no está aprobada' }] }] });
    await as(() => service.run('c1', 'bueno'));
    expect(engine.runFirstContact).toHaveBeenCalledTimes(1);
  });

  it('si la plantilla salió y falló un paso posterior, cuenta como iniciado y lo avisa en el chat', async () => {
    const { service, as, inbox } = setup({ run: { ok: true, aviso: 'El flujo se detuvo: sin conexión' } });
    expect(await as(() => service.run('c1', 'bueno'))).toEqual({ ok: true });
    expect(inbox.addSystemNote).toHaveBeenCalledWith('acc-1', 'c1', '⚠️ La plantilla salió, pero el flujo no terminó. El flujo se detuvo: sin conexión');
  });

  it('si la plantilla no sale, lo dice y no anota el flujo como iniciado', async () => {
    const { service, as, inbox } = setup({ run: { ok: false, reason: 'No se pudo entregar: número inválido' } });
    await expect(as(() => service.run('c1', 'bueno'))).rejects.toMatchObject({ status: 422, message: 'No se pudo entregar: número inválido' });
    expect(inbox.addSystemNote).not.toHaveBeenCalled();
  });
});
