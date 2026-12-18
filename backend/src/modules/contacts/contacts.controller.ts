import { Body, Controller, Delete, Get, HttpCode, Module, Param, Patch, Post, Put, Query, StreamableFile, UploadedFile, UseFilters, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { z } from 'zod';
import { AccountScoped } from '../../common/decorators/auth.decorators.js';
import { TenantContext } from '../../common/context/tenant-context.js';
import { IMPORT_LIMITS } from '../broadcasts/import-reader.js';
import { FileTooLargeFilter } from '../broadcasts/imports.controller.js';
import { IdentityModule } from '../identity/identity.module.js';
import { ContactsImportBatchService } from './contacts-import-batch.service.js';
import { ContactsStatsService } from './contacts-stats.service.js';
import { AuditService } from '../audit/audit.service.js';
import { ContactsBillingService, createPlanSchema, payPlanSchema, updatePlanSchema, type CreatePlanInput, type PayPlanInput, type UpdatePlanInput } from './contacts-billing.service.js';
import { ContactsCallsService, createCallSchema, updateCallSchema, type CreateCallInput, type UpdateCallInput } from './contacts-calls.service.js';
import { ContactsMediaService } from './contacts-media.service.js';
import { ContactsRemindersService } from './contacts-reminders.service.js';
import { ContactsStarredService } from './contacts-starred.service.js';
import { ContactsSourcesService, createSourceSchema, previewSourceSchema, updateSourceSchema, type CreateSourceInput, type UpdateSourceInput } from './contacts-sources.service.js';
import { ContactsBulkService, bulkSchema, type BulkInput } from './contacts-bulk.service.js';
import { STATUSES, filterQuery, toPersonFilter } from './contacts-filter.js';
import { ContactsExportMediaService } from './contacts-export-media.service.js';
import { ContactsExportProgressService } from './contacts-export-progress.service.js';
import { ContactsFilesService, exportSchema, type ExportInput, type IncomingFile } from './contacts-files.service.js';
import { IdentityService } from '../identity/identity.service.js';
import { InboxModule } from '../inbox/inbox.module.js';
import { InboxService } from '../inbox/inbox.service.js';
import { PipelineModule } from '../pipeline/pipeline.module.js';
import { PipelineService } from '../pipeline/pipeline.service.js';
import { TasksModule } from '../tasks/tasks.module.js';
import { TasksService } from '../tasks/tasks.service.js';

const listQuery = filterQuery.extend({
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
    /** Línea (número o cuenta conectada) a la que queda el contacto nuevo. */
    channelId: z.string().min(1).optional(),
  })
  .refine((body) => !!body.phone || !!body.email, { message: 'Escribe un teléfono o un correo' })
  // Un correo en blanco se trata como «sin correo».
  .transform((body) => ({ ...body, email: body.email || undefined, phone: body.phone || undefined }));
const CALL_OUTCOME_LABEL: Record<string, string> = { STARTED: 'iniciada', ANSWERED: 'contestó', NO_ANSWER: 'no contestó', BUSY: 'ocupado', VOICEMAIL: 'buzón de voz', WRONG_NUMBER: 'número equivocado' };
const updateSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  city: z.string().max(80).optional(),
  language: z.string().max(20).optional(),
  ownerId: z.string().nullable().optional(),
  assigneeIds: z.array(z.string().min(1)).max(20).optional(),
  status: z.enum(STATUSES).optional(),
  followUp: z.boolean().optional(),
  // Datos adicionales de la ficha (empresa y los que la persona agregue): pocos, con nombre corto y de tamaño razonable.
  customFields: z
    .record(z.string().trim().min(1).max(40), z.unknown())
    .refine((o) => Object.keys(o).length <= 30, 'Demasiados datos adicionales (máximo 30)')
    .refine((o) => JSON.stringify(o).length <= 16_000, 'Los datos adicionales son demasiado largos')
    .optional(),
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
    private readonly batches: ContactsImportBatchService,
    private readonly bulk: ContactsBulkService,
    private readonly stats: ContactsStatsService,
    private readonly sources: ContactsSourcesService,
    private readonly mediaService: ContactsMediaService,
    private readonly starred: ContactsStarredService,
    private readonly callsService: ContactsCallsService,
    private readonly billing: ContactsBillingService,
    private readonly audit: AuditService,
    private readonly exportAvance: ContactsExportProgressService,
  ) {}

  @AccountScoped()
  @Get()
  list(@Query({ schema: listQuery }) query: z.infer<typeof listQuery>) {
    return this.identity.list({ ...toPersonFilter(query), cursor: query.cursor, take: query.take });
  }

  /** Cifras de la parte de arriba de la lista. Va antes de `:id` para que no se tome por un contacto. */
  @AccountScoped()
  @Get('stats')
  summary(@Query({ schema: z.object({ channelId: z.string().min(1).max(40).optional() }) }) query: { channelId?: string }) {
    return this.stats.summary(query.channelId);
  }

  // ───────────── Importación automática (hoja de Google o enlace)

  @AccountScoped('OWNER', 'ADMIN', 'MANAGER')
  @Get('sources')
  listSources() {
    return this.sources.list();
  }

  @AccountScoped('OWNER', 'ADMIN', 'MANAGER')
  @HttpCode(200)
  @Post('sources/preview')
  previewSource(@Body({ schema: previewSourceSchema }) body: { url: string }) {
    return this.sources.preview(body.url);
  }

  @AccountScoped('OWNER', 'ADMIN', 'MANAGER')
  @Post('sources')
  createSource(@Body({ schema: createSourceSchema }) body: CreateSourceInput) {
    return this.sources.create(body);
  }

  @AccountScoped('OWNER', 'ADMIN', 'MANAGER')
  @Patch('sources/:id')
  updateSource(@Param('id') id: string, @Body({ schema: updateSourceSchema }) body: UpdateSourceInput) {
    return this.sources.update(id, body);
  }

  @AccountScoped('OWNER', 'ADMIN', 'MANAGER')
  @HttpCode(200)
  @Post('sources/:id/run')
  runSource(@Param('id') id: string) {
    return this.sources.runNow(id);
  }

  @AccountScoped('OWNER', 'ADMIN', 'MANAGER')
  @Delete('sources/:id')
  removeSource(@Param('id') id: string) {
    return this.sources.remove(id);
  }

  @AccountScoped('OWNER', 'ADMIN', 'MANAGER', 'ADVISOR')
  @Post()
  async create(@Body({ schema: createSchema }) body: z.infer<typeof createSchema>) {
    const { channelId, ...datos } = body;
    const lineId = await this.files.lineOf(channelId);
    return this.identity.createManual({ ...datos, lineId: lineId ?? undefined });
  }

  /** Acción sobre varios contactos a la vez (etiquetar, quitar etiqueta, asignar, cambiar estado). Solo quien gestiona el equipo. */
  @AccountScoped('OWNER', 'ADMIN', 'MANAGER')
  @HttpCode(200)
  @Post('bulk')
  async runBulk(@Body({ schema: bulkSchema }) body: BulkInput) {
    // La lista de a quiénes se les puso la etiqueta es para el «Deshacer» de Redzy (D2): a la pantalla solo van los conteos.
    const { matched, changed } = await this.bulk.run(body);
    return { matched, changed };
  }

  /** Descarga de la lista (todo lo filtrado o solo lo elegido) en Excel o CSV, con los datos que la persona escoja. Solo quien gestiona el equipo. */
  @AccountScoped('OWNER', 'ADMIN', 'MANAGER')
  @HttpCode(200)
  @Post('export')
  async export(@Body({ schema: exportSchema }) body: ExportInput) {
    const file = await this.files.export(body);
    // Con el largo, el navegador sabe cuánto falta y la barra de descarga avanza de verdad.
    return new StreamableFile(file.buffer, { type: file.contentType, disposition: `attachment; filename="${file.filename}"`, length: file.buffer.length });
  }

  /** Avance en vivo de una descarga con chats (qué contacto y qué archivo va), para la pantalla de «Exportar». Sin datos: `null`. */
  @AccountScoped('OWNER', 'ADMIN', 'MANAGER')
  @Get('export/progress/:exportId')
  exportProgress(@Param('exportId') exportId: string) {
    return this.exportAvance.leer(TenantContext.current().accountId, exportId);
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
  async import(@UploadedFile() file: IncomingFile | undefined, @Body({ schema: z.object({ options: z.string().max(2000) }) }) body: { options: string }) {
    const { createdIds, ...summary } = await this.files.import(file, body.options, true);
    return { ...summary, batch: await this.batches.record(createdIds ?? []) };
  }

  /** Plantilla de Excel para llenar y subir. */
  @AccountScoped('OWNER', 'ADMIN', 'MANAGER')
  @HttpCode(200)
  @Post('import/template')
  importTemplate() {
    const file = this.files.template();
    return new StreamableFile(file.buffer, { type: file.contentType, disposition: `attachment; filename="${file.filename}"` });
  }

  /** Revisa el archivo con las columnas elegidas sin crear nada: cuántos serían nuevos y qué filas traen problemas. */
  @AccountScoped('OWNER', 'ADMIN', 'MANAGER')
  @UseFilters(FileTooLargeFilter)
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: IMPORT_LIMITS.maxBytes, files: 1, fields: 1, parts: 3 } }))
  @HttpCode(200)
  @Post('import/check')
  importCheck(@UploadedFile() file: IncomingFile | undefined, @Body({ schema: z.object({ options: z.string().max(2000) }) }) body: { options: string }) {
    return this.files.check(file, body.options);
  }

  /** Las últimas cargas, descargas y cargas deshechas. */
  @AccountScoped('OWNER', 'ADMIN', 'MANAGER')
  @Get('transfers')
  transfers() {
    return this.batches.history();
  }

  /** La carga más reciente que todavía se puede deshacer (unos minutos). */
  @AccountScoped('OWNER', 'ADMIN', 'MANAGER')
  @Get('imports/recent')
  recentImport() {
    return this.batches.recent();
  }

  /** Deshace una carga: borra a quienes creó y todavía no tienen chats, notas, llamadas, oportunidades ni tareas. */
  @AccountScoped('OWNER', 'ADMIN', 'MANAGER')
  @HttpCode(200)
  @Post('imports/:batchId/undo')
  undoImport(@Param('batchId') batchId: string) {
    return this.batches.undo(batchId);
  }

  /** Hoja de vida: todo lo que la plataforma sabe de la persona en una página. */
  @AccountScoped()
  @Get(':id')
  async profile(@Param('id') id: string) {
    const { accountId } = TenantContext.current();
    const person = await this.identity.get(id);
    const [conversations, opportunities, tasks, calls] = await Promise.all([
      this.inbox.list({ personId: id, view: 'all' }).then((r) => r.items),
      this.pipeline.openForPerson(accountId, id),
      this.tasks.forPerson(accountId, id),
      this.callsService.list(accountId, id),
    ]);
    const timeline = [
      ...conversations.map((c) => ({ type: 'conversation', at: c.createdAt, title: `Conversación por ${c.channel.name}`, refId: c.id })),
      ...opportunities.map((o) => ({ type: 'opportunity', at: o.updatedAt, title: `${o.title} · ${o.stage.name}`, refId: o.id })),
      ...tasks.map((t) => ({ type: 'task', at: t.dueAt, title: `${t.status === 'DONE' ? '✓ ' : ''}${t.title}`, refId: t.id })),
      ...calls.map((c) => ({ type: 'call', at: c.calledAt, title: `Llamada ${c.direction === 'INBOUND' ? 'recibida' : 'realizada'}: ${CALL_OUTCOME_LABEL[c.outcome]}`, refId: c.id })),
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
      calls,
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
  note(
    @Param('id') id: string,
    @Body({ schema: z.object({ body: z.string().min(1).max(4000), pinned: z.boolean().optional(), conversationId: z.string().optional(), mentionIds: z.array(z.string().min(1)).max(10).optional() }) })
    body: { body: string; pinned?: boolean; conversationId?: string; mentionIds?: string[] },
  ) {
    return this.identity.addNote(id, body.body, body.pinned, body.conversationId, body.mentionIds);
  }

  /** Fijar (o soltar) una observación: la fijada se ve arriba de las demás. */
  @AccountScoped('OWNER', 'ADMIN', 'MANAGER', 'ADVISOR')
  @Patch(':id/notes/:noteId')
  pinNote(@Param('id') id: string, @Param('noteId') noteId: string, @Body({ schema: z.object({ pinned: z.boolean() }) }) body: { pinned: boolean }) {
    return this.identity.setNotePinned(id, noteId, body.pinned);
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

  /** Registrar una llamada hecha o recibida (queda anotada para todo el equipo). */
  @AccountScoped('OWNER', 'ADMIN', 'MANAGER', 'ADVISOR')
  @Post(':id/calls')
  async logCall(@Param('id') id: string, @Body({ schema: createCallSchema }) body: CreateCallInput) {
    await this.identity.get(id); // mismo permiso que ver la ficha
    return this.callsService.create(id, body);
  }

  @AccountScoped('OWNER', 'ADMIN', 'MANAGER', 'ADVISOR')
  @Patch(':id/calls/:callId')
  async updateCall(@Param('id') id: string, @Param('callId') callId: string, @Body({ schema: updateCallSchema }) body: UpdateCallInput) {
    await this.identity.get(id);
    return this.callsService.update(id, callId, body);
  }

  @AccountScoped('OWNER', 'ADMIN', 'MANAGER', 'ADVISOR')
  @Delete(':id/calls/:callId')
  async removeCall(@Param('id') id: string, @Param('callId') callId: string) {
    await this.identity.get(id);
    return this.callsService.remove(id, callId);
  }

  /** Pagos y cobros del cliente: sus cobros recurrentes con fecha de corte, lo que debe hoy y los pagos recibidos. */
  @AccountScoped()
  @Get(':id/billing')
  async billingOverview(@Param('id') id: string) {
    await this.identity.get(id); // mismo permiso que ver la ficha
    return this.billing.overview(TenantContext.current().accountId, id);
  }

  @AccountScoped('OWNER', 'ADMIN', 'MANAGER', 'ADVISOR')
  @Post(':id/billing/plans')
  async createPlan(@Param('id') id: string, @Body({ schema: createPlanSchema }) body: CreatePlanInput) {
    await this.identity.get(id);
    return this.billing.createPlan(id, body);
  }

  @AccountScoped('OWNER', 'ADMIN', 'MANAGER', 'ADVISOR')
  @Patch(':id/billing/plans/:planId')
  async updatePlan(@Param('id') id: string, @Param('planId') planId: string, @Body({ schema: updatePlanSchema }) body: UpdatePlanInput) {
    await this.identity.get(id);
    return this.billing.updatePlan(id, planId, body);
  }

  @AccountScoped('OWNER', 'ADMIN', 'MANAGER')
  @Delete(':id/billing/plans/:planId')
  async removePlan(@Param('id') id: string, @Param('planId') planId: string) {
    await this.identity.get(id);
    return this.billing.removePlan(id, planId);
  }

  /** Anotar un pago: cubre uno o más periodos y corre la fecha de corte. */
  @AccountScoped('OWNER', 'ADMIN', 'MANAGER', 'ADVISOR')
  @Post(':id/billing/plans/:planId/payments')
  async payPlan(@Param('id') id: string, @Param('planId') planId: string, @Body({ schema: payPlanSchema }) body: PayPlanInput) {
    await this.identity.get(id);
    return this.billing.pay(id, planId, body);
  }

  @AccountScoped('OWNER', 'ADMIN', 'MANAGER')
  @Delete(':id/billing/payments/:paymentId')
  async undoPayment(@Param('id') id: string, @Param('paymentId') paymentId: string) {
    await this.identity.get(id);
    return this.billing.undoPayment(id, paymentId);
  }

  /** Registro de cambios de la ficha: quién cambió qué y cuándo (lo más reciente primero). */
  @AccountScoped()
  @Get(':id/changes')
  async changes(@Param('id') id: string) {
    await this.identity.get(id);
    const { accountId } = TenantContext.current();
    const oportunidades = await this.pipeline.openForPerson(accountId, id);
    const rows = await this.audit.listForPerson(accountId, id, oportunidades.map((o) => o.id));
    return rows.map((r) => ({ id: r.id, action: r.action, actorId: r.actorId, diff: r.diff, at: r.createdAt }));
  }

  /** Correo de la ficha (vacío = quitarlo). */
  @AccountScoped('OWNER', 'ADMIN', 'MANAGER', 'ADVISOR')
  @Put(':id/email')
  setEmail(@Param('id') id: string, @Body({ schema: z.object({ email: z.union([z.literal(''), z.email().max(200)]) }) }) body: { email: string }) {
    return this.identity.setEmail(id, body.email || null);
  }

  /** Archivos, audios, enlaces y demás que se han compartido en las conversaciones de esta persona. */
  @AccountScoped()
  @Get(':id/media')
  async media(@Param('id') id: string) {
    await this.identity.get(id); // mismo permiso que ver la ficha
    return this.mediaService.forPerson(id);
  }

  /** Mensajes destacados de los chats de esta persona. */
  @AccountScoped()
  @Get(':id/starred')
  async starredMessages(@Param('id') id: string) {
    await this.identity.get(id); // mismo permiso que ver la ficha
    return this.starred.forPerson(id);
  }

  /** Destaca (`starred: true`) o quita el destacado de un mensaje de un chat. */
  @AccountScoped('OWNER', 'ADMIN', 'MANAGER', 'ADVISOR')
  @Put('conversations/:conversationId/messages/:messageId/star')
  async star(@Param('conversationId') conversationId: string, @Param('messageId') messageId: string, @Body({ schema: z.object({ starred: z.boolean() }) }) body: { starred: boolean }) {
    await this.inbox.get(conversationId); // mismo permiso que ver el chat
    return this.starred.set(conversationId, messageId, body.starred);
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
  providers: [ContactsImportBatchService, ContactsFilesService, ContactsExportMediaService, ContactsExportProgressService, ContactsBulkService, ContactsStatsService, ContactsSourcesService, ContactsMediaService, ContactsStarredService, ContactsRemindersService, ContactsCallsService, ContactsBillingService],
  exports: [ContactsBulkService],
})
export class ContactsModule {}
