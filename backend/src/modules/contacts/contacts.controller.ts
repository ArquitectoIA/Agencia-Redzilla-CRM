import { Body, Controller, Delete, Get, HttpCode, Module, Param, Patch, Post, Query, StreamableFile, UploadedFile, UseFilters, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { z } from 'zod';
import { AccountScoped } from '../../common/decorators/auth.decorators.js';
import { TenantContext } from '../../common/context/tenant-context.js';
import { IMPORT_LIMITS } from '../broadcasts/import-reader.js';
import { FileTooLargeFilter } from '../broadcasts/imports.controller.js';
import { IdentityModule } from '../identity/identity.module.js';
import { ContactsFilesService, exportSchema, type ExportInput, type IncomingFile } from './contacts-files.service.js';
import { IdentityService } from '../identity/identity.service.js';
import { InboxModule } from '../inbox/inbox.module.js';
import { InboxService } from '../inbox/inbox.service.js';
import { PipelineModule } from '../pipeline/pipeline.module.js';
import { PipelineService } from '../pipeline/pipeline.service.js';
import { TasksModule } from '../tasks/tasks.module.js';
import { TasksService } from '../tasks/tasks.service.js';

const listQuery = z.object({
  search: z.string().max(80).optional(),
  tagId: z.string().optional(),
  ownerId: z.string().optional(),
  cursor: z.string().optional(),
  take: z.coerce.number().int().min(1).max(100).optional(),
});
/**
 * Alta manual desde la interfaz. Nombre, apellidos y género son opcionales (un campo en blanco se ignora); lo único que
 * se exige es un teléfono o un correo, porque es lo que identifica a la persona y evita duplicados.
 */
const textoOpcional = (max: number) => z.string().trim().max(max).optional();
export const createSchema = z
  .object({
    firstName: textoOpcional(60),
    lastName: textoOpcional(60),
    gender: z.enum(['FEMALE', 'MALE', 'OTHER']).optional(),
    phone: z.string().trim().max(30).optional(),
    email: z.union([z.literal(''), z.string().trim().email().max(254)]).optional(),
  })
  .refine((body) => !!body.phone || !!body.email, { message: 'Escribe un teléfono o un correo' })
  // Un correo en blanco se trata como «sin correo».
  .transform((body) => ({ ...body, email: body.email || undefined, phone: body.phone || undefined }));
const updateSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  city: z.string().max(80).optional(),
  language: z.string().max(20).optional(),
  ownerId: z.string().nullable().optional(),
  customFields: z.record(z.string(), z.unknown()).optional(),
});

/**
 * Contactos y hoja de vida: compone datos de identidad, conversaciones,
 * oportunidades y seguimientos a través de los servicios de cada módulo.
 */
@Controller('contacts')
export class ContactsController {
  constructor(
    private readonly identity: IdentityService,
    private readonly inbox: InboxService,
    private readonly pipeline: PipelineService,
    private readonly tasks: TasksService,
    private readonly files: ContactsFilesService,
  ) {}

  @AccountScoped()
  @Get()
  list(@Query({ schema: listQuery }) query: z.infer<typeof listQuery>) {
    return this.identity.list(query);
  }

  @AccountScoped('OWNER', 'ADMIN', 'MANAGER', 'ADVISOR')
  @Post()
  create(@Body({ schema: createSchema }) body: z.infer<typeof createSchema>) {
    return this.identity.createManual(body);
  }

  /** Descarga de la lista (todo lo filtrado o solo lo elegido) en Excel o CSV, con los datos que la persona escoja. Solo quien gestiona el equipo. */
  @AccountScoped('OWNER', 'ADMIN', 'MANAGER')
  @HttpCode(200)
  @Post('export')
  async export(@Body({ schema: exportSchema }) body: ExportInput) {
    const file = await this.files.export(body);
    return new StreamableFile(file.buffer, { type: file.contentType, disposition: `attachment; filename="${file.filename}"` });
  }

  /** Paso 1 de la carga: lee el archivo (.xlsx o .csv) y propone qué columna es cada dato. No guarda nada. */
  @AccountScoped('OWNER', 'ADMIN', 'MANAGER')
  @UseFilters(FileTooLargeFilter)
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: IMPORT_LIMITS.maxBytes, files: 1, fields: 0, parts: 2 } }))
  @HttpCode(200)
  @Post('import/preview')
  importPreview(@UploadedFile() file?: IncomingFile) {
    return this.files.preview(file);
  }

  /** Paso 2: el mismo archivo con las columnas elegidas (campo `options`, en JSON). Crea los contactos y devuelve el resumen. */
  @AccountScoped('OWNER', 'ADMIN', 'MANAGER')
  @UseFilters(FileTooLargeFilter)
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: IMPORT_LIMITS.maxBytes, files: 1, fields: 1, parts: 3 } }))
  @HttpCode(200)
  @Post('import')
  import(@UploadedFile() file: IncomingFile | undefined, @Body({ schema: z.object({ options: z.string().max(2000) }) }) body: { options: string }) {
    return this.files.import(file, body.options);
  }

  /** Hoja de vida: todo lo que la plataforma sabe de la persona en una página. */
  @AccountScoped()
  @Get(':id')
  async profile(@Param('id') id: string) {
    const { accountId } = TenantContext.current();
    const person = await this.identity.get(id);
    const [conversations, opportunities, tasks] = await Promise.all([
      this.inbox.list({ personId: id, view: 'all' }).then((r) => r.items),
      this.pipeline.openForPerson(accountId, id),
      this.tasks.forPerson(accountId, id),
    ]);
    const timeline = [
      ...conversations.map((c) => ({ type: 'conversation', at: c.createdAt, title: `Conversación por ${c.channel.name}`, refId: c.id })),
      ...opportunities.map((o) => ({ type: 'opportunity', at: o.updatedAt, title: `${o.title} · ${o.stage.name}`, refId: o.id })),
      ...tasks.map((t) => ({ type: 'task', at: t.dueAt, title: `${t.status === 'DONE' ? '✓ ' : ''}${t.title}`, refId: t.id })),
      ...person.notes.map((n) => ({ type: 'note', at: n.createdAt, title: n.body.slice(0, 120), refId: n.id })),
      ...person.identifiers.map((i) => ({ type: 'identity', at: i.createdAt, title: `Identificador ${i.type} agregado (${i.method.toLowerCase()})`, refId: i.id })),
    ].sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime());

    const won = opportunities.filter((o) => o.stage.kind === 'WON');
    const totalWon = won.reduce((s, o) => s + Number(o.value), 0);
    return {
      person,
      conversations,
      opportunities: opportunities.map((o) => ({ ...o, value: Number(o.value) })),
      tasks,
      timeline,
      stats: { totalWon, avgTicket: won.length ? Math.round(totalWon / won.length) : 0, purchases: won.length },
    };
  }

  @AccountScoped('OWNER', 'ADMIN', 'MANAGER', 'ADVISOR')
  @Patch(':id')
  update(@Param('id') id: string, @Body({ schema: updateSchema }) body: z.infer<typeof updateSchema>) {
    return this.identity.update(id, body);
  }

  @AccountScoped('OWNER', 'ADMIN', 'MANAGER', 'ADVISOR')
  @Post(':id/notes')
  note(@Param('id') id: string, @Body({ schema: z.object({ body: z.string().min(1).max(4000), pinned: z.boolean().optional(), conversationId: z.string().optional() }) }) body: { body: string; pinned?: boolean; conversationId?: string }) {
    return this.identity.addNote(id, body.body, body.pinned, body.conversationId);
  }

  @AccountScoped('OWNER', 'ADMIN', 'MANAGER', 'ADVISOR')
  @Delete(':id/notes/:noteId')
  removeNote(@Param('id') id: string, @Param('noteId') noteId: string, @Query('conversationId') conversationId?: string) {
    return this.identity.removeNote(id, noteId, conversationId);
  }

  /** Elimina contactos elegidos en la lista, con todo lo suyo (definitivo). Solo quien gestiona el equipo. */
  @AccountScoped('OWNER', 'ADMIN', 'MANAGER')
  @Post('delete')
  removeMany(@Body({ schema: z.object({ ids: z.array(z.string().min(1)).min(1).max(200) }) }) body: { ids: string[] }) {
    return this.identity.removeMany(body.ids);
  }

  @AccountScoped('OWNER', 'ADMIN', 'MANAGER', 'ADVISOR')
  @Post(':id/opt-out')
  optOut(@Param('id') id: string) {
    return this.identity.optOut(id);
  }

  @AccountScoped('OWNER', 'ADMIN', 'MANAGER')
  @Post(':id/merge/:otherId')
  merge(@Param('id') id: string, @Param('otherId') otherId: string) {
    return this.identity.merge(id, otherId);
  }

  @AccountScoped('OWNER', 'ADMIN', 'MANAGER', 'ADVISOR')
  @Post('suggestions/:suggestionId')
  resolveSuggestion(@Param('suggestionId') id: string, @Body({ schema: z.object({ accept: z.boolean() }) }) body: { accept: boolean }) {
    return this.identity.resolveSuggestion(id, body.accept);
  }
}

@Module({
  imports: [IdentityModule, InboxModule, PipelineModule, TasksModule],
  controllers: [ContactsController],
  providers: [ContactsFilesService],
})
export class ContactsModule {}
