import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll } from 'vitest';
import { CryptoService } from '../../infrastructure/crypto/crypto.service.js';
import type { DomainEventEnvelope } from './domain-events.js';
import { WebhookDeliveryService } from './webhook-delivery.service.js';
import { FAILING_AFTER } from './webhook-events.js';

vi.mock('../../config/env.js', () => ({ env: () => ({ ENCRYPTION_KEY: Buffer.alloc(32, 7).toString('base64') }) }));

const event: DomainEventEnvelope = { eventId: 'e1', accountId: 'acc-1', type: 'contact.created', occurredAt: '2026-12-05T10:00:00.000Z', payload: { personId: 'p1' } };

function setup(consecutiveAfterUpdate = 1, description: string | null = 'Mi ERP') {
  const prisma = {
    webhookDelivery: { create: vi.fn(async () => ({})), deleteMany: vi.fn(async () => ({ count: 0 })) },
    webhookSubscription: {
      updateMany: vi.fn(async () => ({ count: 1 })),
      update: vi.fn(async ({ data }: { data: { consecutiveFailures?: unknown } }) => (data.consecutiveFailures ? { consecutiveFailures: consecutiveAfterUpdate, failingSince: null, description, url: 'https://hooks.ejemplo.co/ruta/con-clave' } : {})),
    },
    auditLog: { create: vi.fn(async () => ({})) },
  };
  const events = { publish: vi.fn(async () => ({})) };
  const crypto = new CryptoService();
  const service = new WebhookDeliveryService(prisma as never, crypto, events as never);
  return { prisma, crypto, service, events };
}

describe('WebhookDeliveryService', () => {
  let server: http.Server;
  let url: string;
  let status = 200;
  const seen: { headers: http.IncomingHttpHeaders; body: string }[] = [];

  beforeAll(async () => {
    server = http.createServer((req, res) => {
      let body = '';
      req.on('data', (c) => (body += c));
      req.on('end', () => {
        seen.push({ headers: req.headers, body });
        res.writeHead(status).end();
      });
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/hook`;
  });
  afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

  it('firma el cuerpo con el secreto descifrado y lo anota como entrega buena', async () => {
    status = 200;
    const { service, crypto, prisma } = setup();
    service.sendOptions = { allowPrivateForTests: true };
    const stored = crypto.encrypt('whsec_abc');
    const result = await service.deliver({ id: 'w1', accountId: 'acc-1', url, secret: stored }, event);
    expect(result.ok).toBe(true);
    const sent = seen.at(-1)!;
    expect(sent.headers['x-redzy-signature']).toBe(`sha256=${crypto.hmacSha256Hex('whsec_abc', sent.body)}`);
    expect(sent.headers['x-redzy-event']).toBe('contact.created');
    expect(prisma.webhookDelivery.create).toHaveBeenCalledWith({ data: expect.objectContaining({ accountId: 'acc-1', subscriptionId: 'w1', eventType: 'contact.created', success: true, statusCode: 200, isTest: false }) });
    expect(prisma.webhookSubscription.updateMany).toHaveBeenCalledWith(expect.objectContaining({ data: { consecutiveFailures: 0, failingSince: null } }));
  });

  it('un secreto anterior a E3 (en claro) se lee igual', async () => {
    status = 200;
    const { service, crypto } = setup();
    service.sendOptions = { allowPrivateForTests: true };
    await service.deliver({ id: 'w1', accountId: 'acc-1', url, secret: 'secreto-viejo-en-claro' }, event);
    const sent = seen.at(-1)!;
    expect(sent.headers['x-redzy-signature']).toBe(`sha256=${crypto.hmacSha256Hex('secreto-viejo-en-claro', sent.body)}`);
  });

  it('un fallo se anota y suma; al llegar al límite se marca como fallando y se deja en la auditoría', async () => {
    status = 500;
    const { service, prisma, events } = setup(FAILING_AFTER);
    service.sendOptions = { allowPrivateForTests: true };
    const result = await service.deliver({ id: 'w1', accountId: 'acc-1', url, secret: 'x' }, event);
    expect(result).toMatchObject({ ok: false, statusCode: 500 });
    expect(prisma.webhookDelivery.create).toHaveBeenCalledWith({ data: expect.objectContaining({ success: false, statusCode: 500 }) });
    expect(prisma.webhookSubscription.updateMany).toHaveBeenCalledWith({ where: { id: 'w1', failingSince: null }, data: { failingSince: expect.any(Date) } });
    expect(events.publish).toHaveBeenCalledWith('acc-1', 'webhook.failing', { subscriptionId: 'w1', label: 'Mi ERP', consecutiveFailures: FAILING_AFTER });
    expect(prisma.auditLog.create).toHaveBeenCalledWith({ data: expect.objectContaining({ action: 'webhook.failing', accountId: 'acc-1', entityId: 'w1' }) });
  });

  it('sin nombre, el aviso lleva solo el sitio (la ruta puede llevar claves) y no se repite si otro ya puso la marca', async () => {
    status = 500;
    const { service, prisma, events } = setup(FAILING_AFTER, null);
    service.sendOptions = { allowPrivateForTests: true };
    await service.deliver({ id: 'w1', accountId: 'acc-1', url, secret: 'x' }, event);
    expect(events.publish).toHaveBeenCalledWith('acc-1', 'webhook.failing', expect.objectContaining({ label: 'hooks.ejemplo.co' }));
    events.publish.mockClear();
    prisma.webhookSubscription.updateMany.mockResolvedValueOnce({ count: 0 });
    await service.deliver({ id: 'w1', accountId: 'acc-1', url, secret: 'x' }, event);
    expect(events.publish).not.toHaveBeenCalled();
  });

  it('antes del límite solo suma, sin marcar', async () => {
    status = 500;
    const { service, prisma } = setup(FAILING_AFTER - 1);
    service.sendOptions = { allowPrivateForTests: true };
    await service.deliver({ id: 'w1', accountId: 'acc-1', url, secret: 'x' }, event);
    expect(prisma.auditLog.create).not.toHaveBeenCalled();
  });

  it('una prueba a mano que falla se anota pero no cuenta para «fallando»', async () => {
    status = 500;
    const { service, prisma } = setup();
    service.sendOptions = { allowPrivateForTests: true };
    await service.deliver({ id: 'w1', accountId: 'acc-1', url, secret: 'x' }, event, { isTest: true });
    expect(prisma.webhookDelivery.create).toHaveBeenCalledWith({ data: expect.objectContaining({ isTest: true, success: false }) });
    expect(prisma.webhookSubscription.update).not.toHaveBeenCalled();
  });

  it('no sale a una dirección interna: queda anotado como bloqueado', async () => {
    const { service, prisma } = setup();
    const result = await service.deliver({ id: 'w1', accountId: 'acc-1', url: 'http://169.254.169.254/latest', secret: 'x' }, event);
    expect(result).toMatchObject({ ok: false, blocked: true });
    expect(prisma.webhookDelivery.create).toHaveBeenCalledWith({ data: expect.objectContaining({ success: false, statusCode: null }) });
  });

  it('si no se puede anotar la entrega, no lanza error', async () => {
    status = 200;
    const { service, prisma } = setup();
    service.sendOptions = { allowPrivateForTests: true };
    prisma.webhookDelivery.create.mockRejectedValueOnce(new Error('base caída'));
    await expect(service.deliver({ id: 'w1', accountId: 'acc-1', url, secret: 'x' }, event)).resolves.toMatchObject({ ok: true });
  });
});
