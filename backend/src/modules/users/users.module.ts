import { Module } from '@nestjs/common';
import { UsersController } from './users.controller.js';
import { MemberChangeGuards } from './member-change-guards.js';
import { UsersService } from './users.service.js';
import { PlanLimitsModule } from '../plan-limits/plan-limits.module.js';
import { TenancyModule } from '../tenancy/tenancy.module.js';

@Module({
  imports: [TenancyModule, PlanLimitsModule],
  controllers: [UsersController],
  providers: [UsersService, MemberChangeGuards],
  exports: [UsersService, MemberChangeGuards],
})
export class UsersModule {}
