import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { TenantContext } from '../../common/context/tenant-context.js';
import { PrismaService } from '../../infrastructure/prisma/prisma.service.js';
import { InboxService } from './inbox.service.js';
import { MediaStorageService } from './media-storage.service.js';
import { validarSticker } from './sticker-rules.js';

/** Lo que la pantalla necesita de cada sticker (nunca la referencia interna del disco). */
const VISIBLE = { id: true, fileName: true, sizeBytes: true, createdAt: true } as const;
const MAX_LISTA = 300;

/**
 * Los stickers de la cuenta (P1-6, aparte): WebP que el equipo sube para enviarlos desde el selector de emojis. Viven como
 * un adjunto sin mensaje (imagen WebP) en el disco de la cuenta, igual que la biblioteca, sin tabla nueva. La biblioteca
 * solo lista documentos, así que no se mezclan. WhatsApp no deja usar su panel de stickers: solo se envían archivos propios.
 */
@Injectable()
export class StickersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: MediaStorageService,
    private readonly inbox: InboxService,
  ) {}

  list() {
    const scope = TenantContext.current();
    return this.prisma.messageAttachment.findMany({
      where: { accountId: scope.accountId, messageId: null, storageRef: { not: null }, status: 'READY', kind: 'IMAGE', mimeType: 'image/webp' },
      orderBy: { createdAt: 'desc' },
      take: MAX_LISTA,
      select: VISIBLE,
    });
  }

  /** Guarda un sticker. Mismo tope de espacio de la cuenta que cualquier archivo. */
  async upload(input: { data: Uint8Array; mimeType: string; fileName?: string }) {
    const scope = TenantContext.current();
    if (scope.role === 'VIEWER') throw new ForbiddenException('El observador no puede subir stickers');
    const { fileName } = validarSticker(input);
    const storageRef = await this.inbox.reservarEspacioYGuardar(scope.accountId, input.data);
    try {
      return await this.prisma.messageAttachment.create({
        data: { accountId: scope.accountId, kind: 'IMAGE', mimeType: 'image/webp', fileName, sizeBytes: input.data.byteLength, storageRef, status: 'READY' },
        select: VISIBLE,
      });
    } catch (e) {
      await this.storage.remove(scope.accountId, storageRef);
      throw e;
    } finally {
      this.inbox.liberarEspacio(scope.accountId, input.data.byteLength);
    }
  }

  /**
   * Guarda en los stickers de la cuenta el sticker de un mensaje del chat (recibido o enviado), para reusarlo desde el selector.
   * Si ya se guardó antes no se duplica: se devuelve el que había.
   */
  async addFromMessage(conversationId: string, messageId: string) {
    const scope = TenantContext.current();
    if (scope.role === 'VIEWER') throw new ForbiddenException('El observador no puede guardar stickers');
    const mensaje = await this.prisma.message.findFirst({ where: { id: messageId, accountId: scope.accountId, conversationId }, select: { type: true, id: true, payload: true } });
    const esSticker = mensaje?.type === 'IMAGE' && (mensaje.payload as { kind?: string } | null)?.kind === 'sticker';
    if (!mensaje || !esSticker) throw new NotFoundException('Ese mensaje no es un sticker');
    // Un nombre propio de ese mensaje: guardar dos veces el mismo sticker no lo repite en la lista.
    const fileName = `sticker-${mensaje.id.slice(-8)}.webp`;
    const yaGuardado = await this.prisma.messageAttachment.findFirst({
      where: { accountId: scope.accountId, messageId: null, kind: 'IMAGE', mimeType: 'image/webp', fileName, storageRef: { not: null } },
      select: VISIBLE,
    });
    if (yaGuardado) return { ...yaGuardado, yaEstaba: true };
    const archivo = await this.inbox.getMedia(conversationId, messageId);
    const guardado = await this.upload({ data: archivo.data, mimeType: 'image/webp', fileName });
    return { ...guardado, yaEstaba: false };
  }

  /** Quita un sticker de la lista; el archivo del disco solo se borra si ningún mensaje ya enviado lo usa. */
  async remove(id: string): Promise<{ ok: true }> {
    const scope = TenantContext.current();
    if (!['OWNER', 'ADMIN', 'MANAGER'].includes(scope.role)) throw new ForbiddenException('Solo quien gestiona el equipo puede borrar stickers');
    const sticker = await this.prisma.messageAttachment.findFirst({ where: { id, accountId: scope.accountId, messageId: null, kind: 'IMAGE', mimeType: 'image/webp' } });
    if (!sticker) throw new NotFoundException('Ese sticker ya no existe');
    await this.prisma.messageAttachment.delete({ where: { id } });
    if (sticker.storageRef) {
      const otros = await this.prisma.messageAttachment.count({ where: { accountId: scope.accountId, storageRef: sticker.storageRef, id: { not: id } } });
      if (otros === 0) await this.storage.remove(scope.accountId, sticker.storageRef);
    }
    return { ok: true };
  }

  /** El archivo de un sticker de la lista, para mostrar su miniatura en el selector. */
  async file(id: string): Promise<{ data: Uint8Array; mimeType: string }> {
    const scope = TenantContext.current();
    const sticker = await this.prisma.messageAttachment.findFirst({ where: { id, accountId: scope.accountId, messageId: null, kind: 'IMAGE', mimeType: 'image/webp', storageRef: { not: null } } });
    if (!sticker?.storageRef) throw new NotFoundException('Ese sticker ya no existe');
    return { data: await this.storage.read(scope.accountId, sticker.storageRef), mimeType: 'image/webp' };
  }
}
