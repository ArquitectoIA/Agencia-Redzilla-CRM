import { BadRequestException, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { z } from 'zod';
import type { UploadedMedia } from '../channels/template-draft.js';

/** Un poco por encima del tope mayor (16 MB): el servicio da el motivo exacto por tipo de archivo. */
export const uploadedFile = () => UseInterceptors(FileInterceptor('file', { limits: { fileSize: 17 * 1024 * 1024, files: 1 } }));

export interface IncomingFile {
  buffer: Buffer;
  originalname: string;
}

/** Los datos viajan como texto JSON en el campo `data`, junto al archivo. */
export function parseForm<T>(schema: z.ZodType<T>, raw: string): T {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    throw new BadRequestException('Los datos no se pudieron leer');
  }
  const parsed = schema.safeParse(value);
  if (!parsed.success) throw new BadRequestException(parsed.error.issues.map((i) => i.message).join(' · '));
  return parsed.data;
}

/** El navegador manda el nombre en UTF-8 y la librería lo lee como latin1: se devuelve a su forma. */
export const toMedia = (file: IncomingFile | undefined): UploadedMedia | undefined =>
  file ? { data: new Uint8Array(file.buffer), fileName: Buffer.from(file.originalname, 'latin1').toString('utf8') } : undefined;
