import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { AgentService } from './agent.service.js';
import { AiBudgetExceededError, AiUnavailableError } from './ai-gateway.service.js';
import { TenantContext } from '../../common/context/tenant-context.js';

/**
 * Modo entrenamiento: la IA no responde sola; deja su respuesta propuesta y una persona la envía, la corrige o la
 * descarta. Sin ese modo, todo funciona como antes.
 */
const TURNO = { reply: 'Hola, ¿en qué te ayudo?', handoff: false, handoffReason: null, summary: 'Resumen', score: 10, qualification: [], tags: [] };
const DE_LA_IA = { id: 'c1', personId: 'p1', status: 'BOT', aiEnabled: true, aiState: 'ATTENDING', person: { name: 'Ana', qualification: [] }, referral: null };

function setup(f: { cfg?: Record<string, unknown>; turn?: Record<string, unknown>; gatewayError?: Error } = {}) {
  const cfg = { enabled: true, autoReply: true, trainingMode: false, replyDelaySeconds: 8, qualificationCriteria: [], ...f.cfg };
  const inbox = {
    findForSystem: vi.fn(async () => DE_LA_IA),
    recentMessages: vi.fn(async () => [{ type: 'TEXT', direction: 'INBOUND', body: 'Hola' }]),
    sendAsAi: vi.fn(async () => ({ id: 'm1' })),
    updateForSystem: vi.fn(),
    // Lo que la persona puede ver (un asesor solo lo suyo): 'ajeno' es un chat que no le corresponde.
    get: vi.fn(async (id: string) => {
      if (id === 'ajeno') throw new NotFoundException('Conversación no encontrada');
      return { id };
    }),
  };
  const routing = { handoff: vi.fn() };
  const gateway = {
    bloqueada: vi.fn(async () => false),
    config: vi.fn(async () => cfg),
    run: vi.fn(async () => {
      if (f.gatewayError) throw f.gatewayError;
      return { data: { ...TURNO, ...f.turn }, model: 'mock-small', text: 'Hola, ¿en qué te ayudo?', isFallback: false };
    }),
  };
  const prisma = {
    account: { findUniqueOrThrow: vi.fn(async () => ({ name: 'Redzilla' })) },
    // Guardar cambia lo que se lee después, como la base real.
    aiAgentConfig: { upsert: vi.fn(async () => ({})), update: vi.fn(async ({ data }: { data: Record<string, unknown> }) => Object.assign(cfg, data)) },
  };
  const tags = { catalog: vi.fn(async () => []), tagPersonByNames: vi.fn() };
  const identity = { findById: vi.fn(async () => null), updateFromAi: vi.fn() };
  const queue = { getJob: vi.fn(async () => null), add: vi.fn() };
  const suggestions = { create: vi.fn(async () => ({ id: 's1' })) };
  const agent = new AgentService(prisma as never, {} as never, gateway as never, inbox as never, identity as never, tags as never, {} as never, routing as never, { publish: vi.fn() } as never, queue as never, suggestions as never, { activeForPrompt: async () => [] } as never, { record: vi.fn() } as never);
  return { agent, inbox, routing, gateway, queue, suggestions, prisma };
}

const mensaje = { eventId: 'e1', accountId: 'acc-1', type: 'message.received' as const, occurredAt: '2026-12-11T12:00:00Z', payload: { conversationId: 'c1', humanHandling: false } };

describe('Modo entrenamiento: la IA propone y no envía', () => {
  it('guarda la respuesta como propuesta de entrenamiento y NO la envía al cliente', async () => {
    const { agent, inbox, suggestions } = setup({ cfg: { trainingMode: true } });
    await agent.runTurn('acc-1', 'c1', 'reply');
    expect(inbox.sendAsAi).not.toHaveBeenCalled();
    expect(suggestions.create).toHaveBeenCalledWith('acc-1', 'c1', { text: 'Hola, ¿en qué te ayudo?', model: 'mock-small', source: 'TRAINING' });
  });

  it('manda a entrenar aunque «Responde solo» esté encendido: el entrenamiento manda', async () => {
    const { agent, inbox, suggestions } = setup({ cfg: { trainingMode: true, autoReply: true } });
    await agent.runTurn('acc-1', 'c1', 'reply');
    expect(inbox.sendAsAi).not.toHaveBeenCalled();
    expect(suggestions.create).toHaveBeenCalledOnce();
  });

  it('si la IA decide entregar el chat, lo entrega igual (solo cambia el estado y deja una nota interna) y la propuesta queda', async () => {
    const { agent, inbox, routing, suggestions } = setup({ cfg: { trainingMode: true }, turn: { handoff: true, handoffReason: 'Quiere un asesor' } });
    await agent.runTurn('acc-1', 'c1', 'reply');
    expect(routing.handoff).toHaveBeenCalledOnce();
    expect(inbox.sendAsAi).not.toHaveBeenCalled();
    expect(suggestions.create).toHaveBeenCalledOnce();
  });

  it('sin texto de respuesta no guarda ninguna propuesta', async () => {
    const { agent, inbox, suggestions } = setup({ cfg: { trainingMode: true }, turn: { reply: '   ' } });
    await agent.runTurn('acc-1', 'c1', 'reply');
    expect(suggestions.create).not.toHaveBeenCalled();
    expect(inbox.sendAsAi).not.toHaveBeenCalled();
  });

  it('si la IA no está disponible o no hay presupuesto, no hay propuesta ni envío y el chat pasa a una persona', async () => {
    for (const error of [new AiUnavailableError(['x']), new AiBudgetExceededError()]) {
      const { agent, inbox, routing, suggestions } = setup({ cfg: { trainingMode: true }, gatewayError: error });
      await agent.runTurn('acc-1', 'c1', 'reply');
      expect(routing.handoff).toHaveBeenCalledOnce();
      expect(suggestions.create).not.toHaveBeenCalled();
      expect(inbox.sendAsAi).not.toHaveBeenCalled();
    }
  });
});

describe('Sin modo entrenamiento todo sigue como antes', () => {
  it('con «Responde solo» envía la respuesta y no guarda propuesta', async () => {
    const { agent, inbox, suggestions } = setup({ cfg: { trainingMode: false, autoReply: true } });
    await agent.runTurn('acc-1', 'c1', 'reply');
    expect(inbox.sendAsAi).toHaveBeenCalledWith('acc-1', 'c1', 'Hola, ¿en qué te ayudo?', 'mock-small');
    expect(suggestions.create).not.toHaveBeenCalled();
  });
});

describe('Qué hace la IA cuando el cliente escribe', () => {
  it('con entrenamiento activo agenda una respuesta (la propondrá) aunque «Responde solo» esté apagado', async () => {
    const { agent, queue } = setup({ cfg: { trainingMode: true, autoReply: false } });
    await agent.onMessage(mensaje as never);
    expect(queue.add.mock.calls[0][0]).toBe('reply');
    expect(queue.add.mock.calls[0][2]).toMatchObject({ delay: 8000 });
  });

  it('sin entrenamiento y con «Responde solo» agenda la respuesta; sin ninguno solo analiza', async () => {
    const solo = setup({ cfg: { trainingMode: false, autoReply: true } });
    await solo.agent.onMessage(mensaje as never);
    expect(solo.queue.add.mock.calls[0][0]).toBe('reply');
    const ninguno = setup({ cfg: { trainingMode: false, autoReply: false } });
    await ninguno.agent.onMessage(mensaje as never);
    expect(ninguno.queue.add.mock.calls[0][0]).toBe('analyze');
  });

  it('el toque de un botón de una pregunta de un flujo no lo contesta la IA (lo atiende ese flujo)', async () => {
    const { agent, queue } = setup({ cfg: { trainingMode: false, autoReply: true } });
    await agent.onMessage({ ...mensaje, payload: { ...mensaje.payload, chosenId: 'rz:q:run1:q:b1' } } as never);
    expect(queue.add).not.toHaveBeenCalled();
  });

  it('con la IA apagada no agenda nada', async () => {
    const { agent, queue } = setup({ cfg: { enabled: false, trainingMode: true } });
    await agent.onMessage(mensaje as never);
    expect(queue.add).not.toHaveBeenCalled();
  });
});

describe('El botón «Sugerir» respeta lo que la persona puede ver', () => {
  it('en un chat que no puede ver da 404 y no toca ninguna propuesta ni llama a la IA', async () => {
    const { agent, suggestions, gateway } = setup();
    await expect(TenantContext.run({ userId: 'u2', accountId: 'acc-1', role: 'ADVISOR', isPlatformAdmin: false }, () => agent.suggest('ajeno'))).rejects.toBeInstanceOf(NotFoundException);
    expect(suggestions.create).not.toHaveBeenCalled();
    expect(gateway.run).not.toHaveBeenCalled();
  });
});

describe('El botón «Sugerir» queda registrado', () => {
  it('guarda la sugerencia con quién la pidió y devuelve su identificador', async () => {
    const { agent, suggestions } = setup();
    const res = await TenantContext.run({ userId: 'u1', accountId: 'acc-1', role: 'ADVISOR', isPlatformAdmin: false }, () => agent.suggest('c1'));
    expect(suggestions.create).toHaveBeenCalledWith('acc-1', 'c1', { text: 'Hola, ¿en qué te ayudo?', model: 'mock-small', source: 'BUTTON', createdById: 'u1' });
    expect(res).toMatchObject({ id: 's1', text: 'Hola, ¿en qué te ayudo?', model: 'mock-small', isFallback: false });
  });
});

describe('Interruptor del entrenamiento (abierto a los cargos que atienden, con límites)', () => {
  const como = (role: 'OWNER' | 'ADMIN' | 'MANAGER' | 'ADVISOR', fn: () => Promise<unknown>) => TenantContext.run({ userId: 'u1', accountId: 'acc-1', role, isPlatformAdmin: false }, fn);

  it('un asesor lo enciende: solo cambia el entrenamiento y NO toca el agente (lo decide el dueño)', async () => {
    const { agent, prisma } = setup({ cfg: { enabled: false, trainingMode: false } });
    const res = await como('ADVISOR', () => agent.setTrainingMode(true));
    expect(prisma.aiAgentConfig.update).toHaveBeenCalledWith({ where: { accountId: 'acc-1' }, data: { trainingMode: true } });
    expect(res).toMatchObject({ trainingMode: true, enabled: false });
  });

  it('el dueño y el administrador lo encienden y además encienden el agente, para que haga algo', async () => {
    for (const rol of ['OWNER', 'ADMIN'] as const) {
      const { agent, prisma } = setup({ cfg: { enabled: false, trainingMode: false } });
      const res = await como(rol, () => agent.setTrainingMode(true));
      expect(prisma.aiAgentConfig.update).toHaveBeenCalledWith({ where: { accountId: 'acc-1' }, data: { trainingMode: true, enabled: true } });
      expect(res).toMatchObject({ trainingMode: true, enabled: true });
    }
  });

  it('un asesor NO puede apagarlo si eso haría que la IA responda sola a los clientes (agente y «Responde solo» encendidos)', async () => {
    const { agent, prisma } = setup({ cfg: { enabled: true, autoReply: true, trainingMode: true } });
    await expect(como('ADVISOR', () => agent.setTrainingMode(false))).rejects.toBeInstanceOf(ForbiddenException);
    await expect(como('MANAGER', () => agent.setTrainingMode(false))).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.aiAgentConfig.update).not.toHaveBeenCalled();
  });

  it('un asesor sí puede apagarlo cuando es inofensivo: el agente apagado o «Responde solo» apagado', async () => {
    for (const cfg of [{ enabled: false, autoReply: true }, { enabled: true, autoReply: false }]) {
      const { agent, prisma } = setup({ cfg: { ...cfg, trainingMode: true } });
      const res = await como('ADVISOR', () => agent.setTrainingMode(false));
      expect(prisma.aiAgentConfig.update).toHaveBeenCalledWith({ where: { accountId: 'acc-1' }, data: { trainingMode: false } });
      expect(res).toMatchObject({ trainingMode: false });
    }
  });

  it('el dueño y el administrador sí pueden apagarlo aunque la IA vaya a responder sola', async () => {
    for (const rol of ['OWNER', 'ADMIN'] as const) {
      const { agent, prisma } = setup({ cfg: { enabled: true, autoReply: true, trainingMode: true } });
      await como(rol, () => agent.setTrainingMode(false));
      expect(prisma.aiAgentConfig.update).toHaveBeenCalledWith({ where: { accountId: 'acc-1' }, data: { trainingMode: false } });
    }
  });

  it('crea la configuración si la cuenta aún no tenía una', async () => {
    const { agent, prisma } = setup();
    await como('OWNER', () => agent.setTrainingMode(true));
    expect(prisma.aiAgentConfig.upsert).toHaveBeenCalledWith({ where: { accountId: 'acc-1' }, create: { accountId: 'acc-1' }, update: {} });
  });

  it('el estado devuelve solo tres sí/no, sin llaves ni instrucciones', async () => {
    const { agent } = setup({ cfg: { enabled: true, autoReply: true, trainingMode: true, instructions: 'secreto', primaryApiKey: 'cifrada' } });
    expect(await como('ADVISOR', () => agent.trainingState())).toEqual({ trainingMode: true, enabled: true, autoReply: true });
  });
});
