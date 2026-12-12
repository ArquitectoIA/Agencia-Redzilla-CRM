import { ForbiddenException } from '@nestjs/common';
import { TenantContext } from '../../common/context/tenant-context.js';

const envState = vi.hoisted(() => ({ values: { ENABLE_DEV_TOOLS: true } as Record<string, unknown> }));
vi.mock('../../config/env.js', () => ({ env: () => envState.values }));

import { DevSimulatorController } from './dev-simulator.controller.js';

/** El simulador de desarrollo también hace «llamar» y «colgar» desde el celular del cliente (sin Meta). */
function montar(canal: unknown = { id: 'ch1', accountId: 'acc-1' }) {
  const add = vi.fn(async (..._a: unknown[]) => undefined);
  const controller = new DevSimulatorController({ add: vi.fn() } as never, { findById: vi.fn(async () => canal) } as never, { add } as never);
  const como = <T>(fn: () => Promise<T>) => TenantContext.run({ userId: 'u1', accountId: 'acc-1', role: 'ADMIN', isPlatformAdmin: false }, fn);
  return { controller, add, como };
}
const trabajo = (add: ReturnType<typeof vi.fn>) => add.mock.calls[0] as [string, { event: Record<string, any> }, { jobId: string }];

describe('Simulador: llamadas', () => {
  beforeEach(() => {
    envState.values = { ENABLE_DEV_TOOLS: true };
  });

  it('una llamada simulada entra por la misma cola que la de Meta, con la oferta de audio que mande la prueba', async () => {
    const { controller, add, como } = montar();
    const r = await como(() => controller.simulateCall({ channelId: 'ch1', phone: '573001112233', name: 'Ana', sdp: 'v=0 oferta' }));
    const [nombre, datos, opts] = trabajo(add);
    expect(nombre).toBe('call');
    expect(datos.event).toMatchObject({ tipo: 'connect', accountId: 'acc-1', channelId: 'ch1', from: { identifiers: [{ type: 'PHONE', value: '573001112233' }], name: 'Ana' }, sdpOffer: 'v=0 oferta' });
    expect(opts.jobId).toBe(`call_${datos.event.callId}_connect`);
    expect(r).toMatchObject({ accepted: true, callId: datos.event.callId });
  });

  it('colgar del lado del cliente manda el aviso terminate, con duración si la llamada se contestó', async () => {
    const { controller, add, como } = montar();
    await como(() => controller.simulateCallEnd({ channelId: 'ch1', callId: 'sim_call_1', durationSec: 42 }));
    const [, datos, opts] = trabajo(add);
    expect(datos.event).toMatchObject({ tipo: 'terminate', callId: 'sim_call_1', status: 'COMPLETED', durationSec: 42 });
    expect(opts.jobId).toBe('call_sim_call_1_terminate');
  });

  it('con las herramientas de desarrollo apagadas o con un canal de otra cuenta no hace nada', async () => {
    const apagado = montar();
    envState.values = { ENABLE_DEV_TOOLS: false };
    await expect(apagado.como(() => apagado.controller.simulateCall({ channelId: 'ch1', phone: '573001112233', sdp: 'v=0' }))).rejects.toBeInstanceOf(ForbiddenException);
    envState.values = { ENABLE_DEV_TOOLS: true };
    const ajeno = montar(null);
    await expect(ajeno.como(() => ajeno.controller.simulateCall({ channelId: 'ch9', phone: '573001112233', sdp: 'v=0' }))).rejects.toBeInstanceOf(ForbiddenException);
    expect(ajeno.add).not.toHaveBeenCalled();
  });
});
