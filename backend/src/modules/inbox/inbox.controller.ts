import { BadRequestException, Body, Controller, Delete, Get, Header, HttpCode, Param, Patch, Post, Put, Query, StreamableFile, UploadedFile } from '@nestjs/common';
import { z } from 'zod';
import { AccountScoped } from '../../common/decorators/auth.decorators.js';
import { InboxService } from './inbox.service.js';
import { SavedViewsService } from './saved-views.service.js';
import { parseForm, toMedia, uploadedFile, type IncomingFile } from './upload-form.js';
import { INBOX_VIEWS, type InboxView } from './inbox.types.js';
import { MUTE_DURATIONS } from './inbox.service.js';

const listQuery = z.object({
  view: z.enum(INBOX_VIEWS as [InboxView, ...InboxView[]]).optional(),
  channelId: z.string().optional(),
  assigneeId: z.string().optional(),
  tagId: z.string().optional(),
  personId: z.string().optional(),
  search: z.string().max(80).optional(),
  sort: z.enum(['recent', 'sla']).optional(),
  archived: z.enum(['true', 'false']).optional(),
  blocked: z.enum(['true', 'false']).optional(),
  favorite: z.enum(['true', 'false']).optional(),
  cursor: z.string().optional(),
});

/** Identificador de envío: lo genera la pantalla; repetirlo no duplica el mensaje. */
const clientId = z.string().min(8).max(64).optional();
const sendSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('TEXT'), body: z.string().min(1).max(4096), clientId, replyToMessageId: z.string().min(1).max(64).optional() }),
  z.object({ type: z.literal('NOTE'), body: z.string().min(1).max(4096), clientId }),
  z.object({ type: z.literal('TEMPLATE'), templateId: z.string().min(1), values: z.record(z.string(), z.string().max(1024)).optional(), clientId }),
]);

const templateSendSchema = z.object({ templateId: z.string().min(1), values: z.record(z.string(), z.string().max(1024)).optional(), clientId });

/** Mismo tope que un mensaje de texto: un borrador no puede ser más largo de lo que se podría enviar. */
const draftSchema = z.object({ text: z.string().max(4096) });

/** Cuánto dura el silencio de un chat. */
const muteSchema = z.object({ duration: z.enum(MUTE_DURATIONS) });

const reactionSchema = z.object({ emoji: z.string().min(1).max(16).nullable() });

@Controller('conversations')
export class InboxController {
  constructor(private readonly inbox: InboxService) {}

  @AccountScoped()
  @Get()
  list(@Query({ schema: listQuery }) query: z.infer<typeof listQuery>) {
    return this.inbox.list({ ...query, archived: query.archived === 'true', blocked: query.blocked === 'true', favorite: query.favorite === 'true' });
  }

  @AccountScoped()
  @Get('counts')
  counts() {
    return this.inbox.counts();
  }

  /** Chats por etiqueta. Va antes de `:id` para que «counts/tags» no se lea como un id. */
  @AccountScoped()
  @Get('counts/tags')
  countsByTag() {
    return this.inbox.countsByTag();
  }

  /** Chats favoritos de esta persona. Va antes de `:id`. */
  @AccountScoped()
  @Get('counts/favorites')
  countFavorites() {
    return this.inbox.countFavorites();
  }

  @AccountScoped()
  @Get(':id')
  get(@Param('id') id: string) {
    return this.inbox.get(id);
  }

  @AccountScoped()
  @Get(':id/messages')
  messages(@Param('id') id: string, @Query('before') before?: string) {
    return this.inbox.messages(id, before);
  }

  /** Imagen o sticker de un mensaje recibido, pedido al canal en el momento (la pantalla la pide con su sesión). */
  @AccountScoped()
  @Get(':id/messages/:messageId/media')
  @Header('Cache-Control', 'private, max-age=86400')
  @Header('X-Content-Type-Options', 'nosniff')
  @Header('Content-Security-Policy', "default-src 'none'")
  async media(@Param('id') id: string, @Param('messageId') messageId: string) {
    const file = await this.inbox.getMedia(id, messageId);
    return new StreamableFile(file.data, { type: file.mimeType, disposition: 'inline' });
  }

  @AccountScoped('OWNER', 'ADMIN', 'MANAGER', 'ADVISOR')
  @Get(':id/templates')
  templates(@Param('id') id: string) {
    return this.inbox.sendableTemplates(id);
  }

  @AccountScoped('OWNER', 'ADMIN', 'MANAGER', 'ADVISOR')
  @Post(':id/messages')
  send(@Param('id') id: string, @Body({ schema: sendSchema }) body: z.infer<typeof sendSchema>) {
    return this.inbox.sendFromUser(id, body);
  }

  /** Plantilla con el archivo de su encabezado elegido para este envío: los datos viajan como texto junto al archivo. */
  @AccountScoped('OWNER', 'ADMIN', 'MANAGER', 'ADVISOR')
  @Post(':id/template-messages')
  @uploadedFile()
  sendTemplateWithFile(@Param('id') id: string, @Body({ schema: z.object({ data: z.string().min(2).max(40_000) }) }) body: { data: string }, @UploadedFile() file?: IncomingFile) {
    if (!file) throw new BadRequestException('Elige el archivo que va con la plantilla');
    return this.inbox.sendFromUser(id, { type: 'TEMPLATE', ...parseForm(templateSendSchema, body.data) }, toMedia(file));
  }

  /** Reaccionar a un mensaje con un emoji; `emoji: null` quita la reacción. */
  @AccountScoped('OWNER', 'ADMIN', 'MANAGER', 'ADVISOR')
  @Put(':id/messages/:messageId/reaction')
  react(@Param('id') id: string, @Param('messageId') messageId: string, @Body({ schema: reactionSchema }) body: z.infer<typeof reactionSchema>) {
    return this.inbox.reactToMessage(id, messageId, body.emoji);
  }

  @AccountScoped()
  @Post(':id/read')
  @HttpCode(204)
  read(@Param('id') id: string) {
    return this.inbox.markRead(id);
  }

  @AccountScoped()
  @Post(':id/unread')
  @HttpCode(204)
  unread(@Param('id') id: string) {
    return this.inbox.markUnread(id);
  }

  @AccountScoped()
  @Put(':id/pin')
  @HttpCode(204)
  pin(@Param('id') id: string) {
    return this.inbox.setPinned(id, true);
  }

  @AccountScoped()
  @Delete(':id/pin')
  @HttpCode(204)
  unpin(@Param('id') id: string) {
    return this.inbox.setPinned(id, false);
  }

  /** Silencia el chat para esta persona (8 horas, 1 semana o siempre). */
  @AccountScoped()
  @Put(':id/mute')
  @HttpCode(204)
  mute(@Param('id') id: string, @Body({ schema: muteSchema }) body: z.infer<typeof muteSchema>) {
    return this.inbox.setMuted(id, body.duration);
  }

  @AccountScoped()
  @Delete(':id/mute')
  @HttpCode(204)
  unmute(@Param('id') id: string) {
    return this.inbox.setMuted(id, null);
  }

  @AccountScoped()
  @Put(':id/favorite')
  @HttpCode(204)
  favorite(@Param('id') id: string) {
    return this.inbox.setFavorite(id, true);
  }

  @AccountScoped()
  @Delete(':id/favorite')
  @HttpCode(204)
  unfavorite(@Param('id') id: string) {
    return this.inbox.setFavorite(id, false);
  }

  /** Guarda (o borra, si va vacío) el borrador de respuesta de esta persona en esta conversación. */
  @AccountScoped()
  @Put(':id/draft')
  @HttpCode(204)
  draft(@Param('id') id: string, @Body({ schema: draftSchema }) body: z.infer<typeof draftSchema>) {
    return this.inbox.setDraft(id, body.text);
  }

  @AccountScoped()
  @Put(':id/archive')
  @HttpCode(204)
  archive(@Param('id') id: string) {
    return this.inbox.setArchived(id, true);
  }

  @AccountScoped()
  @Delete(':id/archive')
  @HttpCode(204)
  unarchive(@Param('id') id: string) {
    return this.inbox.setArchived(id, false);
  }

  /** Bloquea (true) o desbloquea (false) a la persona de la conversación. Devuelve qué pasó en cada canal. */
  @AccountScoped('OWNER', 'ADMIN', 'MANAGER', 'ADVISOR')
  @Put(':id/block')
  block(@Param('id') id: string, @Body({ schema: z.object({ blocked: z.boolean() }) }) body: { blocked: boolean }) {
    return this.inbox.setBlocked(id, body.blocked);
  }

  /** «Vaciar chat»: saca a la persona de la bandeja y limpia sus chats, etiquetas y notas (definitivo). El contacto se queda. */
  @AccountScoped('OWNER', 'ADMIN', 'MANAGER')
  @Post(':id/clear')
  clear(@Param('id') id: string) {
    return this.inbox.clearChat(id);
  }

  @AccountScoped('OWNER', 'ADMIN', 'MANAGER', 'ADVISOR')
  @Patch(':id/ai')
  ai(@Param('id') id: string, @Body({ schema: z.object({ enabled: z.boolean() }) }) body: { enabled: boolean }) {
    return this.inbox.setAi(id, body.enabled);
  }
}

@Controller()
export class InboxResourcesController {
  constructor(
    private readonly inbox: InboxService,
    private readonly savedViews: SavedViewsService,
  ) {}

  @AccountScoped()
  @Get('saved-views')
  listSavedViews() {
    return this.savedViews.list();
  }

  @AccountScoped()
  @Post('saved-views')
  createSavedView(@Body({ schema: z.object({ name: z.string().max(80), query: z.string().max(600) }) }) body: { name: string; query: string }) {
    return this.savedViews.create(body.name, body.query);
  }

  @AccountScoped()
  @Delete('saved-views/:id')
  @HttpCode(204)
  removeSavedView(@Param('id') id: string) {
    return this.savedViews.remove(id);
  }

  @AccountScoped()
  @Get('quick-replies')
  quickReplies() {
    return this.inbox.quickReplies();
  }

  @AccountScoped('OWNER', 'ADMIN', 'MANAGER')
  @Post('quick-replies')
  createQuickReply(@Body({ schema: z.object({ shortcut: z.string().regex(/^[a-z0-9_-]{2,30}$/), content: z.string().min(1).max(1000) }) }) body: { shortcut: string; content: string }) {
    return this.inbox.createQuickReply(body.shortcut, body.content);
  }

  @AccountScoped('OWNER', 'ADMIN', 'MANAGER')
  @Patch('quick-replies/:id')
  updateQuickReply(
    @Param('id') id: string,
    @Body({ schema: z.object({ shortcut: z.string().regex(/^[a-z0-9_-]{2,30}$/).optional(), content: z.string().min(1).max(1000).optional() }) }) body: { shortcut?: string; content?: string },
  ) {
    return this.inbox.updateQuickReply(id, body);
  }

  @AccountScoped('OWNER', 'ADMIN', 'MANAGER')
  @Delete('quick-replies/:id')
  @HttpCode(204)
  deleteQuickReply(@Param('id') id: string) {
    return this.inbox.deleteQuickReply(id);
  }

  @AccountScoped()
  @Post('quick-replies/:id/use')
  @HttpCode(204)
  useQuickReply(@Param('id') id: string) {
    return this.inbox.useQuickReply(id);
  }
}
