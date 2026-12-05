import { DEFAULT_RECIPIENT_CAP, MAX_RECIPIENT_CAP, MESSAGING_LIMIT_CACHE_MS, MessagingLimitService, recipientCapFromTier } from './messaging-limit.js';

/** R45: tope de destinatarios por difusión a partir del límite de mensajes de Meta. */
describe('recipientCapFromTier', () => {
  it('constantes con nombre: máximo 10 000 y 5 000 por defecto', () => {
    expect(MAX_RECIPIENT_CAP).toBe(10_000);
    expect(DEFAULT_RECIPIENT_CAP).toBe(5_000);
    expect(MESSAGING_LIMIT_CACHE_MS).toBe(10 * 60_000);
  });

  it.each([
    ['TIER_50', 50],
    ['TIER_250', 250],
    ['TIER_1K', 1_000],
    ['TIER_1000', 1_000],
    ['TIER_2K', 2_000],
    ['TIER_2000', 2_000],
    ['TIER_10K', 10_000],
    ['TIER_100K', 10_000], // el máximo manda
    ['TIER_UNLIMITED', 10_000],
    [' tier_250 ', 250], // tolerante con mayúsculas y espacios
  ])('%s → %i', (raw, cap) => {
    expect(recipientCapFromTier(raw)).toBe(cap);
  });

  it.each([['TIER_RARO'], [''], ['250'], [undefined], [null], [250], [{}]])('valor desconocido %j → 5 000', (raw) => {
    expect(recipientCapFromTier(raw as never)).toBe(5_000);
  });
});

describe('MessagingLimitService', () => {
  const channel = (id: string, accountId: string) => ({ id, accountId, type: 'WHATSAPP' });
  function build(limit: (channelId: string) => Promise<string | undefined> | string | undefined = () => 'TIER_250') {
    const owned = new Map([['A:c1', channel('c1', 'A')], ['B:c2', channel('c2', 'B')]]);
    const channels = {
      findById: vi.fn(async (accountId: string, id: string) => owned.get(`${accountId}:${id}`) ?? null),
      messagingLimit: vi.fn(async (c: { id: string }) => limit(c.id)),
    };
    const service = new MessagingLimitService(channels as never);
    let now = 1_000_000;
    service.now = () => now;
    return { service, channels, advance: (ms: number) => { now += ms; } };
  }

  it('devuelve el tope del nivel del número', async () => {
    const { service } = build(() => 'TIER_2K');
    expect(await service.recipientCap('A', 'c1')).toBe(2_000);
  });

  it('dos consultas seguidas hacen una sola llamada a Meta; pasados 10 minutos se vuelve a leer', async () => {
    const { service, channels, advance } = build();
    await service.recipientCap('A', 'c1');
    await service.recipientCap('A', 'c1');
    expect(channels.messagingLimit).toHaveBeenCalledTimes(1);
    advance(MESSAGING_LIMIT_CACHE_MS - 1);
    await service.recipientCap('A', 'c1');
    expect(channels.messagingLimit).toHaveBeenCalledTimes(1);
    advance(2);
    await service.recipientCap('A', 'c1');
    expect(channels.messagingLimit).toHaveBeenCalledTimes(2);
  });

  it('dos consultas a la vez comparten la misma llamada', async () => {
    const { service, channels } = build();
    await Promise.all([service.recipientCap('A', 'c1'), service.recipientCap('A', 'c1'), service.recipientCap('A', 'c1')]);
    expect(channels.messagingLimit).toHaveBeenCalledTimes(1);
  });

  it('el dato de una cuenta jamás sirve a otra: cada cuenta y canal tiene el suyo, y un canal ajeno no se lee ni se guarda', async () => {
    const { service, channels } = build((id) => (id === 'c1' ? 'TIER_250' : 'TIER_10K'));
    expect(await service.recipientCap('A', 'c1')).toBe(250);
    expect(await service.recipientCap('B', 'c2')).toBe(10_000);
    // la cuenta B pide el canal de A: no existe para ella → tope por defecto, sin llamar a Meta con el canal de A
    expect(await service.recipientCap('B', 'c1')).toBe(5_000);
    expect(channels.messagingLimit.mock.calls.map((c) => (c[0] as { id: string }).id)).toEqual(['c1', 'c2']);
    expect(await service.recipientCap('A', 'c1')).toBe(250); // y lo de A sigue siendo de A
  });

  it('error, tiempo agotado o canal sin dato → 5 000, sin lanzar; un fallo no se guarda 10 minutos (se reintenta al minuto)', async () => {
    let fail = true;
    const { service, channels, advance } = build(() => { if (fail) throw new Error('Meta caído TOKEN'); return 'TIER_250'; });
    expect(await service.recipientCap('A', 'c1')).toBe(5_000);
    expect(await service.recipientCap('A', 'c1')).toBe(5_000);
    expect(channels.messagingLimit).toHaveBeenCalledTimes(1);
    fail = false;
    advance(61_000);
    expect(await service.recipientCap('A', 'c1')).toBe(250);
  });

  it('si la lectura falla y hubo una buena antes (aunque ya caducó), se usa ese último valor bueno, no los 5 000', async () => {
    let fail = false;
    const { service, channels, advance } = build(() => { if (fail) throw new Error('Meta caído'); return 'TIER_250'; });
    expect(await service.recipientCap('A', 'c1')).toBe(250);
    advance(MESSAGING_LIMIT_CACHE_MS + 1); // caducó
    fail = true;
    expect(await service.recipientCap('A', 'c1')).toBe(250);
    expect(await service.recipientCap('A', 'c1')).toBe(250); // y el fallo se guarda poco: el siguiente intento es pronto
    expect(channels.messagingLimit).toHaveBeenCalledTimes(2);
    advance(61_000);
    fail = false;
    expect(await service.recipientCap('A', 'c1')).toBe(250);
    expect(channels.messagingLimit).toHaveBeenCalledTimes(3);
  });

  it('el último valor bueno es por cuenta y canal: el fallo de otro canal sigue dando 5 000; un valor desconocido de Meta no cuenta como lectura buena', async () => {
    let fail = false;
    const { service, advance } = build((id) => { if (fail) throw new Error('x'); return id === 'c1' ? 'TIER_250' : 'TIER_RARO'; });
    expect(await service.recipientCap('A', 'c1')).toBe(250);
    expect(await service.recipientCap('B', 'c2')).toBe(5_000); // desconocido
    advance(MESSAGING_LIMIT_CACHE_MS + 1);
    fail = true;
    expect(await service.recipientCap('A', 'c1')).toBe(250);
    expect(await service.recipientCap('B', 'c2')).toBe(5_000);
  });

  it('si ni siquiera se puede leer el canal de la base, devuelve 5 000 y no lanza', async () => {
    const { service, channels } = build();
    channels.findById.mockRejectedValueOnce(new Error('base caída'));
    expect(await service.recipientCap('A', 'c1')).toBe(5_000);
  });

  it('valor desconocido → 5 000 (y sí se guarda 10 minutos: Meta contestó)', async () => {
    const { service, channels } = build(() => 'TIER_RARO');
    expect(await service.recipientCap('A', 'c1')).toBe(5_000);
    await service.recipientCap('A', 'c1');
    expect(channels.messagingLimit).toHaveBeenCalledTimes(1);
  });
});
