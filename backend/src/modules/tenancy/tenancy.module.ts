import { Module } from '@nestjs/common';
import { AccountController, PlatformAdminController } from './tenancy.controller.js';
import { TenancyService } from './tenancy.service.js';
import { AccountBootstrapService } from './account-bootstrap.service.js';

@Module({
  controllers: [PlatformAdminController, AccountController],
  providers: [TenancyService, AccountBootstrapService],
  exports: [TenancyService, AccountBootstrapService],
})
export class TenancyModule {}
