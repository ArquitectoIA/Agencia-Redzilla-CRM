import { Module } from '@nestjs/common';
import { PlanLimitsModule } from '../plan-limits/plan-limits.module.js';
import { TenancyModule } from '../tenancy/tenancy.module.js';
import { BillingAdminController, BillingController, BoldWebhookController } from './billing.controller.js';
import { BillingService } from './billing.service.js';
import { BoldClient } from './bold.client.js';

/** Cobro de la suscripción con Bold (A3). El recibo por correo se conecta con el token RECEIPT_SENDER cuando A1 lo entregue. */
@Module({
  imports: [TenancyModule, PlanLimitsModule],
  controllers: [BillingController, BillingAdminController, BoldWebhookController],
  providers: [BillingService, BoldClient],
  exports: [BillingService],
})
export class BillingModule {}
