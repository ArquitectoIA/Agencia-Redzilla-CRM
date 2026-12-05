import { BadRequestException, ForbiddenException, NotFoundException, PayloadTooLargeException, UnprocessableEntityException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { TenantContext } from '../../common/context/tenant-context.js';
import { InboxService } from './inbox.service.js';

/** Reenviar uno o varios mensajes a uno o varios chats: el mismo envío de siempre, con sus mismas reglas, y un aviso por chat. */
const DATOS = new Uint8Array([1, 2, 3, 4]);
const adjunto = (extra: object = {}) => ({ kind: 'IMAGE', mimeType: 'image/jpeg', fileName: 'foto.jpg', sizeBytes: 4, storageRef: 'acc-1/foto', providerMediaId: 'wa-foto', status: 'READY', ...extra });
const msg = (id: string, extra: object = {}) => ({ id, type: 'TEXT', body: `texto ${id}`, status: 'SENT', direction: 'OUTBOUND', payload: null, attachment: null, createdAt: new Date(`2026-12-05T10:0${id.slice(-1)}:00Z`), ...extra });

function setup(opts: { mensajes?: unknown[]; destinos?: Record<string, { canSend?: boolean; windowOpen?: boolean; falla?: boolean }>; yaEnviado?: unknown; adjuntoCreado?: unknown; falloAlCrear?: boolean; fetchMedia?: () => Promise<unknown> } = {}) {
  const mensajes = opts.mensajes ?? [msg('m1'), msg('m2')];
  const prisma = {
    message: { findMany: vi.fn().mockResolvedValue(mensajes), findFirst: vi.fn().mockResolvedValue(opts.yaEnviado ?? null) },
    conversation: { update: vi.fn().mockResolvedValue({}), findFirstOrThrow: vi.fn().mockResolvedValue({ channel: { type: 'WHATSAPP_CLOUD' } }) },
    // Por defecto el archivo guardado ya lo usa algún mensaje (se creó el adjunto); con `null`, quedó suelto en el disco.
    messageAttachment: { findFirst: vi.fn().mockResolvedValue(opts.adjuntoCreado === undefined ? { id: 'adj' } : opts.adjuntoCreado) },
    conversationUserState: { upsert: vi.fn().mockResolvedValue({}) },
    membership: { findFirst: vi.fn().mockResolvedValue({ createdAt: new Date() }) },
  };
  const fetchMedia = vi.fn(opts.fetchMedia ?? (async () => ({ data: DATOS, mimeType: 'image/jpeg' })));
  const channels = { adapter: vi.fn().mockReturnValue({ fetchMedia }) };
  const storage = { save: vi.fn(), remove: vi.fn().mockResolvedValue(undefined), read: vi.fn().mockResolvedValue(DATOS) };
  const service = new InboxService(prisma as never, { toAccount: vi.fn(), toUser: vi.fn() } as never, { publish: vi.fn() } as never, channels as never, {} as never, storage as never);
  const destinos = opts.destinos ?? { c2: {}, c3: {} };
  vi.spyOn(service, 'get').mockImplementation((async (id: string) => {
    if (id === 'c1') return { send: { canSend: true }, window: { isOpen: true } };
    const d = destinos[id];
    if (!d) throw new NotFoundException('Conversación no encontrada');
    return { send: { canSend: d.canSend ?? true, reason: d.canSend === false ? 'CHANNEL_DISCONNECTED' : null }, window: { isOpen: d.windowOpen ?? true }, awaitingSince: null, firstResponseAt: null, aiState: 'PAUSED', assigneeId: 'u1' };
  }) as never);
  const liberar = vi.spyOn(service, 'liberarEspacio');
  const deliver = vi.spyOn(service, 'deliver').mockImplementation((async (_acc: string, conv: string, input: { clientId?: string }) => {
    if (opts.falloAlCrear) throw new Error('no se pudo crear el mensaje');
    const falla = destinos[conv]?.falla;
    return { id: `${conv}-${input.clientId}`, status: falla ? 'FAILED' : 'SENT', error: falla ? 'Media upload error' : null };
  }) as never);
  const guardar = vi.spyOn(service, 'reservarEspacioYGuardar').mockResolvedValue('acc-1/nuevo');
  const run = <T>(fn: () => Promise<T>, role: 'ADVISOR' | 'VIEWER' = 'ADVISOR') => TenantContext.run({ userId: 'u1', accountId: 'acc-1', role, isPlatformAdmin: false }, fn);
  const reenviar = (input: { messageIds?: string[]; destinationIds?: string[]; clientId?: string } = {}, role: 'ADVISOR' | 'VIEWER' = 'ADVISOR') =>
    run(() => service.forwardMessages('c1', { messageIds: input.messageIds ?? ['m1', 'm2'], destinationIds: input.destinationIds ?? ['c2', 'c3'], clientId: input.clientId ?? 'cli-12345' }), role);
  return { service, prisma, storage, deliver, guardar, liberar, fetchMedia, reenviar };
}

describe('Reenviar mensajes', () => {
  it('manda los mensajes en el orden en que se crearon a cada chat, marcados como reenviados y del asesor', async () => {
    const { prisma, deliver, reenviar } = setup();
    const { results } = await reenviar({ messageIds: ['m2', 'm1'] });
    expect(prisma.message.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ accountId: 'acc-1', conversationId: 'c1', id: { in: ['m2', 'm1'] } }), orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] }));
    const aC2 = deliver.mock.calls.filter((c) => c[1] === 'c2').map((c) => c[2].clientId);
    expect(aC2).toEqual(['cli-12345:m1', 'cli-12345:m2']);
    expect(deliver).toHaveBeenCalledWith('acc-1', 'c3', expect.objectContaining({ senderType: 'USER', senderUserId: 'u1', type: 'TEXT', body: 'texto m1', forwarded: true }));
    expect(results).toEqual([
      { conversationId: 'c2', sent: 2, failed: [] },
      { conversationId: 'c3', sent: 2, failed: [] },
    ]);
  });

  it('una imagen propia reusa su archivo del disco, con su pie de foto y sin ocupar espacio nuevo', async () => {
    const { deliver, storage, guardar, fetchMedia, reenviar } = setup({ mensajes: [msg('m1', { type: 'IMAGE', body: 'Mira', attachment: adjunto() })] });
    await reenviar({ messageIds: ['m1'], destinationIds: ['c2'] });
    expect(storage.read).toHaveBeenCalledWith('acc-1', 'acc-1/foto');
    expect(guardar).not.toHaveBeenCalled();
    expect(fetchMedia).not.toHaveBeenCalled();
    expect(deliver).toHaveBeenCalledWith('acc-1', 'c2', expect.objectContaining({ type: 'IMAGE', body: 'Mira', forwarded: true, media: { storageRef: 'acc-1/foto', mimeType: 'image/jpeg', fileName: 'foto.jpg', sizeBytes: 4, data: DATOS } }));
  });

  it('un audio no lleva texto, y un sticker sale como sticker', async () => {
    const audio = msg('m1', { type: 'AUDIO', body: 'no debe ir', attachment: adjunto({ kind: 'AUDIO', mimeType: 'audio/ogg', fileName: 'nota.ogg' }) });
    const sticker = msg('m2', { type: 'IMAGE', body: null, payload: { kind: 'sticker' }, attachment: adjunto({ mimeType: 'image/webp', fileName: 's.webp' }) });
    const { deliver, reenviar } = setup({ mensajes: [audio, sticker] });
    await reenviar({ destinationIds: ['c2'] });
    expect(deliver.mock.calls[0][2].body).toBeUndefined();
    expect(deliver.mock.calls[0][2]).toMatchObject({ type: 'AUDIO' });
    expect(deliver.mock.calls[1][2]).toMatchObject({ type: 'IMAGE', sticker: true });
    expect(deliver.mock.calls[1][2].body).toBeUndefined();
  });

  it('el archivo que mandó el cliente se pide a WhatsApp y se guarda una sola vez para todos los chats', async () => {
    const delCliente = msg('m1', { type: 'IMAGE', direction: 'INBOUND', body: null, attachment: adjunto({ storageRef: null }) });
    const { deliver, guardar, fetchMedia, reenviar } = setup({ mensajes: [delCliente] });
    await reenviar({ messageIds: ['m1'], destinationIds: ['c2', 'c3'] });
    expect(fetchMedia).toHaveBeenCalledTimes(1);
    expect(fetchMedia).toHaveBeenCalledWith(expect.anything(), 'wa-foto');
    expect(guardar).toHaveBeenCalledTimes(1);
    expect(deliver).toHaveBeenCalledTimes(2);
    expect(deliver.mock.calls.every((c) => c[2].media?.storageRef === 'acc-1/nuevo')).toBe(true);
  });

  it('el espacio que se reservó al guardar el archivo del cliente se libera al terminar, y el archivo en uso se queda', async () => {
    const delCliente = msg('m1', { type: 'IMAGE', direction: 'INBOUND', body: null, attachment: adjunto({ storageRef: null }) });
    const { storage, liberar, reenviar } = setup({ mensajes: [delCliente] });
    await reenviar({ messageIds: ['m1'], destinationIds: ['c2', 'c3'] });
    expect(liberar).toHaveBeenCalledTimes(1);
    expect(liberar).toHaveBeenCalledWith('acc-1', DATOS.byteLength);
    expect(storage.remove).not.toHaveBeenCalled();
  });

  it('si no llegó a crearse ningún mensaje con ese archivo, se libera el espacio y se borra del disco', async () => {
    const delCliente = msg('m1', { type: 'IMAGE', direction: 'INBOUND', body: null, attachment: adjunto({ storageRef: null }) });
    const { storage, liberar, reenviar } = setup({ mensajes: [delCliente], adjuntoCreado: null, falloAlCrear: true });
    const { results } = await reenviar({ messageIds: ['m1'], destinationIds: ['c2'] });
    expect(results[0]).toMatchObject({ sent: 0, failed: [{ messageId: 'm1' }] });
    expect(liberar).toHaveBeenCalledWith('acc-1', DATOS.byteLength);
    expect(storage.remove).toHaveBeenCalledWith('acc-1', 'acc-1/nuevo');
  });

  it('el archivo propio del equipo no reserva espacio ni se borra', async () => {
    const { storage, liberar, reenviar } = setup({ mensajes: [msg('m1', { type: 'IMAGE', body: null, attachment: adjunto() })], adjuntoCreado: null, falloAlCrear: true });
    await reenviar({ messageIds: ['m1'], destinationIds: ['c2'] });
    expect(liberar).not.toHaveBeenCalled();
    expect(storage.remove).not.toHaveBeenCalled();
  });

  it('si el archivo ya no se puede obtener, ese mensaje no sale con su motivo y los demás sí', async () => {
    const roto = msg('m1', { type: 'IMAGE', direction: 'INBOUND', body: null, attachment: adjunto({ storageRef: null }) });
    const { deliver, reenviar } = setup({ mensajes: [roto, msg('m2')], fetchMedia: async () => { throw new Error('Media expired'); } });
    const { results } = await reenviar({ messageIds: ['m1', 'm2'], destinationIds: ['c2'] });
    expect(deliver).toHaveBeenCalledTimes(1);
    // El detalle técnico no le llega a la persona; solo el motivo en sencillo.
    expect(results[0]).toEqual({ conversationId: 'c2', sent: 1, failed: [{ messageId: 'm1', reason: 'El archivo ya no está disponible' }] });
  });

  it('si la cuenta no tiene espacio para guardar el archivo del cliente, se dice tal cual y los demás mensajes salen', async () => {
    const delCliente = msg('m1', { type: 'IMAGE', direction: 'INBOUND', body: null, attachment: adjunto({ storageRef: null }) });
    const { guardar, reenviar } = setup({ mensajes: [delCliente, msg('m2')] });
    guardar.mockRejectedValue(new PayloadTooLargeException('La cuenta llegó al límite de espacio para archivos.'));
    const { results } = await reenviar({ messageIds: ['m1', 'm2'], destinationIds: ['c2'] });
    expect(results[0]).toEqual({ conversationId: 'c2', sent: 1, failed: [{ messageId: 'm1', reason: 'La cuenta llegó al límite de espacio para archivos.' }] });
  });

  it('un documento y un video llevan su texto de pie; un sticker y un audio, nunca', async () => {
    const doc = msg('m1', { type: 'DOCUMENT', body: 'Contrato', attachment: adjunto({ kind: 'DOCUMENT', mimeType: 'application/pdf', fileName: 'c.pdf' }) });
    const video = msg('m2', { type: 'VIDEO', body: 'Mira el local', attachment: adjunto({ kind: 'VIDEO', mimeType: 'video/mp4', fileName: 'v.mp4' }) });
    const sticker = msg('m3', { type: 'IMAGE', body: 'texto que no debe ir', payload: { kind: 'sticker' }, attachment: adjunto({ mimeType: 'image/webp', fileName: 's.webp' }) });
    const { deliver, reenviar } = setup({ mensajes: [doc, video, sticker] });
    await reenviar({ messageIds: ['m1', 'm2', 'm3'], destinationIds: ['c2'] });
    expect(deliver.mock.calls[0]?.[2]).toMatchObject({ type: 'DOCUMENT', body: 'Contrato' });
    expect(deliver.mock.calls[1]?.[2]).toMatchObject({ type: 'VIDEO', body: 'Mira el local' });
    expect(deliver.mock.calls[2]?.[2]).toMatchObject({ type: 'IMAGE', sticker: true });
    expect(deliver.mock.calls[2]?.[2].body).toBeUndefined();
  });

  describe('videos y audios pesados', () => {
    const MB = 1024 * 1024;
    const pesado = (mb: number, extra: object = {}) => msg('m1', { type: 'VIDEO', body: 'Mira', attachment: adjunto({ kind: 'VIDEO', mimeType: 'video/mp4', fileName: 'fiesta.mp4', sizeBytes: mb * MB, ...extra }) });
    const conPeso = (mb: number) => {
      const t = setup({ mensajes: [pesado(mb)] });
      t.storage.read.mockResolvedValue(new Uint8Array(mb * MB));
      return t;
    };

    it('un video de más de 16 MB sale como archivo (WhatsApp no deja pasar más como video), con su nombre y su texto', async () => {
      const { deliver, reenviar } = conPeso(40);
      const { results } = await reenviar({ messageIds: ['m1'], destinationIds: ['c2'] });
      expect(deliver).toHaveBeenCalledTimes(1);
      expect(deliver.mock.calls[0]?.[2]).toMatchObject({ type: 'DOCUMENT', body: 'Mira', forwarded: true, media: { mimeType: 'video/mp4', fileName: 'fiesta.mp4', sizeBytes: 40 * MB } });
      expect(results[0]).toEqual({ conversationId: 'c2', sent: 1, failed: [] });
    });

    it('un video de justo 16 MB sigue saliendo como video', async () => {
      const { deliver, reenviar } = conPeso(16);
      await reenviar({ messageIds: ['m1'], destinationIds: ['c2'] });
      expect(deliver.mock.calls[0]?.[2]).toMatchObject({ type: 'VIDEO' });
    });

    it('si el archivo guardado no trae nombre, el que sale lleva la extensión para que el cliente pueda abrirlo', async () => {
      const t = setup({ mensajes: [pesado(30, { fileName: null })] });
      t.storage.read.mockResolvedValue(new Uint8Array(30 * MB));
      await t.reenviar({ messageIds: ['m1'], destinationIds: ['c2'] });
      expect(t.deliver.mock.calls[0]?.[2]?.media?.fileName).toBe('archivo.mp4');
    });

    it('un audio pesado también sale como archivo, y sin texto', async () => {
      const t = setup({ mensajes: [msg('m1', { type: 'AUDIO', body: 'no va', attachment: adjunto({ kind: 'AUDIO', mimeType: 'audio/mp4', fileName: 'charla.m4a', sizeBytes: 20 * MB }) })] });
      t.storage.read.mockResolvedValue(new Uint8Array(20 * MB));
      await t.reenviar({ messageIds: ['m1'], destinationIds: ['c2'] });
      expect(t.deliver.mock.calls[0]?.[2]).toMatchObject({ type: 'DOCUMENT', media: { fileName: 'charla.m4a' } });
      expect(t.deliver.mock.calls[0]?.[2]?.body).toBeUndefined();
    });

    it('justo 100 MB todavía sale como archivo', async () => {
      const { deliver, reenviar } = conPeso(100);
      await reenviar({ messageIds: ['m1'], destinationIds: ['c2'] });
      expect(deliver.mock.calls[0]?.[2]).toMatchObject({ type: 'DOCUMENT' });
    });

    it('una imagen de más de 5 MB no sale y el aviso dice su tope real (5 MB), no el de los videos', async () => {
      const t = setup({ mensajes: [msg('m1', { type: 'IMAGE', body: null, attachment: adjunto({ sizeBytes: 6 * MB }) })] });
      t.storage.read.mockResolvedValue(new Uint8Array(6 * MB));
      const { results } = await t.reenviar({ messageIds: ['m1'], destinationIds: ['c2'] });
      expect(t.deliver).not.toHaveBeenCalled();
      expect(results[0]?.failed[0]?.reason).toContain('es 5 MB');
    });

    it('si los archivos elegidos pesan juntos más de 300 MB, se pide reenviar en tandas y no se lee ninguno', async () => {
      const t = setup({ mensajes: [pesado(100), { ...pesado(100), id: 'm2' }, { ...pesado(100), id: 'm3' }, { ...pesado(1), id: 'm4' }] });
      await expect(t.reenviar({ messageIds: ['m1', 'm2', 'm3', 'm4'], destinationIds: ['c2'] })).rejects.toBeInstanceOf(PayloadTooLargeException);
      expect(t.storage.read).not.toHaveBeenCalled();
      expect(t.deliver).not.toHaveBeenCalled();
    });

    it('de más de 100 MB no sale (ni como archivo) y se explica en sencillo; los demás mensajes sí salen', async () => {
      const t = setup({ mensajes: [pesado(120), msg('m2')] });
      t.storage.read.mockResolvedValue(new Uint8Array(120 * MB));
      const { results } = await t.reenviar({ messageIds: ['m1', 'm2'], destinationIds: ['c2'] });
      expect(t.deliver).toHaveBeenCalledTimes(1);
      expect(results[0]?.sent).toBe(1);
      expect(results[0]?.failed).toEqual([{ messageId: 'm1', reason: expect.stringContaining('máximo para este tipo es 100 MB') }]);
    });
  });

  it('un chat con la ventana de 24 h cerrada no recibe nada y se avisa; el otro sí recibe', async () => {
    const { deliver, reenviar } = setup({ destinos: { c2: { windowOpen: false }, c3: {} } });
    const { results } = await reenviar();
    expect(results[0]).toEqual({ conversationId: 'c2', sent: 0, failed: [], blocked: { code: 'WINDOW_CLOSED', message: expect.stringContaining('24 h') } });
    expect(results[1]).toMatchObject({ conversationId: 'c3', sent: 2 });
    expect(deliver.mock.calls.every((c) => c[1] === 'c3')).toBe(true);
  });

  it('un canal sin conexión o un chat al que no se tiene acceso también quedan avisados sin frenar a los demás', async () => {
    const { results } = await setup({ destinos: { c2: { canSend: false }, c3: {} } }).reenviar({ destinationIds: ['c2', 'c3', 'c9'] });
    expect(results[0]?.blocked?.code).toBe('CHANNEL_DISCONNECTED');
    expect(results[1]?.sent).toBe(2);
    expect(results[2]).toMatchObject({ conversationId: 'c9', sent: 0, blocked: { code: 'NOT_FOUND' } });
  });

  it('si WhatsApp rechaza un mensaje, se cuenta como fallido con su motivo y siguen los demás chats', async () => {
    const { results } = await setup({ destinos: { c2: { falla: true }, c3: {} } }).reenviar();
    expect(results[0]).toEqual({ conversationId: 'c2', sent: 0, failed: [{ messageId: 'm1', reason: 'Media upload error' }, { messageId: 'm2', reason: 'Media upload error' }] });
    expect(results[1].sent).toBe(2);
  });

  it('repetir el mismo reenvío no duplica: lo que ya salió se cuenta como enviado sin volver a mandarlo', async () => {
    const { deliver, prisma, reenviar } = setup({ yaEnviado: { id: 'ya', status: 'SENT' } });
    const { results } = await reenviar();
    expect(deliver).not.toHaveBeenCalled();
    expect(results.map((r) => r.sent)).toEqual([2, 2]);
    // Se busca por chat de destino y por el identificador de cada copia, no uno solo para todos.
    expect(prisma.message.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { accountId: 'acc-1', conversationId: 'c2', clientId: 'cli-12345:m1' } }));
    expect(prisma.message.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { accountId: 'acc-1', conversationId: 'c3', clientId: 'cli-12345:m2' } }));
  });

  it('si la copia anterior había fallado, o sigue enviándose, no se cuenta como enviada ni se manda otra vez', async () => {
    const fallida = setup({ mensajes: [msg('m1')], yaEnviado: { id: 'ya', status: 'FAILED', error: 'Media upload error' } });
    const r1 = await fallida.reenviar({ messageIds: ['m1'], destinationIds: ['c2'] });
    expect(r1.results[0]).toEqual({ conversationId: 'c2', sent: 0, failed: [{ messageId: 'm1', reason: 'Media upload error' }] });
    const enCurso = setup({ mensajes: [msg('m1')], yaEnviado: { id: 'ya', status: 'PENDING' } });
    const r2 = await enCurso.reenviar({ messageIds: ['m1'], destinationIds: ['c2'] });
    expect(r2.results[0]?.sent).toBe(0);
    expect(r2.results[0]?.failed[0]?.reason).toMatch(/Todavía se está enviando/);
    expect(fallida.deliver).not.toHaveBeenCalled();
    expect(enCurso.deliver).not.toHaveBeenCalled();
  });

  it('si una petición igual, a la vez, ya creó el mismo mensaje, se cuenta como enviado y no como fallo', async () => {
    const { deliver, reenviar } = setup({ mensajes: [msg('m1')] });
    deliver.mockRejectedValue(Object.assign(new Error('Unique constraint failed'), { code: 'P2002' }));
    const { results } = await reenviar({ messageIds: ['m1'], destinationIds: ['c2'] });
    expect(results[0]).toEqual({ conversationId: 'c2', sent: 1, failed: [] });
  });

  it('si el envío lanza un error inesperado, ese mensaje queda fallido con un motivo genérico y no sale el detalle interno', async () => {
    const { prisma, reenviar } = setup({ mensajes: [msg('m1')], falloAlCrear: true });
    const { results } = await reenviar({ messageIds: ['m1'], destinationIds: ['c2'] });
    expect(results[0]).toEqual({ conversationId: 'c2', sent: 0, failed: [{ messageId: 'm1', reason: 'No se pudo enviar este mensaje' }] });
    // Si nada salió, no cuenta como respuesta del equipo en ese chat.
    expect(prisma.conversation.update).not.toHaveBeenCalled();
  });

  it('acepta justo el máximo: 20 mensajes y 5 chats', async () => {
    const mensajes = Array.from({ length: 20 }, (_, i) => msg(`m${i % 10}`, { id: `x${i}` }));
    const destinos = Object.fromEntries(['c2', 'c3', 'c4', 'c5', 'c6'].map((c) => [c, {}]));
    const { deliver, reenviar } = setup({ mensajes, destinos });
    await reenviar({ messageIds: mensajes.map((m) => (m as { id: string }).id), destinationIds: Object.keys(destinos) });
    expect(deliver).toHaveBeenCalledTimes(100);
  });

  it('cuenta como respuesta del equipo en cada chat al que sí salió algo', async () => {
    const { prisma, reenviar } = setup({ destinos: { c2: { windowOpen: false }, c3: {} } });
    await reenviar();
    expect(prisma.conversation.update).toHaveBeenCalledTimes(1);
    expect(prisma.conversation.update).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'c3' } }));
  });

  it('el observador no reenvía', async () => {
    const { deliver, reenviar } = setup();
    await expect(reenviar({}, 'VIEWER')).rejects.toBeInstanceOf(ForbiddenException);
    expect(deliver).not.toHaveBeenCalled();
  });

  it('el chat de origen no puede estar entre los destinos, ni se pasan los topes', async () => {
    const { deliver, reenviar } = setup();
    await expect(reenviar({ destinationIds: ['c1', 'c2'] })).rejects.toBeInstanceOf(BadRequestException);
    await expect(reenviar({ destinationIds: ['a', 'b', 'c', 'd', 'e', 'f'] })).rejects.toBeInstanceOf(BadRequestException);
    await expect(reenviar({ messageIds: Array.from({ length: 21 }, (_, i) => `m${i}`) })).rejects.toBeInstanceOf(BadRequestException);
    await expect(reenviar({ messageIds: [] })).rejects.toBeInstanceOf(BadRequestException);
    expect(deliver).not.toHaveBeenCalled();
  });

  it('un mensaje que no es del chat, o es de otra cuenta, da «no existe» y no se envía nada', async () => {
    const { deliver, reenviar } = setup({ mensajes: [msg('m1')] });
    await expect(reenviar({ messageIds: ['m1', 'ajeno'] })).rejects.toBeInstanceOf(NotFoundException);
    expect(deliver).not.toHaveBeenCalled();
  });

  it('notas, plantillas y mensajes fallidos no se reenvían y no sale nada', async () => {
    const { deliver, reenviar } = setup({ mensajes: [msg('m1'), msg('m2', { type: 'NOTE' })] });
    await expect(reenviar()).rejects.toBeInstanceOf(UnprocessableEntityException);
    expect(deliver).not.toHaveBeenCalled();
  });

  it('los identificadores repetidos se cuentan una sola vez', async () => {
    const { deliver, reenviar } = setup({ mensajes: [msg('m1')] });
    await reenviar({ messageIds: ['m1', 'm1'], destinationIds: ['c2', 'c2'] });
    expect(deliver).toHaveBeenCalledTimes(1);
  });
});
