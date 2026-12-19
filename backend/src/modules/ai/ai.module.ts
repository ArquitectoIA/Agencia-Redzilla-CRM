import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { InboxModule } from '../inbox/inbox.module.js';
import { IdentityModule } from '../identity/identity.module.js';
import { TagsModule } from '../tags/tags.module.js';
import { PipelineModule } from '../pipeline/pipeline.module.js';
import { RoutingModule } from '../routing/routing.module.js';
import { AdminAiController, AdminPlatformAiController, AiController } from './ai.controller.js';
import { AiProvidersService } from './ai-providers.service.js';
import { OpenRouterModelsService } from './openrouter-models.service.js';
import { AiGatewayService } from './ai-gateway.service.js';
import { AiUsageService } from './ai-usage.service.js';
import { AgentService, AI_QUEUE } from './agent.service.js';
import { AiSuggestionsService } from './ai-suggestions.service.js';
import { AiLessonsService } from './ai-lessons.service.js';
import { AiQuestionsService } from './ai-questions.service.js';
import { PlatformAiKeysService } from './platform-ai-keys.service.js';
import { AiProcessor } from './ai.processor.js';
import { AI_PROVIDERS } from './providers/ai-provider.js';
import { AnthropicProvider } from './providers/anthropic.provider.js';
import { GeminiProvider, GroqProvider, OpenAiProvider, OpenRouterProvider } from './providers/openai-compatible.provider.js';
import { MockProvider } from './providers/mock.provider.js';

const providers = [AnthropicProvider, OpenAiProvider, GeminiProvider, OpenRouterProvider, GroqProvider, MockProvider];

@Module({
  imports: [InboxModule, IdentityModule, TagsModule, PipelineModule, RoutingModule, BullModule.registerQueue({ name: AI_QUEUE })],
  controllers: [AiController, AdminAiController, AdminPlatformAiController],
  providers: [
    ...providers,
    { provide: AI_PROVIDERS, useFactory: (...p: unknown[]) => p, inject: providers },
    AiGatewayService,
    AiUsageService,
    AiSuggestionsService,
    AiLessonsService,
    AiQuestionsService,
    AiProvidersService,
    PlatformAiKeysService,
    OpenRouterModelsService,
    AgentService,
    AiProcessor,
  ],
  exports: [AiGatewayService, AgentService, PlatformAiKeysService],
})
export class AiModule {}
