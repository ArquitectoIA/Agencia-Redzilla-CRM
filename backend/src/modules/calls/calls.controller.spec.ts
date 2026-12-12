import { TenantContext } from '../../common/context/tenant-context.js';
import { CallsController, sdpSchema } from './calls.controller.js';

/** Puertas de entrada de las llamadas (plan llamadas-fase-1-entrantes, T014). */
const scope = { userId: 'u1', accountId: 'acc-1', role: 'ADVISOR', isPlatformAdmin: false } as const;
const como = <T>(fn: () => Promise<T> | T) => TenantContext.run({ ...scope }, async () => fn());

function montar() {
  const calls = {
    oferta: vi.fn(async () => ({ sdp: 'v=0' })),
    responder: vi.fn(async () => undefined),
    confirmarAudio: vi.fn(async () => undefined),
    rechazar: vi.fn(async () => undefined),
    colgar: vi.fn(async () => undefined),
    listarDePersona: vi.fn(async () => []),
  };
  return { calls, controller: new CallsController(calls as never) };
}

describe('CallsController', () => {
  it('cada acción pasa la cuenta y la persona del token al servicio, nunca datos del cuerpo', async () => {
    const { calls, controller } = montar();
    await como(() => controller.oferta('call1'));
    await como(() => controller.responder('call1', { sdp: 'v=0 respuesta' }));
    await como(() => controller.audioConectado('call1', { sdp: 'v=0 respuesta' }));
    await como(() => controller.rechazar('call1'));
    await como(() => controller.colgar('call1'));
    await como(() => controller.deLaPersona('p1'));
    expect(calls.oferta).toHaveBeenCalledWith(expect.objectContaining({ userId: 'u1', accountId: 'acc-1' }), 'call1');
    expect(calls.responder).toHaveBeenCalledWith(expect.objectContaining({ accountId: 'acc-1' }), 'call1', 'v=0 respuesta');
    expect(calls.confirmarAudio).toHaveBeenCalledWith(expect.objectContaining({ accountId: 'acc-1' }), 'call1', 'v=0 respuesta');
    expect(calls.rechazar).toHaveBeenCalledWith(expect.objectContaining({ accountId: 'acc-1' }), 'call1');
    expect(calls.colgar).toHaveBeenCalledWith(expect.objectContaining({ accountId: 'acc-1' }), 'call1');
    expect(calls.listarDePersona).toHaveBeenCalledWith(expect.objectContaining({ accountId: 'acc-1' }), 'p1');
  });

  it('la oferta de audio nunca se guarda en caché (lleva datos de conexión)', () => {
    const cabeceras = Reflect.getMetadata('__headers__', CallsController.prototype.oferta) as { name: string; value: string }[];
    expect(cabeceras).toContainEqual({ name: 'Cache-Control', value: 'no-store' });
  });

  it('el audio (SDP) debe parecer un SDP y tener un tamaño razonable', () => {
    expect(sdpSchema.safeParse({ sdp: 'v=0\r\no=- 1 1 IN IP4 0.0.0.0\r\n' }).success).toBe(true);
    expect(sdpSchema.safeParse({ sdp: '' }).success).toBe(false);
    expect(sdpSchema.safeParse({ sdp: 'hola' }).success).toBe(false);
    expect(sdpSchema.safeParse({ sdp: 'v=0\r\n' + 'a'.repeat(30_000) }).success).toBe(false);
    expect(sdpSchema.safeParse({}).success).toBe(false);
  });
});
