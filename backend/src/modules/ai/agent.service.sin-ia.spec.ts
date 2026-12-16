import { ServiceUnavailableException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { AgentService } from './agent.service.js';
import { AiBudgetExceededError, AiDailyCapExceededError, AiUnavailableError } from './ai-gateway.service.js';

vi.mock('../../common/context/tenant-context.js', () => ({ TenantContext: { current: () => ({ accountId: 'acc-1', userId: 'u1', role: 'OWNER' }) } }));

/**
 * U1: «Sugerir», «Resumir» y «Probar el agente» no deben mostrar un error genérico cuando no hay IA:
 * la persona recibe un mensaje claro que dice qué pasó y qué hacer.
 */
function setup(fallo: Error) {
  const gateway = { bloqueada: vi.fn(async () => false), config: vi.fn(async () => ({})), run: vi.fn().mockRejectedValue(fallo) };
  const inbox = {
    findForSystem: vi.fn(async () => ({ id: 'c1', personId: 'p1', status: 'OPEN', aiEnabled: false, aiState: 'PAUSED' })),
    recentMessages: vi.fn(async () => [{ type: 'TEXT', direction: 'INBOUND', body: 'Hola' }]),
    updateForSystem: vi.fn(),
  };
  const prisma = { account: { findUniqueOrThrow: vi.fn(async () => ({ name: 'Redzilla' })) } };
  const tags = { catalog: vi.fn(async () => []) };
  const lessons = { activeForPrompt: async () => [] };
  const agent = new AgentService(prisma as never, {} as never, gateway as never, inbox as never, {} as never, tags as never, {} as never, {} as never, {} as never, {} as never, {} as never, lessons as never, { record: vi.fn() } as never);
  vi.spyOn(agent as unknown as { chatForAdvisor: () => Promise<unknown> }, 'chatForAdvisor').mockResolvedValue({ ctx: { config: {}, accountName: 'Redzilla', tagCatalog: [], lessons: [] }, messages: [{ role: 'user', content: 'Hola' }] });
  return { agent, inbox };
}

const casos: [string, () => Error, string][] = [
  ['no hay IA en la cuenta', () => new AiUnavailableError(['sin cadena']), 'no tiene IA disponible'],
  ['se agotó el tope diario', () => new AiDailyCapExceededError(['tope']), 'agotó la IA de arranque de hoy'],
  ['se alcanzó el gasto mensual', () => new AiBudgetExceededError(), 'tope mensual'],
];

describe.each([
  ['Sugerir', (a: AgentService) => a.suggest('c1'), 'sugerir una respuesta'],
  ['Resumir', (a: AgentService) => a.summarize('c1'), 'resumir la conversación'],
  ['Probar el agente', (a: AgentService) => a.preview('Hola'), 'probar el agente'],
])('%s sin IA', (_nombre, accion, texto) => {
  it.each(casos)('cuando %s, avisa con claridad (503) y no deja un error genérico', async (_caso, error, frase) => {
    const { agent } = setup(error());
    const fallo = await accion(agent).catch((e: unknown) => e);
    expect(fallo).toBeInstanceOf(ServiceUnavailableException);
    expect((fallo as ServiceUnavailableException).message).toContain(`No se pudo ${texto}`);
    expect((fallo as ServiceUnavailableException).message).toContain(frase);
  });

  it('un error que no es de falta de IA sigue su camino sin disfrazarse', async () => {
    const { agent } = setup(new TypeError('otro fallo'));
    await expect(accion(agent)).rejects.toThrow(TypeError);
  });
});

/**
 * U1: con la cadena vacía (cuenta de cliente sin IA) el chat nunca se queda sin respuesta: pasa a una persona.
 * El análisis en segundo plano no falla ni entrega el chat.
 */
describe('El chat de una cuenta sin IA', () => {
  const DE_LA_IA = { id: 'c1', personId: 'p1', status: 'BOT', aiEnabled: true, aiState: 'ATTENDING', person: { name: 'Ana', qualification: [] }, referral: null };

  function chat(fallo: Error) {
    const gateway = { bloqueada: vi.fn(async () => false), config: vi.fn(async () => ({})), run: vi.fn().mockRejectedValue(fallo) };
    const inbox = {
      findForSystem: vi.fn(async () => DE_LA_IA),
      recentMessages: vi.fn(async () => [{ type: 'TEXT', direction: 'INBOUND', body: 'Hola' }]),
      sendAsAi: vi.fn(),
    };
    const routing = { handoff: vi.fn() };
    const prisma = { account: { findUniqueOrThrow: vi.fn(async () => ({ name: 'Redzilla' })) } };
    const agent = new AgentService(prisma as never, {} as never, gateway as never, inbox as never, {} as never, { catalog: vi.fn(async () => []) } as never, {} as never, routing as never, {} as never, {} as never, {} as never, { activeForPrompt: async () => [] } as never, { record: vi.fn() } as never);
    return { agent, inbox, routing };
  }

  it('al responder sin IA pasa el chat a una persona y no manda nada al cliente', async () => {
    const { agent, inbox, routing } = chat(new AiUnavailableError(['sin cadena']));
    await agent.runTurn('acc-1', 'c1', 'reply');
    expect(routing.handoff).toHaveBeenCalledWith('acc-1', 'c1', { reason: 'La IA no está disponible' });
    expect(inbox.sendAsAi).not.toHaveBeenCalled();
  });

  it('al analizar sin IA no falla el trabajo ni entrega el chat', async () => {
    const { agent, routing } = chat(new AiUnavailableError(['sin cadena']));
    await expect(agent.runTurn('acc-1', 'c1', 'analyze')).resolves.toBeUndefined();
    expect(routing.handoff).not.toHaveBeenCalled();
  });

  it('un error que no es de falta de IA sigue fallando el análisis', async () => {
    const { agent } = chat(new TypeError('otro fallo'));
    await expect(agent.runTurn('acc-1', 'c1', 'analyze')).rejects.toThrow(TypeError);
  });
});
