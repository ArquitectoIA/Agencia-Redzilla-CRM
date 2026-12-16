import { Module } from '@nestjs/common';
import { PlanLimitsModule } from '../plan-limits/plan-limits.module.js';
import { IdentityService } from './identity.service.js';

@Module({
  imports: [PlanLimitsModule],
  providers: [IdentityService],
  exports: [IdentityService],
})
export class IdentityModule {}
