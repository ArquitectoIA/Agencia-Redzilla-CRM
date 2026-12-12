/**
 * Carreras de las llamadas contra Postgres real (plan llamadas-fase-1-entrantes, T005 y T006; AC6).
 * Lo que la prueba unitaria imita con una base falsa, aquí lo decide la base de verdad: solo uno gana la reclamación.
 * Requiere Postgres de docker-compose con las migraciones aplicadas y datos de demostración (`pnpm db:seed`).
 */
import 'dotenv/config';
import { ConflictException } from '@nestjs/common';
import { PrismaService } from '../src/infrastructure/prisma/prisma.service.js';
import { CallsService } from '../src/modules/calls/calls.service.js';

describe('Carreras de las llamadas contra Postgres (T005, T006)', () => {
  const prisma = new PrismaService();
  let base: { accountId: string; channelId: string; conversationId: string; personId: string };
  const creadas: string[] = [];

  const accion = vi.fn(async (..._a: unknown[]) => undefined);
  const actualizarFila = vi.fn(async (..._a: unknown[]) => undefined);
  const toAccount = vi.fn();
  let service: CallsService;
  const persona = (userId: string) => ({ userId, accountId: base.accountId, role: 'ADVISOR' as const, isPlatformAdmin: false });

  const nueva = async (externalId: string) => {
    const c = await prisma.call.create({ data: { ...base, externalId, startedAt: new Date(), status: 'RINGING', sdpOffer: 'v=0 oferta' } });
    creadas.push(c.id);
    return c;
  };

  beforeAll(async () => {
    await prisma.$connect();
    const c = await prisma.conversation.findFirstOrThrow({ orderBy: { createdAt: 'asc' }, select: { id: true, accountId: true, channelId: true, personId: true } });
    base = { accountId: c.accountId, channelId: c.channelId, conversationId: c.id, personId: c.personId };
    const channels = { findById: vi.fn(async () => ({ id: base.channelId, accountId: base.accountId, type: 'WHATSAPP', externalId: '1', settings: {} })), accionDeLlamada: accion };
    service = new CallsService(prisma, { actualizarFilaLlamada: actualizarFila } as never, {} as never, {} as never, channels as never, { toAccount, toUser: vi.fn() } as never, { add: vi.fn(async () => undefined) } as never, { publish: vi.fn(async () => undefined) } as never);
  });

  afterEach(async () => {
    accion.mockClear();
    actualizarFila.mockClear();
    toAccount.mockClear();
    await prisma.call.deleteMany({ where: { id: { in: creadas.splice(0) } } });
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('con ocho personas contestando a la vez, una sola se queda con la llamada y Meta recibe una sola respuesta', async () => {
    const c = await nueva('wacid.T005-A');
    const resultados = await Promise.allSettled(Array.from({ length: 8 }, (_, i) => service.responder(persona(`u${i}`), c.id, 'v=0 respuesta')));
    const ganadoras = resultados.filter((r) => r.status === 'fulfilled');
    const perdedoras = resultados.filter((r): r is PromiseRejectedResult => r.status === 'rejected');
    expect(ganadoras).toHaveLength(1);
    expect(perdedoras.every((r) => r.reason instanceof ConflictException)).toBe(true);
    expect(accion).toHaveBeenCalledTimes(1);
    const fila = await prisma.call.findUniqueOrThrow({ where: { id: c.id } });
    expect(fila.status).toBe('ANSWERING');
    expect(fila.answeredById).toMatch(/^u[0-7]$/);
  });

  it('rechazar y el terminate de Meta a la vez dejan un solo desenlace y un solo cambio en el chat', async () => {
    const c = await nueva('wacid.T005-B');
    await Promise.all([
      service.rechazar(persona('u1'), c.id).catch(() => undefined),
      service.cerrarPorAviso({ tipo: 'terminate', accountId: base.accountId, channelId: base.channelId, callId: 'wacid.T005-B', status: 'COMPLETED' }),
    ]);
    const fila = await prisma.call.findUniqueOrThrow({ where: { id: c.id } });
    expect(['REJECTED', 'MISSED']).toContain(fila.status);
    expect(fila.endedAt).not.toBeNull();
    expect(actualizarFila).not.toHaveBeenCalledWith(expect.anything(), expect.anything(), expect.objectContaining({ estado: 'RINGING' }));
  });

  it('una llamada ya terminada no vuelve a cambiar aunque lleguen avisos tarde', async () => {
    const c = await nueva('wacid.T005-C');
    await service.cerrarPorAviso({ tipo: 'terminate', accountId: base.accountId, channelId: base.channelId, callId: 'wacid.T005-C', status: 'COMPLETED' });
    const antes = await prisma.call.findUniqueOrThrow({ where: { id: c.id } });
    await service.vence(base.accountId, c.id);
    await expect(service.responder(persona('u9'), c.id, 'v=0')).rejects.toBeInstanceOf(ConflictException);
    const despues = await prisma.call.findUniqueOrThrow({ where: { id: c.id } });
    expect(despues.status).toBe(antes.status);
    expect(despues.endedAt?.getTime()).toBe(antes.endedAt?.getTime());
  });
});
