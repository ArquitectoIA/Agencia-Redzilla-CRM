import { Module } from '@nestjs/common';
import { TenancyModule } from '../tenancy/tenancy.module.js';
import { AiModule } from '../ai/ai.module.js';
import { AdminAuditController } from './admin-audit.controller.js';
import { AdminAuditService } from './admin-audit.service.js';

@Module({ imports: [TenancyModule, AiModule], controllers: [AdminAuditController], providers: [AdminAuditService] })
export class AdminAuditModule {}
