import { Module } from '@nestjs/common';
import { AyudaController } from './ayuda.controller.js';
import { BienvenidaService } from './bienvenida.service.js';
import { PrimerosPasosService } from './primeros-pasos.service.js';
import { ChannelsModule } from '../channels/channels.module.js';
import { InboxModule } from '../inbox/inbox.module.js';
import { UsersModule } from '../users/users.module.js';
import { VideosVistosService } from './videos-vistos.service.js';

/** Ayuda y soporte (M13): qué videos de capacitación ya vio cada persona (C5) y si ya vio la bienvenida (C1). La lista de videos es de A7. */
@Module({
  imports: [ChannelsModule, UsersModule, InboxModule],
  controllers: [AyudaController],
  providers: [VideosVistosService, BienvenidaService, PrimerosPasosService],
})
export class AyudaModule {}
