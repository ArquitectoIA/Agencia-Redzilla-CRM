import { Body, Controller, Get, Param, Patch, Post, Put, Query } from '@nestjs/common';
import { z } from 'zod';
import { AccountScoped, PermitidoBloqueada } from '../../common/decorators/auth.decorators.js';
import { ChannelsService } from './channels.service.js';
import { ajustesDeLlamadaSchema } from './llamadas-ajustes.js';

/** Se muestra en pantalla a todo el equipo: solo números, para que un token pegado ahí por error no se guarde. */
const wabaId = z.string().trim().regex(/^\d{1,32}$/, 'El ID de la cuenta de mensajes son solo números');

export const createSchema = z.object({
  type: z.enum(['WHATSAPP', 'WEBCHAT', 'INSTAGRAM', 'MESSENGER', 'TELEGRAM', 'TIKTOK']),
  name: z.string().trim().min(2),
  externalId: z.string().optional(),
  displayIdentifier: z.string().optional(),
  accessToken: z.string().optional(),
  wabaId: wabaId.optional(),
  simulated: z.boolean().optional(),
});

/** B1 · Lo que entrega el asistente de Meta. Los identificadores son solo números; el código es largo y de un solo uso. */
export const guiadaSchema = z.object({
  code: z.string().trim().min(10).max(2048),
  wabaId,
  phoneNumberId: z.string().trim().regex(/^\d{1,32}$/, 'El ID del número son solo números').optional(),
  coexistencia: z.boolean().optional(),
});

export const updateSchema = z.object({
  name: z.string().trim().min(2).optional(),
  displayIdentifier: z.string().optional(),
  accessToken: z.string().optional(),
  wabaId: wabaId.optional(),
  status: z.enum(['CONNECTED', 'DISCONNECTED']).optional(),
});

/** E4 · El mensaje inicial del botón; el tope lo pone `normalizarMensaje`, aquí solo se frena lo exagerado. */
const botonWebSchema = z.object({ mensaje: z.string().max(2000).optional() });

@Controller('channels')
export class ChannelsController {
  constructor(private readonly channels: ChannelsService) {}

  @AccountScoped()
  @PermitidoBloqueada()
  @Get()
  list() {
    return this.channels.list();
  }

  /** B1 · Lo que la pantalla necesita para abrir el asistente de Meta (nada secreto). */
  @AccountScoped('OWNER', 'ADMIN')
  @Get('whatsapp/guiada')
  configGuiada() {
    return this.channels.configGuiada();
  }

  /** B1 · Conexión guiada: recibe el código del asistente de Meta y deja el número conectado. */
  @AccountScoped('OWNER', 'ADMIN')
  @Post('whatsapp/guiada')
  conectarGuiada(@Body({ schema: guiadaSchema }) body: z.infer<typeof guiadaSchema>) {
    return this.channels.conectarWhatsappGuiado(body);
  }

  /** La conexión con Meta es solo para administradores (PDF: «Ajustes de la cuenta»). */
  @AccountScoped('OWNER', 'ADMIN')
  @Post()
  create(@Body({ schema: createSchema }) body: z.infer<typeof createSchema>) {
    return this.channels.create(body);
  }

  /** Bloqueada por falta de pago, solo deja desconectar (el servicio lo vigila). */
  @AccountScoped('OWNER', 'ADMIN')
  @PermitidoBloqueada()
  @Patch(':id')
  update(@Param('id') id: string, @Body({ schema: updateSchema }) body: z.infer<typeof updateSchema>) {
    return this.channels.update(id, body);
  }

  /** E4 · Los números entre los que se elige para el botón de la web (va antes de `:id` por claridad). */
  @AccountScoped('OWNER', 'ADMIN', 'MANAGER')
  @Get('boton-web/numeros')
  numerosBotonWeb() {
    return this.channels.numerosParaBotonWeb();
  }

  /** E4 · El enlace y el código del botón de la web para ese número, con su mensaje inicial. */
  @AccountScoped('OWNER', 'ADMIN', 'MANAGER')
  @Get(':id/boton-web')
  botonWeb(@Param('id') id: string, @Query({ schema: botonWebSchema }) q: z.infer<typeof botonWebSchema>) {
    return this.channels.botonWeb(id, q.mensaje);
  }

  /** B3 · El número limpio y el enlace de chat para compartir. */
  @AccountScoped('OWNER', 'ADMIN', 'MANAGER')
  @Get(':id/compartir')
  compartir(@Param('id') id: string) {
    return this.channels.datosParaCompartir(id);
  }

  /** B3 · «Probar mi número»: da el «hola» con código que hay que escribirle al número. */
  @AccountScoped('OWNER', 'ADMIN', 'MANAGER')
  @Post(':id/prueba-recepcion')
  iniciarPrueba(@Param('id') id: string) {
    return this.channels.iniciarPruebaDeRecepcion(id);
  }

  /** B3 · Cómo va la prueba: esperando, recibida o vencida. */
  @AccountScoped('OWNER', 'ADMIN', 'MANAGER')
  @Get(':id/prueba-recepcion')
  estadoDePrueba(@Param('id') id: string) {
    return this.channels.estadoDeLaPrueba(id);
  }

  /** Si el número recibe llamadas y en qué horario (lo ve y lo cambia la gerencia de esa cuenta). */
  @AccountScoped('OWNER', 'ADMIN', 'MANAGER')
  @Get(':id/llamadas')
  ajustesDeLlamada(@Param('id') id: string) {
    return this.channels.ajustesDeLlamada(id);
  }

  @AccountScoped('OWNER', 'ADMIN', 'MANAGER')
  @Put(':id/llamadas')
  guardarAjustesDeLlamada(@Param('id') id: string, @Body({ schema: ajustesDeLlamadaSchema }) body: z.infer<typeof ajustesDeLlamadaSchema>) {
    return this.channels.guardarAjustesDeLlamada(id, body);
  }
}
