import { BadRequestException, Controller, Delete, Get, Header, Headers, Param, PayloadTooLargeException, Post, Req, StreamableFile } from '@nestjs/common';
import type { Request } from 'express';
import { AccountScoped } from '../../common/decorators/auth.decorators.js';
import { limiteDeSubida } from './attachment-rules.js';
import { InboxService } from './inbox.service.js';
import { LibraryService } from './library.service.js';
import { readLimitedBody } from './read-limited-body.js';

/** Biblioteca de archivos de la cuenta: ver, subir sin enviar y borrar. Enviar un archivo de la biblioteca va por la conversación. */
@Controller('library')
export class LibraryController {
  constructor(
    private readonly library: LibraryService,
    private readonly inbox: InboxService,
  ) {}

  @AccountScoped()
  @Get()
  list() {
    return this.library.list();
  }

  /** La miniatura de una imagen de la biblioteca, pedida por la pantalla con su sesión. */
  @AccountScoped()
  @Get(':id/file')
  @Header('Cache-Control', 'private, max-age=86400')
  @Header('X-Content-Type-Options', 'nosniff')
  @Header('Content-Security-Policy', "default-src 'none'")
  async file(@Param('id') id: string) {
    const f = await this.library.file(id);
    return new StreamableFile(f.data, { type: f.mimeType, disposition: 'inline' });
  }

  /**
   * Subir un archivo a la biblioteca: el cuerpo es el archivo tal cual, con su tipo en `Content-Type` y su nombre,
   * codificado, en `X-File-Name` (igual que al adjuntar a una conversación).
   */
  @AccountScoped('OWNER', 'ADMIN', 'MANAGER', 'ADVISOR')
  @Post()
  async upload(@Req() req: Request, @Headers('content-type') mimeType: string | undefined, @Headers('x-file-name') fileName?: string) {
    const limite = limiteDeSubida(mimeType ?? '');
    if (!limite) throw new BadRequestException('Ese tipo de archivo no se puede enviar por WhatsApp');
    if (Number(req.headers['content-length'] ?? 0) > limite) throw new PayloadTooLargeException(`El archivo pesa demasiado: el máximo para este tipo es ${limite / (1024 * 1024)} MB`);
    let nombre: string | undefined;
    try {
      nombre = fileName ? decodeURIComponent(fileName) : undefined;
    } catch {
      throw new BadRequestException('El nombre del archivo no es válido');
    }
    // Cada subida guarda el archivo entero en memoria: el servidor atiende pocas a la vez (la misma compuerta que al enviar).
    return this.inbox.subidas.limit(async () => {
      const data = await readLimitedBody(req, limite);
      return this.library.upload({ data, mimeType: mimeType!, fileName: nombre });
    });
  }

  @AccountScoped('OWNER', 'ADMIN', 'MANAGER')
  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.library.remove(id);
  }
}
