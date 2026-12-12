import { Module } from '@nestjs/common';
import { ChannelsModule } from '../channels/channels.module.js';
import { AccountController, PlatformAdminController } from './tenancy.controller.js';
import { TenancyService } from './tenancy.service.js';
import { AccountBootstrapService } from './account-bootstrap.service.js';

@Module({
  imports: [ChannelsModule],
  controllers: [PlatformAdminController, AccountController],
  providers: [TenancyService, AccountBootstrapService],
  exports: [TenancyService, AccountBootstrapService],
})
export class TenancyModule {}
