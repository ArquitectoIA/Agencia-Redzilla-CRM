import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { BullModule } from '@nestjs/bullmq';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { ScheduleModule } from '@nestjs/schedule';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { env } from './config/env.js';
import { InfrastructureModule } from './infrastructure/infrastructure.module.js';
import { JwtAuthGuard } from './common/guards/jwt-auth.guard.js';
import { TenantContextMiddleware } from './common/context/tenant-context.middleware.js';
import { HealthController } from './health.controller.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { AuditModule } from './modules/audit/audit.service.js';
import { EventsModule } from './modules/events/events.module.js';
import { TenancyModule } from './modules/tenancy/tenancy.module.js';
import { AdminAuditModule } from './modules/admin-audit/admin-audit.module.js';
import { SignupModule } from './modules/signup/signup.module.js';
import { GoogleAuthModule } from './modules/google-auth/google-auth.module.js';
import { FacebookAuthModule } from './modules/facebook-auth/facebook-auth.module.js';
import { PlatformMailModule } from './infrastructure/mail/mail.module.js';
import { UsersModule } from './modules/users/users.module.js';
import { IdentityModule } from './modules/identity/identity.module.js';
import { TagsModule } from './modules/tags/tags.module.js';
import { ChannelsModule } from './modules/channels/channels.module.js';
import { InboxModule } from './modules/inbox/inbox.module.js';
import { WebhooksModule } from './modules/webhooks/webhooks.module.js';
import { BillingModule } from './modules/billing/billing.module.js';
import { CallsModule } from './modules/calls/calls.module.js';
import { PipelineModule } from './modules/pipeline/pipeline.module.js';
import { TasksModule } from './modules/tasks/tasks.module.js';
import { RoutingModule } from './modules/routing/routing.module.js';
import { AiModule } from './modules/ai/ai.module.js';
import { AutomationsModule } from './modules/automations/automations.module.js';
import { SequencesModule } from './modules/sequences/sequences.module.js';
import { RemindersModule } from './modules/reminders/reminders.module.js';
import { ContactsModule } from './modules/contacts/contacts.controller.js';
import { AnalyticsModule } from './modules/analytics/analytics.module.js';
import { NotificationsModule } from './modules/notifications/notifications.module.js';
import { SoporteModule } from './modules/soporte/soporte.module.js';
import { AyudaModule } from './modules/ayuda/ayuda.module.js';
import { PublicApiModule } from './modules/public-api/public-api.module.js';
import { BroadcastsModule } from './modules/broadcasts/broadcasts.module.js';
import { RedzyModule } from './modules/redzy/redzy.module.js';

/**
 * Monolito modular de Redzy. Cada módulo de negocio vive en src/modules/<nombre>
 * y se comunica con los demás por sus servicios exportados o por eventos de dominio.
 */
@Module({
  imports: [
    EventEmitterModule.forRoot({ wildcard: false }),
    ScheduleModule.forRoot(),
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 300 }]),
    BullModule.forRoot({ connection: { url: env().REDIS_URL }, prefix: 'redzy' }),
    InfrastructureModule,
    AuditModule,
    EventsModule,
    PlatformMailModule,
    AuthModule,
    TenancyModule,
    AdminAuditModule,
    SignupModule,
    GoogleAuthModule,
    FacebookAuthModule,
    UsersModule,
    IdentityModule,
    TagsModule,
    ChannelsModule,
    InboxModule,
    WebhooksModule,
    BillingModule,
    CallsModule,
    PipelineModule,
    TasksModule,
    RoutingModule,
    AiModule,
    AutomationsModule,
    SequencesModule,
    RemindersModule,
    ContactsModule,
    AnalyticsModule,
    NotificationsModule,
    AyudaModule,
    SoporteModule,
    PublicApiModule,
    BroadcastsModule,
    RedzyModule,
  ],
  controllers: [HealthController],
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(TenantContextMiddleware).forRoutes('*path');
  }
}
