import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { TenantContext } from '../../common/context/tenant-context.js';
import { PrismaService } from '../../infrastructure/prisma/prisma.service.js';
import { validarSubida } from './attachment-rules.js';
import { InboxService } from './inbox.service.js';
import { MediaStorageService } from './media-storage.service.js';

/** Lo que la pantalla necesita de cada archivo de la biblioteca (nunca la referencia interna del disco). */
const VISIBLE = { id: true, kind: true, mimeType: true, fileName: true, sizeBytes: true, createdAt: true } as const;
/** Cuántos archivos muestra la lista. La primera versión no tiene carpetas ni búsqueda (ver la spec). */
const MAX_LISTA = 200;

/**
 * Biblioteca de archivos de la cuenta (P1-6, etapa 3). Un archivo de la biblioteca es un adjunto sin mensaje: vive en el
 * disco de la cuenta y se puede enviar a cualquier conversación sin volver a subirlo. Un mensaje enviado desde la
 * biblioteca comparte el mismo archivo del disco, por eso borrarlo de la lista no borra lo que ya se mandó.
 */
@Injectable()
export class LibraryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: MediaStorageService,
    private readonly inbox: InboxService,
  ) {}

  list() {
    const scope = TenantContext.current();
    return this.prisma.messageAttachment.findMany({
      // Fotos, videos, audios y documentos guardados para reusar. Los stickers (WebP) tienen su propio selector.
      where: { accountId: scope.accountId, messageId: null, storageRef: { not: null }, status: 'READY', mimeType: { not: 'image/webp' } },
      orderBy: { createdAt: 'desc' },
      take: MAX_LISTA,
      select: VISIBLE,
    });
  }

  /** La imagen de un archivo de la biblioteca, para su miniatura. Solo imágenes: lo demás se muestra con su icono. */
  async file(id: string): Promise<{ data: Uint8Array; mimeType: string }> {
    const scope = TenantContext.current();
    const archivo = await this.prisma.messageAttachment.findFirst({ where: { id, accountId: scope.accountId, messageId: null, kind: 'IMAGE', mimeType: { not: 'image/webp' }, storageRef: { not: null }, status: 'READY' } });
    if (!archivo?.storageRef) throw new NotFoundException('Ese archivo ya no está en la biblioteca');
    return { data: await this.storage.read(scope.accountId, archivo.storageRef), mimeType: archivo.mimeType };
  }

  /** Guarda un archivo en la biblioteca sin enviarlo a nadie. Las mismas comprobaciones y el mismo tope de espacio que al enviar. */
  async upload(input: { data: Uint8Array; mimeType: string; fileName?: string }) {
    const scope = TenantContext.current();
    if (scope.role === 'VIEWER') throw new ForbiddenException('El observador no puede subir archivos');
    const archivo = validarSubida({ mimeType: input.mimeType, fileName: input.fileName, data: input.data });
    const storageRef = await this.inbox.reservarEspacioYGuardar(scope.accountId, input.data);
    try {
      return await this.prisma.messageAttachment.create({
        data: { accountId: scope.accountId, kind: archivo.kind, mimeType: archivo.mimeType, fileName: archivo.fileName, sizeBytes: input.data.byteLength, storageRef, status: 'READY' },
        select: VISIBLE,
      });
    } catch (e) {
      // Sin su fila en la base nadie podría borrarlo nunca: no se deja huérfano en el disco.
      await this.storage.remove(scope.accountId, storageRef);
      throw e;
    } finally {
      this.inbox.liberarEspacio(scope.accountId, input.data.byteLength);
    }
  }

  /**
   * Quita un archivo de la biblioteca. El archivo del disco solo se borra si ningún mensaje ya enviado lo usa: el mensaje
   * sigue mostrándolo. Hoy no se guarda quién lo subió, así que borrar es cosa de quien gestiona el equipo.
   */
  async remove(id: string): Promise<{ ok: true }> {
    const scope = TenantContext.current();
    if (!['OWNER', 'ADMIN', 'MANAGER'].includes(scope.role)) throw new ForbiddenException('Solo quien gestiona el equipo puede borrar archivos de la biblioteca');
    const archivo = await this.prisma.messageAttachment.findFirst({ where: { id, accountId: scope.accountId, messageId: null } });
    if (!archivo) throw new NotFoundException('Ese archivo ya no está en la biblioteca');
    await this.prisma.messageAttachment.delete({ where: { id } });
    if (archivo.storageRef) {
      const otros = await this.prisma.messageAttachment.count({ where: { accountId: scope.accountId, storageRef: archivo.storageRef, id: { not: id } } });
      if (otros === 0) await this.storage.remove(scope.accountId, archivo.storageRef);
    }
    return { ok: true };
  }
}
