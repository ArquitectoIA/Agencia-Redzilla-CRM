import { BroadcastSenderService, REASON, type ClaimedRow, type SendContext } from './sender.service.js';

/**
 * Piezas del `sender` que no necesitan la base: qué devuelve cuando el cierre falla y qué motivo guarda en la fila.
 * El comportamiento contra la base real (cierres condicionados, contadores) está en `test/broadcasts-engine.e2e-spec.ts`.
 */
const ctx: SendContext = { accountId: 'a1', broadcast: { id: 'b1', name: 'Promo', channelId: 'c1', templateName: 'saludo', templateLanguage: 'es' } };
const row: ClaimedRow = { id: 'r1', personId: 'p1', conversationId: 'chat1', values: {}, claimToken: 'tok' };

function build(over: { sendResult?: unknown; txFails?: boolean; sendability?: unknown } = {}) {
  const written: { recipient?: Record<string, unknown> }[] = [];
  const tx = {
    broadcastRecipient: { updateMany: vi.fn(async (args: { data: Record<string, unknown> }) => { written.push({ recipient: args.data }); return { count: 1 }; }) },
    broadcast: { updateMany: vi.fn(async () => ({ count: 1 })) },
  };
  const prisma = {
    broadcast: { findFirst: vi.fn(async () => ({ status: 'SENDING' })) },
    broadcastRecipient: { updateMany: vi.fn(async () => ({ count: 1 })) },
    $transaction: vi.fn(async (fn: (t: typeof tx) => unknown) => {
      if (over.txFails) throw new Error('la base se cayó');
      return fn(tx);
    }),
  };
  const inbox = { sendTemplateForBroadcast: vi.fn(async () => over.sendResult ?? { status: 'SENT', messageId: 'm1' }), ensureQuietConversation: vi.fn() };
  const identity = { sendability: vi.fn(async () => over.sendability ?? [{ optedOut: false, blocked: false, hasIdentifier: true }]) };
  const sender = new BroadcastSenderService(prisma as never, inbox as never, identity as never);
  return { sender, written, tx };
}

describe('sender: un fallo al cerrar la fila no rechaza el envío', () => {
  it('cierre de un envío aceptado que falla → ERROR (la fila queda SENDING para el reloj), no una promesa rechazada', async () => {
    const { sender } = build({ txFails: true });
    await expect(sender.send(ctx, row)).resolves.toBe('ERROR');
  });

  it('cierre de un fallo (baja) que falla → ERROR', async () => {
    const { sender } = build({ txFails: true, sendability: [{ optedOut: true, blocked: false, hasIdentifier: true }] });
    await expect(sender.send(ctx, row)).resolves.toBe('ERROR');
  });

  it('cierre de un envío rechazado por Meta que falla → ERROR', async () => {
    const { sender } = build({ txFails: true, sendResult: { status: 'FAILED', reason: 'x', errorCode: 131026 } });
    await expect(sender.send(ctx, row)).resolves.toBe('ERROR');
  });
});

describe('sender: el texto libre de Meta no se guarda en la fila (R6)', () => {
  it('un rechazo guarda un motivo fijo y el código, nunca el texto que devolvió Meta', async () => {
    const libre = '(#131026) Message undeliverable para +573001112233 Ana Pérez';
    const { sender, written } = build({ sendResult: { messageId: 'm1', status: 'FAILED', reason: libre, errorCode: 131026 } });
    await expect(sender.send(ctx, row)).resolves.toBe('FAILED');
    const data = written.map((w) => w.recipient).find((d) => d?.status === 'FAILED');
    expect(data).toMatchObject({ status: 'FAILED', reason: REASON.REJECTED_BY_WHATSAPP, metaCode: 131026 });
    expect(REASON.REJECTED_BY_WHATSAPP).toBe('rechazado por WhatsApp');
    expect(JSON.stringify(written)).not.toContain('undeliverable');
    expect(JSON.stringify(written)).not.toContain('573001112233');
  });

  it('un fallo sin código de Meta (no llegó a Meta) guarda otro motivo fijo, sin el texto', async () => {
    const { sender, written } = build({ sendResult: { status: 'FAILED', reason: 'texto libre con +573001112233' } });
    await sender.send(ctx, row);
    const data = written.map((w) => w.recipient).find((d) => d?.status === 'FAILED');
    expect(data).toMatchObject({ reason: REASON.SEND_FAILED });
    expect(JSON.stringify(written)).not.toContain('573001112233');
  });
});

describe('sender: chat que ya no existe', () => {
  it('si además falla el cierre devuelve ERROR en vez de rechazar', async () => {
    const { sender } = build({ txFails: true });
    const { NotFoundException } = await import('@nestjs/common');
    // El envío lanza NotFound (el chat desapareció) y el cierre posterior también falla.
    (sender as unknown as { inbox: { sendTemplateForBroadcast: () => Promise<never> } }).inbox.sendTemplateForBroadcast = async () => { throw new NotFoundException('x'); };
    await expect(sender.send(ctx, row)).resolves.toBe('ERROR');
  });
});

describe('sender: los pendientes nunca bajan de cero (T12)', () => {
  it('el cierre baja los pendientes solo si son más de cero, con la cuenta en el filtro', async () => {
    const { sender, tx } = build();
    await expect(sender.send(ctx, row)).resolves.toBe('SENT');
    const calls = tx.broadcast.updateMany.mock.calls.map((c) => c[0] as unknown as { where: Record<string, unknown>; data: Record<string, unknown> });
    const decrement = calls.find((c) => 'pendingCount' in c.data);
    expect(decrement).toEqual({ where: { id: 'b1', accountId: 'a1', pendingCount: { gt: 0 } }, data: { pendingCount: { decrement: 1 } } });
  });
});
