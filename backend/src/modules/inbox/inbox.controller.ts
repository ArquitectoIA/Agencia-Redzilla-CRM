import { BadRequestException, Body, Controller, Delete, Get, Header, Headers, HttpCode, Param, Patch, PayloadTooLargeException, Post, Put, Query, Req, StreamableFile, UploadedFile } from '@nestjs/common';
import type { Request } from 'express';
import { z } from 'zod';
import { AccountScoped } from '../../common/decorators/auth.decorators.js';
import { InboxService } from './inbox.service.js';
import { GeocodingService } from './geocoding.service.js';
import { SavedPlacesService } from './saved-places.service.js';
import { SavedViewsService } from './saved-views.service.js';
import { parseForm, toMedia, uploadedFile, type IncomingFile } from './upload-form.js';
import { INBOX_VIEWS, esClientIdReservado, type InboxView } from './inbox.types.js';
import { limiteDeGrabacion, limiteDeSubida } from './attachment-rules.js';
import { readLimitedBody } from './read-limited-body.js';
import { reenvioSchema } from './forward-rules.js';
import { MUTE_DURATIONS, MUTE_MAX_HORAS } from './inbox.service.js';

const MAX_PIE = 1024;
const decodificar = (valor: string | undefined, que: string) => {
  try {
    return valor ? decodeURIComponent(valor) : undefined;
  } catch {
    throw new BadRequestException(`${que} no es válido`);
  }
};

const listQuery = z.object({
  view: z.enum(INBOX_VIEWS as [InboxView, ...InboxView[]]).optional(),
  channelId: z.string().max(1000).optional(),
  assigneeId: z.string().max(1000).optional(),
  tagId: z.string().max(1000).optional(),
  stageId: z.string().max(1000).optional(),
  personId: z.string().optional(),
  search: z.string().max(80).optional(),
  sort: z.enum(['recent', 'sla']).optional(),
  archived: z.enum(['true', 'false']).optional(),
  blocked: z.enum(['true', 'false']).optional(),
  favorite: z.enum(['true', 'false']).optional(),
  cursor: z.string().optional(),
});

/** Identificador de envío: lo genera la pantalla; repetirlo no duplica el mensaje. */
const clientId = z.string().min(8).max(64).refine((id) => !esClientIdReservado(id), 'Ese identificador de envío no es válido').optional();
export const sendSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('TEXT'), body: z.string().min(1).max(4096), clientId, replyToMessageId: z.string().min(1).max(64).optional() }),
  z.object({ type: z.literal('NOTE'), body: z.string().min(1).max(4096), clientId }),
  z.object({ type: z.literal('TEMPLATE'), templateId: z.string().min(1), values: z.record(z.string(), z.string().max(1024)).optional(), clientId }),
  /** Un lugar en el mapa. El nombre y la dirección son opcionales y se muestran en el mensaje. */
  z.object({
    type: z.literal('LOCATION'),
    latitude: z.number().finite().min(-90).max(90),
    longitude: z.number().finite().min(-180).max(180),
    name: z.string().max(200).optional(),
    address: z.string().max(500).optional(),
    clientId,
  }),
]);

/** Enviar un archivo de la biblioteca: se elige por su identificador; el texto de pie es opcional (los audios no lo llevan). */
export const libraryMessageSchema = z.object({ fileId: z.string().min(1).max(64), caption: z.string().max(MAX_PIE).optional(), clientId });

export const stickerMessageSchema = z.object({ stickerId: z.string().min(1).max(64), clientId });

export const templateSendSchema = z.object({ templateId: z.string().min(1), values: z.record(z.string(), z.string().max(1024)).optional(), clientId });

/** Mismo tope que un mensaje de texto: un borrador no puede ser más largo de lo que se podría enviar. */
const draftSchema = z.object({ text: z.string().max(4096) });
const openChatSchema = z.object({ personId: z.string().min(1), channelId: z.string().min(1).optional() });

/** Cuánto dura el silencio de un chat. */
const muteSchema = z.union([z.object({ duration: z.enum(MUTE_DURATIONS) }), z.object({ hours: z.number().int().min(1).max(MUTE_MAX_HORAS) })]);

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

  /** Chats abiertos por asesor, para el selector de asignación. Va antes de `:id`. */
  @AccountScoped()
  @Get('counts/assignees')
  countsByAssignee() {
    return this.inbox.countsByAssignee();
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

  /** Enviar a esta conversación un archivo de la biblioteca de la cuenta, sin volver a subirlo. */
  @AccountScoped('OWNER', 'ADMIN', 'MANAGER', 'ADVISOR')
  @Post(':id/library-messages')
  sendFromLibrary(@Param('id') id: string, @Body({ schema: libraryMessageSchema }) body: z.infer<typeof libraryMessageSchema>) {
    return this.inbox.sendFromLibrary(id, body.fileId, { caption: body.caption, clientId: body.clientId });
  }

  /** Reenviar mensajes de esta conversación a otros chats. Cada chat de destino responde por separado: enviado o motivo de por qué no. */
  @AccountScoped('OWNER', 'ADMIN', 'MANAGER', 'ADVISOR')
  @Post(':id/forward')
  forward(@Param('id') id: string, @Body({ schema: reenvioSchema }) body: z.infer<typeof reenvioSchema>) {
    return this.inbox.forwardMessages(id, body);
  }

  /** Enviar a la conversación un sticker de la cuenta (no se vuelve a subir). */
  @AccountScoped('OWNER', 'ADMIN', 'MANAGER', 'ADVISOR')
  @Post(':id/sticker-messages')
  sendSticker(@Param('id') id: string, @Body({ schema: stickerMessageSchema }) body: z.infer<typeof stickerMessageSchema>) {
    return this.inbox.sendSticker(id, body.stickerId, { clientId: body.clientId });
  }

  /**
   * Enviar un archivo: el cuerpo es el archivo tal cual (sin formularios), con su tipo en `Content-Type` y, codificados,
   * el nombre en `X-File-Name`, el texto de pie en `X-Caption` y el identificador de envío en `X-Client-Id`.
   */
  @AccountScoped('OWNER', 'ADMIN', 'MANAGER', 'ADVISOR')
  @Post(':id/attachments')
  async attach(
    @Param('id') id: string,
    @Req() req: Request,
    @Headers('content-type') mimeType: string | undefined,
    @Headers('x-file-name') fileName: string | undefined,
    @Headers('x-caption') caption: string | undefined,
    @Headers('x-client-id') clientId: string | undefined,
    @Headers('x-voice-note') marcaNotaDeVoz?: string,
  ) {
    // Una grabación del navegador (WebM, OGG o MP4) se convierte en nota de voz: solo vale con la marca «1».
    const notaDeVoz = marcaNotaDeVoz === '1';
    const limite = notaDeVoz ? limiteDeGrabacion(mimeType ?? '') : limiteDeSubida(mimeType ?? '');
    if (!limite) throw new BadRequestException(notaDeVoz ? 'La grabación no tiene un formato de audio válido' : 'Ese tipo de archivo no se puede enviar por WhatsApp');
    if (Number(req.headers['content-length'] ?? 0) > limite) throw new PayloadTooLargeException(`El archivo pesa demasiado: el máximo para este tipo es ${limite / (1024 * 1024)} MB`);
    const pie = decodificar(caption, 'El texto del archivo');
    if (pie && pie.length > MAX_PIE) throw new BadRequestException(`El texto del archivo pasa de ${MAX_PIE} letras`);
    if (clientId && (clientId.length < 8 || clientId.length > 64 || esClientIdReservado(clientId))) throw new BadRequestException('El identificador de envío no es válido');
    const nombre = decodificar(fileName, 'El nombre del archivo');
    // Cada subida guarda el archivo entero en memoria: el servidor atiende pocas a la vez.
    return this.inbox.subidas.limit(async () => {
      const data = await readLimitedBody(req, limite);
      return this.inbox.sendAttachment(id, { data, mimeType: mimeType!, fileName: nombre, caption: notaDeVoz ? undefined : pie, clientId, ...(notaDeVoz ? { notaDeVoz } : {}) });
    });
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

  /** El chat de un contacto para abrirlo (si todavía no tiene ninguno, se deja uno vacío). */
  @AccountScoped('OWNER', 'ADMIN', 'MANAGER', 'ADVISOR')
  @Post('open')
  openChat(@Body({ schema: openChatSchema }) body: z.infer<typeof openChatSchema>) {
    return this.inbox.openChatForPerson(body.personId, body.channelId);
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

  /** Silencia el chat para esta persona (8 horas, 1 semana, siempre o las horas que elija). */
  @AccountScoped()
  @Put(':id/mute')
  @HttpCode(204)
  mute(@Param('id') id: string, @Body({ schema: muteSchema }) body: z.infer<typeof muteSchema>) {
    return this.inbox.setMuted(id, 'hours' in body ? { hours: body.hours } : body.duration);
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

  /** «Vaciar chat»: limpia la conversación, sus notas y etiquetas (definitivo); el chat y el contacto se quedan. */
  @AccountScoped('OWNER', 'ADMIN', 'MANAGER')
  @Post(':id/clear')
  clear(@Param('id') id: string) {
    return this.inbox.clearChat(id);
  }

  /** «Eliminar chat»: lo vacía y lo saca de la bandeja (solo se encuentra buscándolo); el contacto se queda. */
  @AccountScoped('OWNER', 'ADMIN', 'MANAGER')
  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.inbox.deleteChat(id);
  }

  @AccountScoped('OWNER', 'ADMIN', 'MANAGER', 'ADVISOR')
  @Patch(':id/ai')
  ai(@Param('id') id: string, @Body({ schema: z.object({ enabled: z.boolean() }) }) body: { enabled: boolean }) {
    return this.inbox.setAi(id, body.enabled);
  }
}

/** Un lugar guardado: nombre y coordenadas del mapa; la dirección es opcional. El servicio limpia los espacios y vuelve a validar. */
export const savedPlaceSchema = z.object({
  name: z.string().min(1).max(60),
  latitude: z.number().finite().min(-90).max(90),
  longitude: z.number().finite().min(-180).max(180),
  address: z.string().max(500).optional(),
});

/** Dirección y ciudad escritas por quien atiende; solo eso viaja al servicio de mapas. */
export const placeSearchSchema = z.object({
  address: z.string().trim().min(3).max(200),
  city: z.string().trim().min(2).max(80),
});

@Controller()
export class InboxResourcesController {
  constructor(
    private readonly inbox: InboxService,
    private readonly savedViews: SavedViewsService,
    private readonly savedPlaces: SavedPlacesService,
    private readonly geocoding: GeocodingService,
  ) {}

  /** Convierte «dirección, ciudad» en coordenadas (hasta 3 coincidencias). Las coordenadas viajan al navegador solo para enviarse. */
  @AccountScoped('OWNER', 'ADMIN', 'MANAGER', 'ADVISOR')
  @Post('places/search')
  @HttpCode(200)
  searchPlaces(@Body({ schema: placeSearchSchema }) body: { address: string; city: string }) {
    return this.geocoding.search(body.address, body.city);
  }

  @AccountScoped()
  @Get('saved-places')
  listSavedPlaces() {
    return this.savedPlaces.list();
  }

  @AccountScoped('OWNER', 'ADMIN', 'MANAGER')
  @Post('saved-places')
  createSavedPlace(@Body({ schema: savedPlaceSchema }) body: z.infer<typeof savedPlaceSchema>) {
    return this.savedPlaces.create(body.name, body.latitude, body.longitude, body.address);
  }

  @AccountScoped('OWNER', 'ADMIN', 'MANAGER')
  @Delete('saved-places/:id')
  @HttpCode(204)
  removeSavedPlace(@Param('id') id: string) {
    return this.savedPlaces.remove(id);
  }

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
