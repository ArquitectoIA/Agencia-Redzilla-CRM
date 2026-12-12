import { ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { CallsService } from './calls.service.js';
import type { CallEvent } from '../channels/adapters/whatsapp-llamadas.js';

/**
 * Servicio de llamadas que entran (plan llamadas-fase-1-entrantes: T005 a T014; criterios AC1 a AC12 y AC15).
 * La base es falsa pero respeta lo importante: un cambio de estado solo se aplica si la llamada sigue en uno de los estados pedidos.
 */
type Fila = Record<string, any>;
const AHORA = new Date('2026-12-12T10:00:30Z');
const connect = (extra: Partial<Extract<CallEvent, { tipo: 'connect' }>> = {}): Extract<CallEvent, { tipo: 'connect' }> => ({
  tipo: 'connect',
  accountId: 'acc-1',
  channelId: 'ch-1',
  callId: 'wacid.A1',
  from: { identifiers: [{ type: 'PHONE', value: '573001112233' }], name: 'Ana Gómez' },
  timestamp: '2026-12-12T10:00:00Z',
  sdpOffer: 'v=0 oferta',
  ...extra,
});
const terminate = (extra: Record<string, unknown> = {}) => ({ tipo: 'terminate', accountId: 'acc-1', channelId: 'ch-1', callId: 'wacid.A1', status: 'COMPLETED', ...extra }) as Extract<CallEvent, { tipo: 'terminate' }>;
const asesor = { userId: 'asesor1', accountId: 'acc-1', role: 'ADVISOR', isPlatformAdmin: false } as const;
const otra = { userId: 'asesor2', accountId: 'acc-1', role: 'ADVISOR', isPlatformAdmin: false } as const;
const gerente = { userId: 'gerente', accountId: 'acc-1', role: 'MANAGER', isPlatformAdmin: false } as const;
const observador = { userId: 'obs', accountId: 'acc-1', role: 'VIEWER', isPlatformAdmin: false } as const;
const ajena = { userId: 'x', accountId: 'acc-2', role: 'ADMIN', isPlatformAdmin: false } as const;

function coincide(fila: Fila, where: Fila): boolean {
  return Object.entries(where).every(([k, v]) => {
    if (v && typeof v === 'object' && 'in' in v) return (v as { in: unknown[] }).in.includes(fila[k]);
    if (v && typeof v === 'object' && 'lt' in v) return fila[k] != null && fila[k] < (v as { lt: Date }).lt;
    if (k === 'accountId_externalId') return fila.accountId === (v as Fila).accountId && fila.externalId === (v as Fila).externalId;
    return fila[k] === v;
  });
}

function montar(opciones: { asignada?: string | null; conectados?: string[]; miembros?: { userId: string; role: string }[]; meta?: Partial<Record<string, any>> } = {}) {
  const filas: Fila[] = [];
  let n = 0;
  const prisma = {
    call: {
      findUnique: vi.fn(async ({ where }: Fila) => filas.find((f) => coincide(f, where)) ?? null),
      findFirst: vi.fn(async ({ where }: Fila) => filas.find((f) => coincide(f, where)) ?? null),
      findMany: vi.fn(async ({ where }: Fila) => filas.filter((f) => coincide(f, where)).sort((a, b) => b.startedAt - a.startedAt)),
      create: vi.fn(async ({ data }: Fila) => {
        const fila = { id: `call${++n}`, answeredAt: null, endedAt: null, durationSec: null, answeredById: null, endReason: null, ...data };
        filas.push(fila);
        return fila;
      }),
      updateMany: vi.fn(async ({ where, data }: Fila) => {
        const hallados = filas.filter((f) => coincide(f, where));
        hallados.forEach((f) => Object.assign(f, data));
        return { count: hallados.length };
      }),
    },
  };
  const inbox = {
    registrarLlamada: vi.fn(async () => ({ conversationId: 'conv-1', messageId: 'msg-1' })),
    actualizarFilaLlamada: vi.fn(async () => undefined),
    asignadaDe: vi.fn(async () => (opciones.asignada === undefined ? null : opciones.asignada)),
  };
  const identity = { resolvePerson: vi.fn(async () => ({ personId: 'p1', created: true })), recordUsername: vi.fn(async () => true), puedeVer: vi.fn(async (_scope: unknown, _personId: string) => true) };
  const users = {
    miembrosActivos: vi.fn(async () => opciones.miembros ?? [{ userId: 'asesor1', role: 'ADVISOR' }, { userId: 'asesor2', role: 'ADVISOR' }, { userId: 'gerente', role: 'MANAGER' }, { userId: 'obs', role: 'VIEWER' }]),
  };
  const canal = { id: 'ch-1', accountId: 'acc-1', type: 'WHATSAPP', externalId: '123', settings: {} };
  const channels = {
    findById: vi.fn(async (accountId: string) => (accountId === 'acc-1' ? canal : null)),
    accionDeLlamada: vi.fn(async (..._a: unknown[]) => undefined),
    ...opciones.meta,
  };
  const realtime = {
    estaConectado: vi.fn(async (id: string, cuenta?: string) => cuenta !== 'otra-cuenta' && (opciones.conectados ?? ['asesor1', 'asesor2', 'gerente', 'obs']).includes(id)),
    toUserEnCuenta: vi.fn(),
    toAccount: vi.fn(),
  };
  const queue = { add: vi.fn(async () => undefined) };
  const events = { publish: vi.fn(async (..._a: unknown[]) => undefined) };
  const service = new CallsService(prisma as never, inbox as never, identity as never, users as never, channels as never, realtime as never, queue as never, events as never);
  return { service, filas, prisma, inbox, identity, users, channels, realtime, queue, events };
}

const avisos = (r: ReturnType<typeof montar>) => r.realtime.toUserEnCuenta.mock.calls.filter((c) => c[2] === 'call.incoming').map((c) => c[0]);

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(AHORA);
});
afterEach(() => vi.useRealTimers());

describe('CallsService.registrarEntrante', () => {
  it('crea contacto y chat, guarda la llamada sonando y la fila del chat, y avisa en pantalla', async () => {
    const r = montar();
    const call = await r.service.registrarEntrante(connect());
    expect(call).toMatchObject({ status: 'RINGING', externalId: 'wacid.A1', conversationId: 'conv-1', personId: 'p1', messageId: 'msg-1', sdpOffer: 'v=0 oferta' });
    expect(r.identity.resolvePerson).toHaveBeenCalledWith('acc-1', [{ type: 'PHONE', value: '573001112233' }], expect.objectContaining({ name: 'Ana Gómez' }));
    expect(r.inbox.registrarLlamada).toHaveBeenCalledWith('acc-1', expect.objectContaining({ callId: 'wacid.A1', channelId: 'ch-1', personId: 'p1', isNewContact: true }));
    expect(avisos(r).length).toBeGreaterThan(0);
  });

  it('el aviso lleva el nombre pero nunca la oferta de audio (SDP)', async () => {
    const r = montar();
    await r.service.registrarEntrante(connect());
    const aviso = r.realtime.toUserEnCuenta.mock.calls.find((c) => c[2] === 'call.incoming')!;
    expect(aviso[1]).toBe('acc-1');
    expect(aviso[3]).toMatchObject({ callId: 'call1', conversationId: 'conv-1', nombre: 'Ana Gómez' });
    expect(JSON.stringify(aviso[3])).not.toContain('oferta');
  });

  it('con persona asignada y conectada el aviso es solo para ella (AC11)', async () => {
    const r = montar({ asignada: 'asesor1' });
    await r.service.registrarEntrante(connect());
    expect(avisos(r)).toEqual(['asesor1']);
  });

  it('sin persona asignada el aviso es para todo el equipo que puede escribir, nunca para el observador (AC12 y AC9)', async () => {
    const r = montar({ asignada: null });
    await r.service.registrarEntrante(connect());
    expect(avisos(r).sort()).toEqual(['asesor1', 'asesor2', 'gerente']);
  });

  it('un aviso repetido de Meta no crea otra llamada, otra fila ni otro aviso (AC7)', async () => {
    const r = montar();
    await r.service.registrarEntrante(connect());
    const segunda = await r.service.registrarEntrante(connect());
    expect(segunda).toBeNull();
    expect(r.filas).toHaveLength(1);
    expect(r.inbox.registrarLlamada).toHaveBeenCalledTimes(1);
    expect(avisos(r)).toHaveLength(3);
  });

  it('programa el cierre por falta de respuesta a los 75 s de que entró la llamada (aquí ya pasaron 30)', async () => {
    const r = montar();
    await r.service.registrarEntrante(connect());
    expect(r.queue.add).toHaveBeenCalledWith('vence', { vence: { accountId: 'acc-1', callId: 'call1', fase: 'sonando' } }, expect.objectContaining({ delay: 45_000 }));
  });

  it('un aviso que llega muy tarde se guarda como no atendida y no hace sonar a nadie', async () => {
    vi.setSystemTime(new Date('2026-12-12T10:30:00Z'));
    const r = montar();
    const call = await r.service.registrarEntrante(connect());
    expect(call).toMatchObject({ status: 'MISSED' });
    expect(avisos(r)).toEqual([]);
    expect(r.inbox.actualizarFilaLlamada).toHaveBeenCalledWith('acc-1', 'msg-1', expect.objectContaining({ estado: 'MISSED' }));
  });
});

describe('CallsService.responder (pre_accept)', () => {
  async function conLlamada(opts: Parameters<typeof montar>[0] = {}) {
    const r = montar(opts);
    await r.service.registrarEntrante(connect());
    return r;
  }

  it('la primera persona que contesta se queda con la llamada y Meta recibe su respuesta de audio', async () => {
    const r = await conLlamada();
    await r.service.responder(asesor, 'call1', 'v=0 respuesta');
    expect(r.filas[0]).toMatchObject({ status: 'ANSWERING', answeredById: 'asesor1' });
    expect(r.channels.accionDeLlamada).toHaveBeenCalledWith(expect.objectContaining({ id: 'ch-1' }), 'pre_accept', 'wacid.A1', 'v=0 respuesta');
    expect(r.realtime.toAccount).toHaveBeenCalledWith('acc-1', 'call.updated', expect.objectContaining({ callId: 'call1', estado: 'ANSWERING', answeredById: 'asesor1' }));
  });

  it('la segunda persona recibe un conflicto y Meta no recibe nada más (AC6)', async () => {
    const r = await conLlamada();
    await r.service.responder(asesor, 'call1', 'v=0 respuesta');
    await expect(r.service.responder(otra, 'call1', 'v=0 otra')).rejects.toBeInstanceOf(ConflictException);
    expect(r.channels.accionDeLlamada).toHaveBeenCalledTimes(1);
  });

  it('dos personas a la vez: solo una gana', async () => {
    const r = await conLlamada();
    const resultados = await Promise.allSettled([r.service.responder(asesor, 'call1', 'a'), r.service.responder(otra, 'call1', 'b')]);
    expect(resultados.filter((x) => x.status === 'fulfilled')).toHaveLength(1);
    expect(r.channels.accionDeLlamada).toHaveBeenCalledTimes(1);
  });

  it('el observador no puede contestar (AC9) y otra cuenta no encuentra la llamada (AC10)', async () => {
    const r = await conLlamada();
    await expect(r.service.responder(observador, 'call1', 'x')).rejects.toBeInstanceOf(ForbiddenException);
    await expect(r.service.responder(ajena, 'call1', 'x')).rejects.toBeInstanceOf(NotFoundException);
    expect(r.filas[0]!.status).toBe('RINGING');
  });

  it('si Meta no acepta la respuesta, la llamada vuelve a sonar para que otra persona la tome', async () => {
    const r = await conLlamada({ meta: { accionDeLlamada: vi.fn(async () => { throw new Error('WhatsApp no pudo completar la llamada (pre_accept).'); }) } });
    await expect(r.service.responder(asesor, 'call1', 'x')).rejects.toThrow();
    expect(r.filas[0]).toMatchObject({ status: 'RINGING', answeredById: null });
  });

  it('si Meta dice que la llamada ya terminó, queda como no atendida', async () => {
    const error = Object.assign(new Error('x'), { llamadaTerminada: true });
    const r = await conLlamada({ meta: { accionDeLlamada: vi.fn(async () => { throw error; }) } });
    await expect(r.service.responder(asesor, 'call1', 'x')).rejects.toBeInstanceOf(ConflictException);
    expect(r.filas[0]!.status).toBe('MISSED');
  });

  it('una llamada que ya terminó no se puede contestar', async () => {
    const r = await conLlamada();
    await r.service.rechazar(asesor, 'call1');
    await expect(r.service.responder(otra, 'call1', 'x')).rejects.toBeInstanceOf(ConflictException);
  });
});

describe('CallsService.confirmarAudio (accept)', () => {
  it('confirma con el mismo audio, deja la llamada conectada y la fila «en curso»', async () => {
    const r = montar();
    await r.service.registrarEntrante(connect());
    await r.service.responder(asesor, 'call1', 'v=0 respuesta');
    await r.service.confirmarAudio(asesor, 'call1', 'v=0 respuesta');
    expect(r.channels.accionDeLlamada).toHaveBeenLastCalledWith(expect.anything(), 'accept', 'wacid.A1', 'v=0 respuesta');
    expect(r.filas[0]).toMatchObject({ status: 'ACCEPTED', answeredAt: AHORA });
    expect(r.inbox.actualizarFilaLlamada).toHaveBeenLastCalledWith('acc-1', 'msg-1', { estado: 'ACCEPTED' });
  });

  it('solo puede confirmar quien tomó la llamada', async () => {
    const r = montar();
    await r.service.registrarEntrante(connect());
    await r.service.responder(asesor, 'call1', 'v=0');
    await expect(r.service.confirmarAudio(otra, 'call1', 'v=0')).rejects.toBeInstanceOf(ConflictException);
  });
});

describe('CallsService.rechazar', () => {
  it('manda reject a Meta, deja la llamada rechazada y avisa (AC4)', async () => {
    const r = montar();
    await r.service.registrarEntrante(connect());
    await r.service.rechazar(asesor, 'call1');
    expect(r.channels.accionDeLlamada).toHaveBeenCalledWith(expect.anything(), 'reject', 'wacid.A1');
    expect(r.filas[0]).toMatchObject({ status: 'REJECTED', sdpOffer: null });
    expect(r.inbox.actualizarFilaLlamada).toHaveBeenCalledWith('acc-1', 'msg-1', expect.objectContaining({ estado: 'REJECTED' }));
    expect(r.realtime.toAccount).toHaveBeenCalledWith('acc-1', 'call.updated', expect.objectContaining({ estado: 'REJECTED' }));
  });

  it('si otra persona ya la tomó, no se puede rechazar', async () => {
    const r = montar();
    await r.service.registrarEntrante(connect());
    await r.service.responder(otra, 'call1', 'v=0');
    await expect(r.service.rechazar(asesor, 'call1')).rejects.toBeInstanceOf(ConflictException);
  });
});

describe('CallsService.colgar', () => {
  async function enCurso() {
    const r = montar();
    await r.service.registrarEntrante(connect());
    await r.service.responder(asesor, 'call1', 'v=0');
    await r.service.confirmarAudio(asesor, 'call1', 'v=0');
    return r;
  }

  it('quien contestó cuelga: terminate a Meta y la fila queda «contestada · duración» (AC3)', async () => {
    const r = await enCurso();
    vi.setSystemTime(new Date(AHORA.getTime() + 65_000));
    await r.service.colgar(asesor, 'call1');
    expect(r.channels.accionDeLlamada).toHaveBeenLastCalledWith(expect.anything(), 'terminate', 'wacid.A1');
    expect(r.filas[0]).toMatchObject({ status: 'ENDED', durationSec: 65 });
    expect(r.inbox.actualizarFilaLlamada).toHaveBeenLastCalledWith('acc-1', 'msg-1', { estado: 'ENDED', duracionSeg: 65 });
  });

  it('otra persona del equipo no puede colgar una llamada ajena, pero la gerencia sí', async () => {
    const r = await enCurso();
    await expect(r.service.colgar(otra, 'call1')).rejects.toBeInstanceOf(ForbiddenException);
    await r.service.colgar(gerente, 'call1');
    expect(r.filas[0]!.status).toBe('ENDED');
  });

  it('si ya había terminado en Meta se cierra sin error', async () => {
    const r = await enCurso();
    r.channels.accionDeLlamada.mockRejectedValueOnce(Object.assign(new Error('x'), { llamadaTerminada: true }));
    await expect(r.service.colgar(asesor, 'call1')).resolves.toBeUndefined();
    expect(r.filas[0]!.status).toBe('ENDED');
  });

  it('colgar antes de que el audio se conecte deja la llamada como no atendida', async () => {
    const r = montar();
    await r.service.registrarEntrante(connect());
    await r.service.responder(asesor, 'call1', 'v=0');
    await r.service.colgar(asesor, 'call1');
    expect(r.filas[0]!.status).toBe('MISSED');
  });
});

describe('CallsService.cerrarPorAviso (terminate de Meta)', () => {
  it('con duración queda contestada con esa duración (AC3)', async () => {
    const r = montar();
    await r.service.registrarEntrante(connect());
    await r.service.responder(asesor, 'call1', 'v=0');
    await r.service.confirmarAudio(asesor, 'call1', 'v=0');
    await r.service.cerrarPorAviso(terminate({ durationSec: 42 }));
    expect(r.filas[0]).toMatchObject({ status: 'ENDED', durationSec: 42, sdpOffer: null });
    expect(r.inbox.actualizarFilaLlamada).toHaveBeenLastCalledWith('acc-1', 'msg-1', { estado: 'ENDED', duracionSeg: 42 });
  });

  it('sin duración y sin que nadie la contestara queda no atendida (AC5)', async () => {
    const r = montar();
    await r.service.registrarEntrante(connect());
    await r.service.cerrarPorAviso(terminate());
    expect(r.filas[0]).toMatchObject({ status: 'MISSED' });
    expect(r.realtime.toAccount).toHaveBeenCalledWith('acc-1', 'call.updated', expect.objectContaining({ estado: 'MISSED' }));
  });

  it('el aviso de terminate que Meta manda después de rechazar no cambia nada', async () => {
    const r = montar();
    await r.service.registrarEntrante(connect());
    await r.service.rechazar(asesor, 'call1');
    const llamadasAlChat = r.inbox.actualizarFilaLlamada.mock.calls.length;
    await r.service.cerrarPorAviso(terminate());
    expect(r.filas[0]!.status).toBe('REJECTED');
    expect(r.inbox.actualizarFilaLlamada.mock.calls.length).toBe(llamadasAlChat);
  });

  it('un terminate repetido o de una llamada desconocida se ignora', async () => {
    const r = montar();
    await expect(r.service.cerrarPorAviso(terminate({ callId: 'wacid.NADA' }))).resolves.toBe(false);
    await r.service.registrarEntrante(connect());
    expect(await r.service.cerrarPorAviso(terminate())).toBe(true);
    expect(await r.service.cerrarPorAviso(terminate())).toBe(true);
    expect(r.inbox.actualizarFilaLlamada).toHaveBeenCalledTimes(1);
  });
});

describe('CallsService.vence (trabajo de los 75 segundos)', () => {
  it('cierra como no atendida una llamada que sigue sonando', async () => {
    const r = montar();
    await r.service.registrarEntrante(connect());
    await r.service.vence('acc-1', 'call1', 'sonando');
    expect(r.filas[0]!.status).toBe('MISSED');
  });

  it('no toca una llamada que alguien ya tomó', async () => {
    const r = montar();
    await r.service.registrarEntrante(connect());
    await r.service.responder(asesor, 'call1', 'v=0');
    await r.service.vence('acc-1', 'call1', 'sonando');
    expect(r.filas[0]!.status).toBe('ANSWERING');
  });
});

describe('CallsService.oferta y lista', () => {
  it('la oferta de audio solo se entrega a quien puede contestar y mientras la llamada sigue sonando', async () => {
    const r = montar();
    await r.service.registrarEntrante(connect());
    expect(await r.service.oferta(asesor, 'call1')).toEqual({ sdp: 'v=0 oferta' });
    await expect(r.service.oferta(observador, 'call1')).rejects.toBeInstanceOf(ForbiddenException);
    await expect(r.service.oferta(ajena, 'call1')).rejects.toBeInstanceOf(NotFoundException);
    await r.service.responder(asesor, 'call1', 'v=0');
    await expect(r.service.oferta(otra, 'call1')).rejects.toBeInstanceOf(ConflictException);
  });

  it('la lista de la ficha va de la más nueva a la más vieja, sin la oferta de audio, y solo de esa cuenta (AC8)', async () => {
    const r = montar();
    await r.service.registrarEntrante(connect({ callId: 'wacid.VIEJA', timestamp: '2026-12-12T09:59:30Z' }));
    await r.service.registrarEntrante(connect({ callId: 'wacid.NUEVA' }));
    const lista = await r.service.listarDePersona(observador, 'p1');
    expect(lista.map((c) => c.id)).toEqual(['call2', 'call1']);
    expect(JSON.stringify(lista)).not.toContain('oferta');
    expect(await r.service.listarDePersona(ajena, 'p1')).toEqual([]);
  });
});

describe('Revisión: reintentos y orden de los avisos', () => {
  it('si falla después de crear la llamada y el trabajo se reintenta, se vuelve a avisar y a programar el cierre', async () => {
    const r = montar();
    r.queue.add.mockRejectedValueOnce(new Error('Redis caído'));
    await expect(r.service.registrarEntrante(connect())).rejects.toThrow();
    expect(r.filas).toHaveLength(1);
    avisos(r).length = 0;
    r.realtime.toUserEnCuenta.mockClear();
    const call = await r.service.registrarEntrante(connect(), { reintento: true });
    expect(call).toMatchObject({ id: 'call1', status: 'RINGING' });
    expect(avisos(r).length).toBeGreaterThan(0);
    expect(r.queue.add).toHaveBeenLastCalledWith('vence', { vence: { accountId: 'acc-1', callId: 'call1', fase: 'sonando' } }, expect.objectContaining({ jobId: 'vence_call1' }));
    expect(r.filas).toHaveLength(1);
    expect(r.inbox.registrarLlamada).toHaveBeenCalledTimes(1);
  });

  it('un reintento sobre una llamada que ya no suena no hace sonar a nadie', async () => {
    const r = montar();
    await r.service.registrarEntrante(connect());
    await r.service.rechazar(asesor, 'call1');
    r.realtime.toUserEnCuenta.mockClear();
    expect(await r.service.registrarEntrante(connect(), { reintento: true })).toBeNull();
    expect(avisos(r)).toEqual([]);
  });

  it('dos trabajos que registran a la vez la misma llamada: el que pierde la carrera (P2002) no falla', async () => {
    const r = montar();
    r.prisma.call.create.mockRejectedValueOnce(Object.assign(new Error('unique'), { code: 'P2002' }));
    await expect(r.service.registrarEntrante(connect())).resolves.toBeNull();
  });

  it('un aviso sin nombre lleva el teléfono (AC1: nombre o número)', async () => {
    const r = montar();
    await r.service.registrarEntrante(connect({ from: { identifiers: [{ type: 'PHONE', value: '573001112233' }] } }));
    const aviso = r.realtime.toUserEnCuenta.mock.calls.find((c) => c[2] === 'call.incoming')!;
    expect(aviso[3]).toMatchObject({ nombre: '573001112233' });
  });

  it('un fallo al anotar el usuario de WhatsApp no tumba la llamada', async () => {
    const r = montar();
    r.identity.recordUsername.mockRejectedValueOnce(new Error('x'));
    await expect(r.service.registrarEntrante(connect({ from: { identifiers: [{ type: 'PHONE', value: '573001112233' }], username: 'ana' } }))).resolves.toMatchObject({ status: 'RINGING' });
  });
});

describe('Revisión: cierre por tiempo de la llamada tomada', () => {
  it('al contestar se programa un cierre (fase «contestando») por si el audio nunca se conecta', async () => {
    const r = montar();
    await r.service.registrarEntrante(connect());
    await r.service.responder(asesor, 'call1', 'v=0 respuesta');
    expect(r.queue.add).toHaveBeenLastCalledWith('vence', { vence: { accountId: 'acc-1', callId: 'call1', fase: 'contestando' } }, expect.objectContaining({ delay: 60_000 }));
  });

  it('si el audio nunca se conectó, la fase «contestando» la deja no atendida y corta en Meta', async () => {
    const r = montar();
    await r.service.registrarEntrante(connect());
    await r.service.responder(asesor, 'call1', 'v=0 respuesta');
    await r.service.vence('acc-1', 'call1', 'contestando');
    expect(r.filas[0]!.status).toBe('MISSED');
    expect(r.channels.accionDeLlamada).toHaveBeenLastCalledWith(expect.anything(), 'terminate', 'wacid.A1');
  });

  it('la fase «contestando» no toca una llamada ya conectada', async () => {
    const r = montar();
    await r.service.registrarEntrante(connect());
    await r.service.responder(asesor, 'call1', 'v=0');
    await r.service.confirmarAudio(asesor, 'call1', 'v=0');
    await r.service.vence('acc-1', 'call1', 'contestando');
    expect(r.filas[0]!.status).toBe('ACCEPTED');
  });

  it('el cierre de los 75 s no cierra una llamada que alguien tomó justo antes', async () => {
    const r = montar();
    await r.service.registrarEntrante(connect());
    await r.service.responder(asesor, 'call1', 'v=0');
    await r.service.vence('acc-1', 'call1', 'sonando');
    expect(r.filas[0]!.status).toBe('ANSWERING');
  });

  it('si Meta rechaza la respuesta y la llamada vuelve a sonar, se programa otro cierre', async () => {
    const r = montar({ meta: { accionDeLlamada: vi.fn(async () => { throw new Error('x'); }) } });
    await r.service.registrarEntrante(connect());
    r.queue.add.mockClear();
    await expect(r.service.responder(asesor, 'call1', 'v=0')).rejects.toThrow();
    expect(r.filas[0]!.status).toBe('RINGING');
    expect(r.queue.add).toHaveBeenCalledWith('vence', { vence: { accountId: 'acc-1', callId: 'call1', fase: 'sonando' } }, expect.objectContaining({ delay: 45_000 }));
  });
});

describe('Revisión: lo que las pruebas anteriores no fijaban', () => {
  it('el observador no puede rechazar una llamada (AC9)', async () => {
    const r = montar();
    await r.service.registrarEntrante(connect());
    await expect(r.service.rechazar(observador, 'call1')).rejects.toBeInstanceOf(ForbiddenException);
    expect(r.filas[0]!.status).toBe('RINGING');
    await expect(r.service.colgar(observador, 'call1')).rejects.toBeInstanceOf(ForbiddenException);
    await expect(r.service.confirmarAudio(observador, 'call1', 'v=0')).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('si Meta no contesta al rechazar, igual queda rechazada, el chat se actualiza y se avisa', async () => {
    const r = montar({ meta: { accionDeLlamada: vi.fn(async () => { throw new Error('Meta caído'); }) } });
    await r.service.registrarEntrante(connect());
    await expect(r.service.rechazar(asesor, 'call1')).resolves.toBeUndefined();
    expect(r.filas[0]!.status).toBe('REJECTED');
    expect(r.inbox.actualizarFilaLlamada).toHaveBeenCalledWith('acc-1', 'msg-1', expect.objectContaining({ estado: 'REJECTED' }));
    expect(r.realtime.toAccount).toHaveBeenCalledWith('acc-1', 'call.updated', expect.objectContaining({ estado: 'REJECTED' }));
  });

  it('la misma persona que ya tomó la llamada y pulsa contestar otra vez no recibe un conflicto', async () => {
    const r = montar();
    await r.service.registrarEntrante(connect());
    await r.service.responder(asesor, 'call1', 'v=0');
    await expect(r.service.responder(asesor, 'call1', 'v=0')).resolves.toBeUndefined();
    expect(r.channels.accionDeLlamada).toHaveBeenCalledTimes(1);
  });

  it('un cierre que leyó un estado viejo no pisa un rechazo que llegó en medio', async () => {
    const r = montar();
    await r.service.registrarEntrante(connect());
    const vieja = { ...r.filas[0]! };
    await r.service.rechazar(asesor, 'call1');
    r.prisma.call.findFirst.mockResolvedValueOnce(vieja);
    await r.service.vence('acc-1', 'call1', 'sonando');
    expect(r.filas[0]!.status).toBe('REJECTED');
  });

  it('un terminate con duración no pisa una duración ya guardada', async () => {
    const r = montar();
    await r.service.registrarEntrante(connect());
    await r.service.responder(asesor, 'call1', 'v=0');
    await r.service.confirmarAudio(asesor, 'call1', 'v=0');
    await r.service.cerrarPorAviso(terminate({ durationSec: 42 }));
    const vieja = { ...r.filas[0]!, status: 'ACCEPTED' };
    r.prisma.call.findUnique.mockResolvedValueOnce(vieja);
    await r.service.cerrarPorAviso(terminate({ durationSec: 99 }));
    expect(r.filas[0]).toMatchObject({ status: 'ENDED', durationSec: 42 });
  });
});

describe('Revisión ronda 2', () => {
  it('el cierre de la llamada se programa ANTES de avisar: si avisar falla en todos los intentos, no queda sonando para siempre', async () => {
    const r = montar();
    r.users.miembrosActivos.mockRejectedValue(new Error('base caída'));
    await expect(r.service.registrarEntrante(connect())).rejects.toThrow();
    expect(r.queue.add).toHaveBeenCalledWith('vence', { vence: { accountId: 'acc-1', callId: 'call1', fase: 'sonando' } }, expect.objectContaining({ jobId: 'vence_call1', delay: 45_000 }));
  });

  it('el cierre tras un fallo de Meta respeta lo que le queda de vida a la llamada (no la corta antes que Meta)', async () => {
    const r = montar({ meta: { accionDeLlamada: vi.fn(async () => { throw new Error('x'); }) } });
    await r.service.registrarEntrante(connect());
    vi.setSystemTime(new Date('2026-12-12T10:00:50Z'));
    r.queue.add.mockClear();
    await expect(r.service.responder(asesor, 'call1', 'v=0')).rejects.toThrow();
    expect(r.queue.add).toHaveBeenCalledWith('vence', expect.anything(), expect.objectContaining({ delay: 25_000 }));
  });

  it('si el número ya no existe, el cierre «contestando» igual deja la llamada cerrada y no falla el trabajo', async () => {
    const r = montar();
    await r.service.registrarEntrante(connect());
    await r.service.responder(asesor, 'call1', 'v=0');
    r.channels.findById.mockResolvedValueOnce(null as never);
    await expect(r.service.vence('acc-1', 'call1', 'contestando')).resolves.toBeUndefined();
    expect(r.filas[0]!.status).toBe('MISSED');
  });
});

describe('Panel de cierre', () => {
  it('el cierre «sonando» no pisa una llamada que otra persona tomó entre la lectura y la escritura', async () => {
    const r = montar();
    await r.service.registrarEntrante(connect());
    const vieja = { ...r.filas[0]! };
    await r.service.responder(asesor, 'call1', 'v=0');
    r.prisma.call.findFirst.mockResolvedValueOnce(vieja);
    await r.service.vence('acc-1', 'call1', 'sonando');
    expect(r.filas[0]!.status).toBe('ANSWERING');
    expect(r.filas[0]!.sdpOffer).not.toBeNull();
  });

  it('el reintento de un connect programa el cierre con lo que le queda a la llamada, no con 75 s nuevos', async () => {
    const r = montar();
    r.queue.add.mockRejectedValueOnce(new Error('Redis caído'));
    await expect(r.service.registrarEntrante(connect())).rejects.toThrow();
    vi.setSystemTime(new Date('2026-12-12T10:00:50Z'));
    r.queue.add.mockClear();
    await r.service.registrarEntrante(connect(), { reintento: true });
    expect(r.queue.add).toHaveBeenCalledWith('vence', expect.anything(), expect.objectContaining({ delay: 25_000, jobId: 'vence_call1' }));
  });
});

describe('Panel de cierre: el asesor ve solo lo suyo', () => {
  it('la lista de llamadas de una persona que el asesor no puede ver sale vacía (como su ficha)', async () => {
    const r = montar();
    await r.service.registrarEntrante(connect());
    r.identity.puedeVer.mockResolvedValueOnce(false);
    expect(await r.service.listarDePersona(asesor, 'p1')).toEqual([]);
    expect(r.identity.puedeVer).toHaveBeenCalledWith(expect.objectContaining({ userId: 'asesor1', accountId: 'acc-1' }), 'p1');
  });

  it('si puede ver a la persona, ve sus llamadas', async () => {
    const r = montar();
    await r.service.registrarEntrante(connect());
    expect(await r.service.listarDePersona(asesor, 'p1')).toHaveLength(1);
  });
});

describe('Panel de cierre: huecos de prueba que dejaron los mutantes', () => {
  it('pregunta si cada persona está conectada EN la cuenta de la llamada', async () => {
    const r = montar();
    await r.service.registrarEntrante(connect());
    expect(r.realtime.estaConectado.mock.calls.length).toBeGreaterThan(0);
    for (const [, cuenta] of r.realtime.estaConectado.mock.calls) expect(cuenta).toBe('acc-1');
  });

  it('el cierre «sonando» y el «contestando» tienen ids de trabajo distintos (si fueran iguales, BullMQ ignoraría el segundo)', async () => {
    const r = montar();
    await r.service.registrarEntrante(connect());
    await r.service.responder(asesor, 'call1', 'v=0');
    const ids = r.queue.add.mock.calls.map((c) => (c as unknown as [string, unknown, { jobId: string }])[2].jobId);
    expect(ids).toContain('vence_call1');
    expect(ids).toContain('vence_c_call1');
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('si no se puede programar el cierre al contestar, contestar igual funciona', async () => {
    const r = montar();
    await r.service.registrarEntrante(connect());
    r.queue.add.mockRejectedValueOnce(new Error('Redis caído'));
    await expect(r.service.responder(asesor, 'call1', 'v=0')).resolves.toBeUndefined();
    expect(r.filas[0]!.status).toBe('ANSWERING');
  });

  it('el cierre «contestando» con una lectura vieja (ya conectada en la base) no corta la llamada viva en Meta', async () => {
    const r = montar();
    await r.service.registrarEntrante(connect());
    await r.service.responder(asesor, 'call1', 'v=0');
    const vieja = { ...r.filas[0]! };
    await r.service.confirmarAudio(asesor, 'call1', 'v=0');
    r.channels.accionDeLlamada.mockClear();
    r.prisma.call.findFirst.mockResolvedValueOnce(vieja);
    await r.service.vence('acc-1', 'call1', 'contestando');
    expect(r.channels.accionDeLlamada).not.toHaveBeenCalled();
    expect(r.filas[0]!.status).toBe('ACCEPTED');
  });

  it('un aviso que llega muy tarde nunca programa un cierre con espera negativa', async () => {
    const r = montar();
    await r.service.registrarEntrante(connect({ timestamp: '2026-12-12T09:59:30Z' }));
    const opciones = (r.queue.add.mock.calls[0] as unknown as [string, unknown, { delay: number }])[2];
    expect(opciones.delay).toBeGreaterThanOrEqual(0);
  });
});

describe('Parte 3: nadie conectado (AC15)', () => {
  it('sin nadie conectado la llamada queda no atendida y se avisa UNA vez, a la persona asignada y a la gerencia', async () => {
    const r = montar({ conectados: [], asignada: 'asesor1' });
    const call = await r.service.registrarEntrante(connect());
    expect(r.filas[0]).toMatchObject({ status: 'MISSED', endReason: 'Nadie estaba conectado' });
    expect(call?.id).toBe('call1');
    expect(avisos(r)).toEqual([]);
    expect(r.events.publish).toHaveBeenCalledTimes(1);
    const [cuenta, tipo, datos] = r.events.publish.mock.calls[0] as [string, string, { callId: string; conversationId: string; userIds: string[] }];
    expect([cuenta, tipo]).toEqual(['acc-1', 'call.unattended']);
    expect(datos).toMatchObject({ callId: 'call1', conversationId: 'conv-1' });
    expect([...datos.userIds].sort()).toEqual(['asesor1', 'gerente']);
    expect(r.inbox.actualizarFilaLlamada).toHaveBeenCalledWith('acc-1', 'msg-1', { estado: 'MISSED' });
  });

  it('nadie conectado y nadie a quien avisar (solo asesores, sin asignada): igual queda no atendida al instante', async () => {
    const r = montar({ conectados: [], asignada: null, miembros: [{ userId: 'asesor1', role: 'ADVISOR' }] });
    await r.service.registrarEntrante(connect());
    expect(r.filas[0]).toMatchObject({ status: 'MISSED', endReason: 'Nadie estaba conectado' });
  });

  it('con alguien conectado suena y NO se avisa por el dispositivo', async () => {
    const r = montar({ conectados: ['asesor2'], asignada: null });
    await r.service.registrarEntrante(connect());
    expect(r.filas[0]!.status).toBe('RINGING');
    expect(r.events.publish).not.toHaveBeenCalled();
  });

  it('un reintento del aviso no repite el aviso del dispositivo', async () => {
    const r = montar({ conectados: [] });
    await r.service.registrarEntrante(connect());
    await r.service.registrarEntrante(connect(), { reintento: true });
    expect(r.events.publish).toHaveBeenCalledTimes(1);
  });

  it('si avisar por el dispositivo falla, la llamada igual queda registrada como no atendida', async () => {
    const r = montar({ conectados: [] });
    r.events.publish.mockRejectedValueOnce(new Error('Redis caído'));
    await expect(r.service.registrarEntrante(connect())).resolves.toMatchObject({ id: 'call1' });
    expect(r.filas[0]!.status).toBe('MISSED');
  });
});

describe('Parte 3: se cae quien contestó (AC3)', () => {
  async function contestada(r: ReturnType<typeof montar>, conectada = true) {
    await r.service.registrarEntrante(connect());
    await r.service.responder(asesor, 'call1', 'v=0 respuesta');
    if (conectada) await r.service.confirmarAudio(asesor, 'call1', 'v=0 respuesta');
    r.queue.add.mockClear();
    r.channels.accionDeLlamada.mockClear();
  }

  it('al desconectarse quien contestó se programa la revisión a los 10 s, con un id propio', async () => {
    const r = montar();
    await contestada(r);
    await r.service.alDesconectarse({ accountId: 'acc-1', userId: 'asesor1' });
    expect(r.queue.add).toHaveBeenCalledTimes(1);
    const [, datos, opciones] = r.queue.add.mock.calls[0] as unknown as [string, { vence: Record<string, string> }, { delay: number; jobId: string }];
    expect(datos.vence).toEqual({ accountId: 'acc-1', callId: 'call1', fase: 'desconexion' });
    expect(opciones.delay).toBe(10_000);
    expect(opciones.jobId).toBe('vence_d_call1');
  });

  it('si se desconecta otra persona (o la llamada no era suya o ya terminó) no se programa nada', async () => {
    const r = montar();
    await contestada(r);
    await r.service.alDesconectarse({ accountId: 'acc-1', userId: 'asesor2' });
    await r.service.alDesconectarse({ accountId: 'acc-2', userId: 'asesor1' });
    expect(r.queue.add).not.toHaveBeenCalled();
    await r.service.colgar(asesor, 'call1');
    r.queue.add.mockClear();
    await r.service.alDesconectarse({ accountId: 'acc-1', userId: 'asesor1' });
    expect(r.queue.add).not.toHaveBeenCalled();
  });

  it('a los 10 s sin volver: se corta en WhatsApp y la fila queda con la duración hasta ese momento', async () => {
    const r = montar();
    await contestada(r);
    vi.setSystemTime(new Date(AHORA.getTime() + 42_000));
    r.realtime.estaConectado.mockResolvedValue(false);
    await r.service.vence('acc-1', 'call1', 'desconexion');
    expect(r.channels.accionDeLlamada).toHaveBeenCalledWith(expect.anything(), 'terminate', 'wacid.A1');
    expect(r.filas[0]).toMatchObject({ status: 'ENDED' });
    expect(r.filas[0]!.durationSec).toBe(42);
    expect(r.filas[0]!.endReason).toBeNull();
    expect(r.inbox.actualizarFilaLlamada).toHaveBeenLastCalledWith('acc-1', 'msg-1', expect.objectContaining({ estado: 'ENDED', duracionSeg: expect.any(Number) }));
  });

  it('si volvió a conectarse a tiempo, no se toca la llamada', async () => {
    const r = montar();
    await contestada(r);
    r.realtime.estaConectado.mockResolvedValue(true);
    await r.service.vence('acc-1', 'call1', 'desconexion');
    expect(r.channels.accionDeLlamada).not.toHaveBeenCalled();
    expect(r.filas[0]!.status).toBe('ACCEPTED');
  });

  it('si se cayó antes de conectar el audio, también se vigila (a los 10 s, no a los 60 s)', async () => {
    const r = montar();
    await contestada(r, false);
    await r.service.alDesconectarse({ accountId: 'acc-1', userId: 'asesor1' });
    expect(r.queue.add).toHaveBeenCalledWith('vence', { vence: expect.objectContaining({ fase: 'desconexion' }) }, expect.objectContaining({ delay: 10_000 }));
  });

  it('una pestaña abierta en OTRA cuenta no cuenta como que volvió', async () => {
    const r = montar();
    await contestada(r);
    await r.service.vence('acc-1', 'call1', 'desconexion');
    expect(r.realtime.estaConectado).toHaveBeenCalledWith('asesor1', 'acc-1');
  });

  it('un fallo al vigilar la desconexión no sale hacia quien cierra el socket', async () => {
    const r = montar();
    r.prisma.call.findMany.mockRejectedValueOnce(new Error('BD caída'));
    await expect(r.service.alDesconectarse({ accountId: 'acc-1', userId: 'asesor1' })).resolves.toBeUndefined();
  });

  it('si aún no se había conectado el audio, queda no atendida y también se corta', async () => {
    const r = montar();
    await contestada(r, false);
    r.realtime.estaConectado.mockResolvedValue(false);
    await r.service.vence('acc-1', 'call1', 'desconexion');
    expect(r.filas[0]).toMatchObject({ status: 'MISSED', endReason: 'Se cayó la conexión de quien contestó' });
    expect(r.channels.accionDeLlamada).toHaveBeenCalledWith(expect.anything(), 'terminate', 'wacid.A1');
  });

  it('una llamada que ya terminó, o ajena a esa cuenta, no se vuelve a cortar', async () => {
    const r = montar();
    await contestada(r);
    await r.service.colgar(asesor, 'call1');
    r.channels.accionDeLlamada.mockClear();
    r.realtime.estaConectado.mockResolvedValue(false);
    await r.service.vence('acc-1', 'call1', 'desconexion');
    await r.service.vence('acc-2', 'call1', 'desconexion');
    expect(r.channels.accionDeLlamada).not.toHaveBeenCalled();
  });

  it('si WhatsApp ya la había cortado, igual queda cerrada en el CRM', async () => {
    const r = montar();
    await contestada(r);
    r.realtime.estaConectado.mockResolvedValue(false);
    r.channels.accionDeLlamada.mockRejectedValueOnce(Object.assign(new Error('ya terminó'), { llamadaTerminada: true }));
    await r.service.vence('acc-1', 'call1', 'desconexion');
    expect(r.filas[0]!.status).toBe('ENDED');
  });
});

describe('Parte 3: un fallo al avisar el cambio no deshace el cierre', () => {
  it('sin nadie conectado, aunque falle la fila del chat, igual se avisa por el dispositivo y se corta lo demás', async () => {
    const r = montar({ conectados: [] });
    r.inbox.actualizarFilaLlamada.mockRejectedValueOnce(new Error('BD caída'));
    await expect(r.service.registrarEntrante(connect())).resolves.toMatchObject({ id: 'call1' });
    expect(r.filas[0]!.status).toBe('MISSED');
    expect(r.events.publish).toHaveBeenCalledTimes(1);
  });

  it('al cortar por desconexión, aunque falle la fila del chat, igual se manda terminate a WhatsApp', async () => {
    const r = montar();
    await r.service.registrarEntrante(connect());
    await r.service.responder(asesor, 'call1', 'v=0 respuesta');
    await r.service.confirmarAudio(asesor, 'call1', 'v=0 respuesta');
    r.channels.accionDeLlamada.mockClear();
    r.realtime.estaConectado.mockResolvedValue(false);
    r.inbox.actualizarFilaLlamada.mockRejectedValueOnce(new Error('BD caída'));
    await r.service.vence('acc-1', 'call1', 'desconexion');
    expect(r.channels.accionDeLlamada).toHaveBeenCalledWith(expect.anything(), 'terminate', 'wacid.A1');
  });
});

describe('Parte 3: barrido de llamadas colgadas (4 h)', () => {
  it('cierra las conectadas hace más de 4 horas y deja las recientes', async () => {
    const r = montar();
    await r.service.registrarEntrante(connect());
    await r.service.responder(asesor, 'call1', 'v=0 respuesta');
    await r.service.confirmarAudio(asesor, 'call1', 'v=0 respuesta');
    r.channels.accionDeLlamada.mockClear();
    vi.setSystemTime(new Date(AHORA.getTime() + 4 * 3600_000 - 60_000));
    expect(await r.service.barrerColgadas()).toBe(0);
    expect(r.filas[0]!.status).toBe('ACCEPTED');
    vi.setSystemTime(new Date(AHORA.getTime() + 4 * 3600_000 + 60_000));
    expect(await r.service.barrerColgadas()).toBe(1);
    expect(r.channels.accionDeLlamada).toHaveBeenCalledWith(expect.anything(), 'terminate', 'wacid.A1');
    expect(r.filas[0]).toMatchObject({ status: 'ENDED', durationSec: 4 * 3600 + 60 });
    expect(await r.service.barrerColgadas()).toBe(0);
  });
});
