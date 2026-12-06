import { ArgumentsHost, Body, CanActivate, Catch, Controller, Delete, ExceptionFilter, ExecutionContext, HttpCode, Injectable, Param, PayloadTooLargeException, Post, UploadedFile, UseFilters, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { AccountScoped } from '../../common/decorators/auth.decorators.js';
import { BroadcastsAccessService } from './broadcasts-access.service.js';
import { IMPORT_LIMITS, ImportReadError } from './import-reader.js';
import { ImportConfirmGuard, ImportReadGuard } from './import-rate.js';
import { confirmSchema, ImportsService, type ConfirmInput, type IncomingImportFile } from './imports.service.js';

/** El permiso de difusiones se mira ANTES de recibir el archivo: quien no puede usarlas no hace cargar nada al servidor. */
@Injectable()
export class CanSendBroadcastsGuard implements CanActivate {
  constructor(private readonly access: BroadcastsAccessService) {}
  async canActivate(_context: ExecutionContext) {
    await this.access.assertCanSend();
    return true;
  }
}

/** La subida se corta al pasar de 5 MB mientras llega (no se junta el archivo entero): se responde con el mismo código del lector. */
@Catch(PayloadTooLargeException)
export class FileTooLargeFilter implements ExceptionFilter {
  catch(_exception: PayloadTooLargeException, host: ArgumentsHost) {
    const message = new ImportReadError('FILE_TOO_LARGE').message;
    host.switchToHttp().getResponse<Response>().status(413).json({ statusCode: 413, code: 'FILE_TOO_LARGE', message, error: 'Payload Too Large' });
  }
}

/**
 * Carga de contactos desde un archivo (T16). `read`: archivo (campo `file`, multipart) → columnas, muestra y columna sugerida.
 * `confirm`: elegir columnas → crea los contactos y devuelve aceptadas y rechazadas.
 */
@Controller('broadcasts/imports')
export class ImportsController {
  constructor(private readonly imports: ImportsService) {}

  // Orden de los guardas: la cuenta (AccountScoped, el de abajo se evalúa antes), el permiso y el ritmo; todos antes de recibir el archivo.
  @UseGuards(CanSendBroadcastsGuard, ImportReadGuard)
  @AccountScoped()
  @UseFilters(FileTooLargeFilter)
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: IMPORT_LIMITS.maxBytes, files: 1, fields: 0, parts: 2 } }))
  @HttpCode(200)
  @Post('read')
  read(@UploadedFile() file?: IncomingImportFile) {
    return this.imports.read(file);
  }

  @UseGuards(CanSendBroadcastsGuard, ImportConfirmGuard)
  @AccountScoped()
  @HttpCode(200)
  @Post(':id/confirm')
  confirm(@Param('id') id: string, @Body({ schema: confirmSchema }) body: ConfirmInput) {
    return this.imports.confirm(id, body);
  }

  /** Descartar una carga que no se confirmó (la persona la quitó de la pantalla). Una confirmada responde 409. Mismo ritmo que confirmar. */
  @UseGuards(CanSendBroadcastsGuard, ImportConfirmGuard)
  @AccountScoped()
  @HttpCode(204)
  @Delete(':id')
  async discard(@Param('id') id: string) {
    await this.imports.discard(id);
  }
}
