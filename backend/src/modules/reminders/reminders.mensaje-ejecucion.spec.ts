import { RemindersService } from './reminders.service.js';

/**
 * El programador manda el siguiente mensaje a su hora, una sola vez. Si el cliente escribió antes, no sale y queda dicho;
 * si falla, queda dicho en el chat y el chat vuelve a verse como no leído para quien lo programó.
 */
const ahora = new Date('2026-12-11T10:00:00Z');

const texto = (extra: Record<string, unknown> = {}) => ({
  id: 'r1', accountId: 'acc-1', conversationId: 'c1', createdById: 'u1', runAt: new Date('2026-12-11T09:59:00Z'), createdAt: new Date('2026-12-10T18:00:00Z'),
  kind: 'TEXT', body: 'Hola, ¿pudo revisar la propuesta?', label: 'Hola, ¿pudo revisar la propuesta?', automationId: null, templateName: null, templateLanguage: null, status: 'PENDING', ...extra,
});

function setup(f: { due?: Record<string, unknown>[]; stale?: Record<string, unknown>[]; claim?: number } = {}) {
  const update = vi.fn(async (_a: Record<string, unknown>) => ({}));
  const updateMany = vi.fn(async (_a: Record<string, any>) => ({ count: f.claim ?? 1 }));
  const findMany = vi.fn(async (args: Record<string, any>) => (args.where.status === 'SENDING' ? (f.stale ?? []) : args.where.status === 'PENDING' ? (f.due ?? [texto()]) : []));
  const prisma = { account: { findMany: vi.fn(async () => []) }, scheduledReminder: { update, updateMany, findMany, groupBy: vi.fn(async () => []) }, message: { findFirst: vi.fn(async () => null) } };
  const inbox = {
    scheduledTextWasSent: vi.fn(async (..._a: unknown[]) => false),
    sendScheduledText: vi.fn(async (..._a: unknown[]) => ({ sent: true }) as { sent: true } | { sent: false; reason: string; clienteRespondio?: true }),
    addSystemNote: vi.fn(async () => ({})),
    markUnreadFor: vi.fn(async () => undefined),
    emitConversation: vi.fn(async () => undefined),
  };
  const engine = { runManually: vi.fn() };
  const service = new RemindersService(prisma as never, inbox as never, engine as never, {} as never);
  return { service, update, updateMany, inbox, engine };
}

describe('Ejecutar el siguiente mensaje a su hora', () => {
  it('lo envía una sola vez, como la persona que lo programó, y lo deja enviado', async () => {
    const { service, inbox, update } = setup();
    expect(await service.runDue(ahora)).toBe(1);
    expect(inbox.sendScheduledText).toHaveBeenCalledTimes(1);
    expect(inbox.sendScheduledText).toHaveBeenCalledWith('acc-1', 'u1', 'c1', 'Hola, ¿pudo revisar la propuesta?', 'r1', new Date('2026-12-10T18:00:00Z'));
    expect(update.mock.calls[0][0]).toMatchObject({ where: { id: 'r1' }, data: { status: 'SENT', error: null } });
  });

  it('no deja una nota de «enviado»: el mensaje ya se ve en el chat', async () => {
    const { service, inbox } = setup();
    await service.runDue(ahora);
    expect(inbox.addSystemNote).not.toHaveBeenCalled();
  });

  it('si otro servidor ya lo tomó, aquí no se envía (no sale dos veces)', async () => {
    const { service, inbox } = setup({ claim: 0 });
    expect(await service.runDue(ahora)).toBe(0);
    expect(inbox.sendScheduledText).not.toHaveBeenCalled();
  });

  it('se toma con una condición de «sigue pendiente»', async () => {
    const { service, updateMany } = setup();
    await service.runDue(ahora);
    expect(updateMany).toHaveBeenCalledWith({ where: { id: 'r1', status: 'PENDING' }, data: { status: 'SENDING', claimedAt: ahora } });
  });

  it('si falla, queda fallido con el motivo, una nota en el chat y el chat como no leído para quien lo programó', async () => {
    const { service, inbox, update } = setup();
    inbox.sendScheduledText.mockResolvedValue({ sent: false, reason: 'No se envió porque la ventana de 24 h cerró. Envía una plantilla.' });
    await service.runDue(ahora);
    expect(update.mock.calls[0][0]).toMatchObject({ data: { status: 'FAILED', error: 'No se envió porque la ventana de 24 h cerró. Envía una plantilla.' } });
    const nota = (inbox.addSystemNote.mock.calls[0] as unknown as string[])[2];
    expect(nota).toContain('mensaje programado');
    expect(nota).toContain('la ventana de 24 h cerró');
    expect(inbox.markUnreadFor).toHaveBeenCalledWith('acc-1', 'u1', 'c1');
    expect(inbox.emitConversation).toHaveBeenCalledWith('acc-1', 'c1');
  });

  it('si el cliente escribió antes, queda cancelado con una nota y no se marca como fallo', async () => {
    const { service, inbox, update } = setup();
    inbox.sendScheduledText.mockResolvedValue({ sent: false, reason: 'El cliente respondió', clienteRespondio: true });
    await service.runDue(ahora);
    expect(update.mock.calls[0][0]).toMatchObject({ where: { id: 'r1' }, data: { status: 'CANCELED' } });
    expect(inbox.addSystemNote).toHaveBeenCalledWith('acc-1', 'c1', '⏰ Se canceló el mensaje programado porque el cliente respondió');
    expect(inbox.markUnreadFor).not.toHaveBeenCalled();
  });

  it('si el envío revienta, también queda fallido con el motivo', async () => {
    const { service, inbox, update } = setup();
    inbox.sendScheduledText.mockRejectedValue(new Error('sin conexión'));
    await service.runDue(ahora);
    expect(update.mock.calls[0][0]).toMatchObject({ data: { status: 'FAILED', error: 'sin conexión' } });
  });

  it('uno que quedó «enviándose» por un reinicio no se repite: pasa a fallido y se avisa', async () => {
    const { service, inbox, update } = setup({ stale: [texto({ status: 'SENDING', claimedAt: new Date('2026-12-11T09:30:00Z') })], due: [] });
    await service.runDue(ahora);
    expect(inbox.sendScheduledText).not.toHaveBeenCalled();
    expect(update.mock.calls[0][0]).toMatchObject({ data: { status: 'FAILED' } });
    expect((inbox.addSystemNote.mock.calls[0] as unknown as string[])[2]).toContain('mensaje programado');
  });

  it('si el corte llegó después de enviarlo, no se avisa un fallo que no ocurrió: se anota como enviado', async () => {
    const { service, inbox, update } = setup({ stale: [texto({ status: 'SENDING', claimedAt: new Date('2026-12-11T09:30:00Z') })], due: [] });
    inbox.scheduledTextWasSent.mockResolvedValue(true);
    await service.runDue(ahora);
    expect(inbox.scheduledTextWasSent).toHaveBeenCalledWith('acc-1', 'c1', 'r1');
    expect(update.mock.calls[0][0]).toMatchObject({ where: { id: 'r1' }, data: { status: 'SENT', error: null } });
    expect(inbox.addSystemNote).not.toHaveBeenCalled();
    expect(inbox.markUnreadFor).not.toHaveBeenCalled();
    expect(inbox.sendScheduledText).not.toHaveBeenCalled();
  });

  it('un recordatorio de plantilla o de flujo interrumpido sigue pasando a fallido sin buscar ningún mensaje de texto', async () => {
    const { service, inbox, update } = setup({ stale: [texto({ kind: 'TEMPLATE', body: null, status: 'SENDING', claimedAt: new Date('2026-12-11T09:30:00Z') })], due: [] });
    await service.runDue(ahora);
    expect(inbox.scheduledTextWasSent).not.toHaveBeenCalled();
    expect(update.mock.calls[0][0]).toMatchObject({ data: { status: 'FAILED' } });
  });

  it('los recordatorios de plantilla y de flujo siguen como siempre (no pasan por el envío de texto)', async () => {
    const { service, inbox } = setup({ due: [texto({ kind: 'FLOW', automationId: 'a1', body: null, label: 'Bienvenida' })] });
    (service as unknown as { engine: { runManually: unknown } }).engine.runManually = vi.fn(async () => ({ ok: true }));
    await service.runDue(ahora);
    expect(inbox.sendScheduledText).not.toHaveBeenCalled();
    expect(inbox.addSystemNote).toHaveBeenCalledWith('acc-1', 'c1', '⏰ Recordatorio enviado: Bienvenida');
  });
});
