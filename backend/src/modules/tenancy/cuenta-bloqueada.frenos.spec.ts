import { DelayedError } from 'bullmq';
import { describe, expect, it, vi } from 'vitest';
import { AgentService } from '../ai/agent.service.js';
import { AiCuentaBloqueadaError, AiGatewayService } from '../ai/ai-gateway.service.js';
import { AutomationsEngine } from '../automations/automations.engine.js';
import { AutomationsProcessor } from '../automations/automations.service.js';
import { BroadcastEngineService } from '../broadcasts/engine.service.js';
import { RemindersService } from '../reminders/reminders.service.js';

const VENCIDA = { planVenceEl: new Date(Date.now() - 1000) };
const AL_DIA = { planVenceEl: null };

describe('lo que se detiene con la cuenta bloqueada por falta de pago (A4)', () => {
  it('la IA no llama al modelo: la pasarela rechaza antes de tocar ningún proveedor', async () => {
    const proveedor = { name: 'mock', call: vi.fn() };
    const prisma = { account: { findUnique: vi.fn(async () => VENCIDA) }, aiAgentConfig: { upsert: vi.fn() } };
    const gateway = new AiGatewayService(prisma as never, {} as never, [proveedor] as never);
    await expect(gateway.run({ accountId: 'a1', task: 'REPLY' }, { system: 's', messages: [], schema: {} as never })).rejects.toBeInstanceOf(AiCuentaBloqueadaError);
    expect(proveedor.call).not.toHaveBeenCalled();
    expect(prisma.aiAgentConfig.upsert).not.toHaveBeenCalled();
  });

  it('la IA no agenda respuesta ni análisis a un mensaje que llega a una cuenta bloqueada', async () => {
    const queue = { getJob: vi.fn(), add: vi.fn() };
    const gateway = { bloqueada: vi.fn(async () => true), config: vi.fn() };
    const agent = Object.create(AgentService.prototype) as AgentService;
    Object.assign(agent, { gateway, queue });
    await agent.onMessage({ accountId: 'a1', payload: { conversationId: 'c1', humanHandling: false } } as never);
    expect(gateway.config).not.toHaveBeenCalled();
    expect(queue.add).not.toHaveBeenCalled();
  });

  it('un turno de IA agendado antes del vencimiento tampoco corre', async () => {
    const inbox = { findForSystem: vi.fn() };
    const agent = Object.create(AgentService.prototype) as AgentService;
    Object.assign(agent, { gateway: { bloqueada: vi.fn(async () => true) }, inbox });
    await agent.runTurn('a1', 'c1', 'reply');
    expect(inbox.findForSystem).not.toHaveBeenCalled();
  });

  it('los flujos no arrancan: el mensaje no dispara nada', async () => {
    const prisma = { account: { findUnique: vi.fn(async () => VENCIDA) }, automation: { findMany: vi.fn(async () => []) }, automationRun: { findFirst: vi.fn() } };
    const engine = Object.create(AutomationsEngine.prototype) as AutomationsEngine;
    Object.assign(engine, { prisma, logger: { error: vi.fn() } });
    await engine.onMessage({ accountId: 'a1', payload: { conversationId: 'c1', personId: 'p1', body: 'hola' } } as never);
    await engine.onStage({ accountId: 'a1', payload: { toStageName: 'Ganado' } } as never);
    expect(prisma.automation.findMany).not.toHaveBeenCalled();
    expect(prisma.automationRun.findFirst).not.toHaveBeenCalled();
  });

  it('un paso de flujo que despierta con la cuenta bloqueada se pospone sin perderse', async () => {
    const engine = { cuentaDelRun: vi.fn(async () => ({ accountId: 'a1' })), bloqueada: vi.fn(async () => true), continueRun: vi.fn() };
    const job = { name: 'resume', data: { runId: 'r1', nodeId: 'n2' }, moveToDelayed: vi.fn(async () => undefined) };
    await expect(new AutomationsProcessor(engine as never).process(job as never, 'tok')).rejects.toBeInstanceOf(DelayedError);
    expect(job.moveToDelayed).toHaveBeenCalledOnce();
    expect(engine.continueRun).not.toHaveBeenCalled();
  });

  it('con la cuenta al día el paso de flujo sigue como siempre', async () => {
    const engine = { cuentaDelRun: vi.fn(async () => ({ accountId: 'a1' })), bloqueada: vi.fn(async () => false), continueRun: vi.fn(async () => undefined) };
    const job = { name: 'resume', data: { runId: 'r1', nodeId: 'n2' }, moveToDelayed: vi.fn() };
    await new AutomationsProcessor(engine as never).process(job as never, 'tok');
    expect(engine.continueRun).toHaveBeenCalledOnce();
    expect(job.moveToDelayed).not.toHaveBeenCalled();
  });

  it('una difusión en curso se detiene sin enviar y sin darla por terminada', async () => {
    const prisma = {
      account: { findUnique: vi.fn(async () => VENCIDA) },
      broadcast: { findFirst: vi.fn(async () => ({ id: 'b1', name: 'n', channelId: 'c1', templateName: 't', templateLanguage: 'es', status: 'SENDING', media: null })) },
      $queryRaw: vi.fn(), $executeRaw: vi.fn(),
    };
    const sender = { send: vi.fn() };
    const engine = new BroadcastEngineService(prisma as never, {} as never, sender as never, {} as never, { claimSize: 5, sendConcurrency: 2, sendsPerSecond: 1000 });
    await expect(engine.run('b1', 'a1')).resolves.toMatchObject({ state: 'stopped', claimed: 0, finished: false });
    expect(sender.send).not.toHaveBeenCalled();
    expect(prisma.$queryRaw).not.toHaveBeenCalled();
    expect(prisma.$executeRaw).not.toHaveBeenCalled();
  });

  it('los recordatorios y textos programados de una cuenta bloqueada no se toman; los de otras sí', async () => {
    const findMany = vi.fn(async () => []);
    const prisma = { account: { findMany: vi.fn(async () => [{ id: 'bloqueada' }]) }, scheduledReminder: { findMany } };
    const service = new RemindersService(prisma as never, {} as never, {} as never, {} as never);
    await service.runDue(new Date());
    const pendientes = findMany.mock.calls.map((c) => c[0] as { where: Record<string, unknown> }).find((c) => c.where.status === 'PENDING');
    expect(pendientes?.where.accountId).toEqual({ notIn: ['bloqueada'] });
  });

  it('una cuenta al día no frena nada (la IA pregunta y sigue)', async () => {
    const prisma = { account: { findUnique: vi.fn(async () => AL_DIA) } };
    const gateway = new AiGatewayService(prisma as never, {} as never, [] as never);
    await expect(gateway.bloqueada('a1')).resolves.toBe(false);
  });
});
