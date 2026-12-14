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
  const gateway = { config: vi.fn(async () => ({})), run: vi.fn().mockRejectedValue(fallo) };
  const inbox = {
    findForSystem: vi.fn(async () => ({ id: 'c1', personId: 'p1', status: 'OPEN', aiEnabled: false, aiState: 'PAUSED' })),
    recentMessages: vi.fn(async () => [{ type: 'TEXT', direction: 'INBOUND', body: 'Hola' }]),
    updateForSystem: vi.fn(),
  };
  const prisma = { account: { findUniqueOrThrow: vi.fn(async () => ({ name: 'Redzilla' })) } };
  const tags = { catalog: vi.fn(async () => []) };
  const lessons = { activeForPrompt: async () => [] };
  const agent = new AgentService(prisma as never, {} as never, gateway as never, inbox as never, {} as never, tags as never, {} as never, {} as never, {} as never, {} as never, {} as never, lessons as never);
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
