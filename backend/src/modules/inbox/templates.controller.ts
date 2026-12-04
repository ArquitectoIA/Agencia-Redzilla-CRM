import { Body, Controller, Delete, Get, Header, HttpCode, Param, Patch, Post, Put, StreamableFile, UploadedFile } from '@nestjs/common';
import { z } from 'zod';
import { AccountScoped } from '../../common/decorators/auth.decorators.js';
import { TEMPLATE_LANGUAGES } from '../channels/template-draft.js';
import { TemplateAdminService } from './template-admin.service.js';
import { parseForm, toMedia, uploadedFile, type IncomingFile } from './upload-form.js';
import { TemplatesService } from './templates.service.js';

/** Topes holgados: las reglas finas (las de Meta) las aplica el servicio y devuelven el motivo en español. */
const button = z.discriminatedUnion('type', [
  z.object({ type: z.literal('QUICK_REPLY'), text: z.string().max(200) }),
  z.object({ type: z.literal('URL'), text: z.string().max(200), url: z.string().max(2500) }),
  z.object({ type: z.literal('PHONE_NUMBER'), text: z.string().max(200), phone: z.string().max(40) }),
]);
const draftSchema = z.object({
  category: z.enum(['UTILITY', 'MARKETING']),
  header: z
    .discriminatedUnion('type', [
      z.object({ type: z.literal('TEXT'), text: z.string().max(500), example: z.string().max(500).optional() }),
      z.object({ type: z.literal('IMAGE') }),
      z.object({ type: z.literal('VIDEO') }),
      z.object({ type: z.literal('DOCUMENT') }),
    ])
    .optional(),
  body: z.string().max(4000),
  examples: z.array(z.string().max(500)).max(50).default([]),
  footer: z.string().max(500).optional(),
  buttons: z.array(button).max(20).default([]),
  /** El archivo del encabezado queda fijo (se envía siempre) o solo sirve de muestra y se elige en cada envío. */
  keepFile: z.boolean().default(true),
});
const createSchema = draftSchema.extend({
  wabaId: z.string().regex(/^\d{1,32}$/, 'Elige la cuenta de WhatsApp'),
  name: z.string().max(600),
  language: z.enum(TEMPLATE_LANGUAGES, 'Elige un idioma de la lista'),
});

/** El formulario llega con el archivo: los datos viajan como texto JSON en el campo `data`. */
const formSchema = z.object({ data: z.string().min(2).max(40_000) });

const upload = uploadedFile;

const WRITERS = ['OWNER', 'ADMIN', 'MANAGER', 'ADVISOR'] as const;

/**
 * Plantillas de WhatsApp de la empresa. Verlas, cualquiera; gestionarlas (traer de Meta, crear, editar, borrar, subir el
 * archivo), solo quien tiene el permiso: el servicio lo comprueba en cada acción.
 */
@Controller('templates')
export class TemplatesController {
  constructor(
    private readonly templates: TemplatesService,
    private readonly admin: TemplateAdminService,
  ) {}

  @AccountScoped()
  @Get()
  list() {
    return this.templates.list();
  }

  @AccountScoped()
  @Get('management')
  management() {
    return this.admin.management();
  }

  @AccountScoped(...WRITERS)
  @Post('sync')
  @HttpCode(200)
  sync() {
    return this.templates.sync();
  }

  @AccountScoped(...WRITERS)
  @Post()
  @upload()
  create(@Body({ schema: formSchema }) body: z.infer<typeof formSchema>, @UploadedFile() file?: IncomingFile) {
    const { wabaId, name, language, keepFile, ...draft } = parseForm(createSchema, body.data);
    return this.admin.create({ wabaId, name, language, draft, keepFile }, toMedia(file));
  }

  @AccountScoped(...WRITERS)
  @Patch(':id')
  @upload()
  update(@Param('id') id: string, @Body({ schema: formSchema }) body: z.infer<typeof formSchema>, @UploadedFile() file?: IncomingFile) {
    const { keepFile, ...draft } = parseForm(draftSchema, body.data);
    return this.admin.update(id, draft, toMedia(file), keepFile);
  }

  @AccountScoped(...WRITERS)
  @Delete(':id')
  @HttpCode(204)
  remove(@Param('id') id: string) {
    return this.admin.remove(id);
  }

  @AccountScoped(...WRITERS)
  @Get(':id/usage')
  usage(@Param('id') id: string) {
    return this.admin.usage(id);
  }

  @AccountScoped(...WRITERS)
  @Put(':id/media')
  @upload()
  setMedia(@Param('id') id: string, @UploadedFile() file?: IncomingFile) {
    return this.admin.setMedia(id, toMedia(file));
  }

  @AccountScoped(...WRITERS)
  @Delete(':id/media')
  removeMedia(@Param('id') id: string) {
    return this.admin.removeMedia(id);
  }

  /** El archivo del encabezado, para la vista previa (la pantalla lo pide con su sesión). Nunca se ejecuta en la página. */
  @AccountScoped()
  @Get(':id/media')
  @Header('Cache-Control', 'private, no-cache')
  @Header('X-Content-Type-Options', 'nosniff')
  @Header('Content-Security-Policy', "default-src 'none'")
  async media(@Param('id') id: string) {
    const file = await this.admin.getMedia(id);
    return new StreamableFile(file.data, { type: file.mimeType, disposition: 'inline' });
  }
}
