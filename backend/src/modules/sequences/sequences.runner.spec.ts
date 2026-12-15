import { SequencesRunner } from './sequences.runner.js';

const DAY = 86_400_000;
const NOW = new Date('2026-12-15T12:00:00Z');

function setup(opts: { startedAt?: Date; lastInbound?: Date | null; windowOpen?: boolean; optedOut?: boolean; blocked?: boolean; canSend?: boolean; isActive?: boolean; stepIndex?: number; claimed?: number; deliverStatus?: string; template?: { sent: true } | { sent: false; reason: string } } = {}) {
  const steps = [
    { position: 0, waitDays: 0, text: 'Hola', templateName: 'hola_tpl', templateLanguage: 'es' },
    { position: 1, waitDays: 3, text: 'Seguimos', templateName: 'sigo_tpl', templateLanguage: null },
  ];
  const enrollment = { id: 'e1', accountId: 'a1', personId: 'p1', startedAt: opts.startedAt ?? new Date(NOW.getTime() - DAY), stepIndex: opts.stepIndex ?? 0, sequence: { isActive: opts.isActive ?? true, channelId: null, steps } };
  const updates: { where: Record<string, unknown>; data: Record<string, unknown> }[] = [];
  const prisma = {
    sequenceEnrollment: {
      updateMany: vi.fn(async (a: { where: Record<string, unknown>; data: Record<string, unknown> }) => {
        updates.push(a);
        // La primera llamada es la reclamación.
        return { count: updates.length === 1 ? (opts.claimed ?? 1) : 1 };
      }),
      findUniqueOrThrow: vi.fn(async () => enrollment),
    },
  };
  const inbox = {
    lastInboundOfPerson: vi.fn(async () => opts.lastInbound ?? null),
    chatForSequence: vi.fn(async () => ({ conversationId: 'c1', windowOpen: opts.windowOpen ?? false, lastInboundAt: null })),
    deliver: vi.fn(async () => ({ status: opts.deliverStatus ?? 'SENT', error: 'boom' })),
    sendTemplateForSystem: vi.fn(async () => opts.template ?? { sent: true }),
  };
  const identity = { sendability: vi.fn(async () => [{ personId: 'p1', optedOut: !!opts.optedOut, blocked: !!opts.blocked, hasIdentifier: true }]) };
  const tenancy = { canSendAutomatically: vi.fn(async () => opts.canSend ?? true) };
  const runner = new SequencesRunner(prisma as never, {} as never, inbox as never, identity as never, {} as never, tenancy as never);
  const last = () => updates.at(-1)!;
  return { runner, inbox, updates, last, prisma };
}

describe('SequencesRunner.processOne', () => {
  it('dentro de 24 h envía el texto y programa el siguiente paso con su espera en días', async () => {
    const t = setup({ windowOpen: true });
    expect(await t.runner.processOne('e1', NOW)).toBe(true);
    expect(t.inbox.deliver).toHaveBeenCalledWith('a1', 'c1', expect.objectContaining({ type: 'TEXT', body: 'Hola', clientId: 'sq:e1:0' }));
    expect(t.inbox.sendTemplateForSystem).not.toHaveBeenCalled();
    expect(t.last().data).toMatchObject({ stepIndex: 1, nextRunAt: new Date(NOW.getTime() + 3 * DAY) });
  });

  it('fuera de 24 h envía la plantilla de respaldo y no el texto', async () => {
    const t = setup({ windowOpen: false });
    expect(await t.runner.processOne('e1', NOW)).toBe(true);
    expect(t.inbox.sendTemplateForSystem).toHaveBeenCalledWith('a1', 'c1', 'hola_tpl', 'es');
    expect(t.inbox.deliver).not.toHaveBeenCalled();
  });

  it('el último paso deja la inscripción terminada', async () => {
    const t = setup({ windowOpen: true, stepIndex: 1 });
    await t.runner.processOne('e1', NOW);
    expect(t.last().data).toMatchObject({ status: 'COMPLETED' });
  });

  it('si el contacto escribió después de entrar, se detiene y no envía nada (aunque no llegara el aviso)', async () => {
    const t = setup({ lastInbound: new Date(NOW.getTime() - 3_600_000) });
    expect(await t.runner.processOne('e1', NOW)).toBe(false);
    expect(t.last().data).toMatchObject({ status: 'STOPPED', stopReason: 'REPLIED' });
    expect(t.inbox.deliver).not.toHaveBeenCalled();
    expect(t.inbox.sendTemplateForSystem).not.toHaveBeenCalled();
  });

  it('lo que escribió ANTES de entrar no la detiene', async () => {
    const t = setup({ lastInbound: new Date(NOW.getTime() - 5 * DAY), windowOpen: false });
    expect(await t.runner.processOne('e1', NOW)).toBe(true);
  });

  it('quien pidió no recibir más sale de la secuencia sin recibir nada', async () => {
    const t = setup({ optedOut: true });
    expect(await t.runner.processOne('e1', NOW)).toBe(false);
    expect(t.last().data).toMatchObject({ status: 'STOPPED', stopReason: 'OPTED_OUT' });
    expect(t.inbox.chatForSequence).not.toHaveBeenCalled();
  });

  it('un contacto bloqueado sale de la secuencia', async () => {
    const t = setup({ blocked: true });
    await t.runner.processOne('e1', NOW);
    expect(t.last().data).toMatchObject({ status: 'STOPPED', stopReason: 'BLOCKED' });
  });

  it('con la cuenta bloqueada no envía y deja la inscripción en pausa, sin sacar a nadie', async () => {
    const t = setup({ canSend: false });
    expect(await t.runner.processOne('e1', NOW)).toBe(false);
    expect(t.last().data).toEqual({ nextRunAt: new Date(NOW.getTime() + 3_600_000) });
    expect(t.inbox.chatForSequence).not.toHaveBeenCalled();
  });

  it('una secuencia apagada no envía ni cambia de paso', async () => {
    const t = setup({ isActive: false });
    expect(await t.runner.processOne('e1', NOW)).toBe(false);
    expect(t.inbox.deliver).not.toHaveBeenCalled();
    expect(t.last().data).not.toHaveProperty('stepIndex');
  });

  it('si otro reloj ya la reclamó, no envía', async () => {
    const t = setup({ claimed: 0 });
    expect(await t.runner.processOne('e1', NOW)).toBe(false);
    expect(t.inbox.chatForSequence).not.toHaveBeenCalled();
  });

  it('si la plantilla no sale, la inscripción falla con el motivo y no avanza', async () => {
    const t = setup({ template: { sent: false, reason: 'La plantilla tiene varios datos por completar' } });
    expect(await t.runner.processOne('e1', NOW)).toBe(false);
    expect(t.last().data).toMatchObject({ status: 'FAILED', lastError: 'La plantilla tiene varios datos por completar' });
  });

  it('si el texto no se entrega, falla con el motivo', async () => {
    const t = setup({ windowOpen: true, deliverStatus: 'FAILED' });
    await t.runner.processOne('e1', NOW);
    expect(t.last().data).toMatchObject({ status: 'FAILED', lastError: 'No se pudo entregar: boom' });
  });
});

describe('SequencesRunner.onMessage', () => {
  it('cuando el contacto responde detiene sus inscripciones activas', async () => {
    const updateMany = vi.fn(async () => ({ count: 2 }));
    const runner = new SequencesRunner({ sequenceEnrollment: { updateMany } } as never, {} as never, {} as never, {} as never, {} as never, {} as never);
    await runner.onMessage({ accountId: 'a1', payload: { personId: 'p1' } } as never);
    expect(updateMany).toHaveBeenCalledWith({ where: { accountId: 'a1', personId: 'p1', status: 'ACTIVE' }, data: expect.objectContaining({ status: 'STOPPED', stopReason: 'REPLIED' }) });
  });
});
