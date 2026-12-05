import { InboxController } from './inbox.controller.js';

/** Lo que el controlador le pasa al servicio en silenciar, favoritos y la lista de favoritos. */
function build() {
  const inbox = {
    list: vi.fn(async (_p: Record<string, unknown>) => ({ items: [] })),
    setMuted: vi.fn(async () => undefined),
    setFavorite: vi.fn(async () => undefined),
    countFavorites: vi.fn(async () => ({ count: 2 })),
    forwardMessages: vi.fn(async () => ({ results: [] })),
  };
  const controller = new (InboxController as unknown as new (i: unknown) => InboxController)(inbox);
  return { controller, inbox };
}

describe('InboxController: silenciar y favoritos', () => {
  it('«favorite=true» llega a la lista como verdadero y sin él como falso', async () => {
    const { controller, inbox } = build();
    await controller.list({ favorite: 'true' } as never);
    await controller.list({} as never);
    expect(inbox.list.mock.calls[0]![0]).toMatchObject({ favorite: true });
    expect(inbox.list.mock.calls[1]![0]).toMatchObject({ favorite: false });
  });

  it('silenciar pasa la duración y activar el sonido pasa null', async () => {
    const { controller, inbox } = build();
    await controller.mute('c1', { duration: '1w' });
    await controller.unmute('c1');
    expect(inbox.setMuted).toHaveBeenNthCalledWith(1, 'c1', '1w');
    expect(inbox.setMuted).toHaveBeenNthCalledWith(2, 'c1', null);
  });

  it('favorito y quitar favorito', async () => {
    const { controller, inbox } = build();
    await controller.favorite('c1');
    await controller.unfavorite('c1');
    expect(inbox.setFavorite).toHaveBeenNthCalledWith(1, 'c1', true);
    expect(inbox.setFavorite).toHaveBeenNthCalledWith(2, 'c1', false);
  });

  it('el contador de favoritos sale del servicio', async () => {
    const { controller } = build();
    expect(await controller.countFavorites()).toEqual({ count: 2 });
  });

  it('reenviar pasa el chat de origen y lo pedido al servicio', async () => {
    const { controller, inbox } = build();
    const body = { messageIds: ['m1', 'm2'], destinationIds: ['c2'], clientId: 'cli-12345' };
    await controller.forward('c1', body);
    expect(inbox.forwardMessages).toHaveBeenCalledWith('c1', body);
  });
});
