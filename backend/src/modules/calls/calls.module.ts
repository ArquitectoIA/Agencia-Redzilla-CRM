import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { ChannelsModule } from '../channels/channels.module.js';
import { IdentityModule } from '../identity/identity.module.js';
import { InboxModule } from '../inbox/inbox.module.js';
import { UsersModule } from '../users/users.module.js';
import { CallsController } from './calls.controller.js';
import { CallsProcessor } from './calls.processor.js';
import { CallsService } from './calls.service.js';
import { CALLS_QUEUE } from './calls.types.js';

/** Llamadas de WhatsApp que entran (fase 1). Depende de Inbox, Identity, Users y Channels; ninguno depende de este módulo. */
@Module({
  imports: [InboxModule, IdentityModule, UsersModule, ChannelsModule, BullModule.registerQueue({ name: CALLS_QUEUE })],
  controllers: [CallsController],
  providers: [CallsService, CallsProcessor],
  exports: [CallsService],
})
export class CallsModule {}
