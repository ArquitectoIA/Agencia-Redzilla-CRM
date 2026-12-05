import { BadRequestException, Body, Controller, Delete, Get, Header, Headers, Param, PayloadTooLargeException, Post, Req, StreamableFile } from '@nestjs/common';
import type { Request } from 'express';
import { z } from 'zod';
import { AccountScoped } from '../../common/decorators/auth.decorators.js';
import { InboxService } from './inbox.service.js';
import { readLimitedBody } from './read-limited-body.js';
import { MAX_STICKER_SUBIDA, MENSAJE_SOLO_WEBP } from './sticker-rules.js';
import { StickersService } from './stickers.service.js';

const desdeMensajeSchema = z.object({ conversationId: z.string().min(1).max(64), messageId: z.string().min(1).max(64) });

/** Stickers de la cuenta: ver, subir y borrar. Enviar un sticker va por la conversación. */
@Controller('stickers')
export class StickersController {
  constructor(
    private readonly stickers: StickersService,
    private readonly inbox: InboxService,
  ) {}

  @AccountScoped()
  @Get()
  list() {
    return this.stickers.list();
  }

  /** La miniatura de un sticker, pedida por la pantalla con su sesión. */
  @AccountScoped()
  @Get(':id/file')
  @Header('Cache-Control', 'private, max-age=86400')
  @Header('X-Content-Type-Options', 'nosniff')
  @Header('Content-Security-Policy', "default-src 'none'")
  async file(@Param('id') id: string) {
    const f = await this.stickers.file(id);
    return new StreamableFile(f.data, { type: f.mimeType, disposition: 'inline' });
  }

  /** Subir un sticker: el cuerpo es el WebP tal cual, con `Content-Type: image/webp` y su nombre, codificado, en `X-File-Name`. */
  @AccountScoped('OWNER', 'ADMIN', 'MANAGER', 'ADVISOR')
  @Post()
  async upload(@Req() req: Request, @Headers('content-type') mimeType: string | undefined, @Headers('x-file-name') fileName?: string) {
    if (mimeType?.split(';')[0].trim().toLowerCase() !== 'image/webp') throw new BadRequestException(MENSAJE_SOLO_WEBP);
    if (Number(req.headers['content-length'] ?? 0) > MAX_STICKER_SUBIDA) throw new PayloadTooLargeException('El sticker pesa demasiado: el máximo es 500 KB (100 KB si no es animado)');
    let nombre: string | undefined;
    try {
      nombre = fileName ? decodeURIComponent(fileName) : undefined;
    } catch {
      throw new BadRequestException('El nombre del archivo no es válido');
    }
    return this.inbox.subidas.limit(async () => {
      const data = await readLimitedBody(req, MAX_STICKER_SUBIDA);
      return this.stickers.upload({ data, mimeType: mimeType!, fileName: nombre });
    });
  }

  /** Guardar en los stickers de la cuenta el de un mensaje del chat («Añadir a mis stickers»). */
  @AccountScoped('OWNER', 'ADMIN', 'MANAGER', 'ADVISOR')
  @Post('from-message')
  addFromMessage(@Body({ schema: desdeMensajeSchema }) body: z.infer<typeof desdeMensajeSchema>) {
    return this.stickers.addFromMessage(body.conversationId, body.messageId);
  }

  @AccountScoped('OWNER', 'ADMIN', 'MANAGER')
  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.stickers.remove(id);
  }
}
