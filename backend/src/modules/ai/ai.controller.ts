import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Put, Query } from '@nestjs/common';
import { z } from 'zod';
import { Throttle } from '@nestjs/throttler';
import { AccountScoped, PlatformAdmin } from '../../common/decorators/auth.decorators.js';
import { TenantContext } from '../../common/context/tenant-context.js';
import { AgentService } from './agent.service.js';
import { AiUsageService } from './ai-usage.service.js';
import { AiSuggestionsService } from './ai-suggestions.service.js';
import { AiProvidersService, MAX_PASOS_CADENA } from './ai-providers.service.js';
import { AiLessonsService } from './ai-lessons.service.js';
import { AiQuestionsService } from './ai-questions.service.js';
import { MAX_ANSWER_LENGTH } from './questions.js';
import { PlatformAiKeysService } from './platform-ai-keys.service.js';
import { CurrentUser, type AuthUser } from '../../common/decorators/auth.decorators.js';
import { MAX_LESSON_LENGTH } from './lessons.js';
import { CATALOG_PROVIDER_IDS } from './providers/ai-provider.js';

const catalogEnum = z.enum(CATALOG_PROVIDER_IDS);

const chainSchema = z.object({
  chain: z
    .array(
      z.object({
        id: z.string().min(1).max(60).optional(),
        provider: catalogEnum,
        model: z.string().trim().min(1).max(120),
        apiKey: z.string().trim().min(8).max(300).nullable().optional(),
      }),
    )
    // Vacía solo vale para el trabajo interno: significa «usar la cadena de atención al cliente».
    .max(MAX_PASOS_CADENA),
});

const decideSchema = z.object({ action: z.enum(['approve', 'discard', 'disable']), text: z.string().max(MAX_LESSON_LENGTH * 2).optional() });

const answerSchema = z.object({ answer: z.string().trim().min(1).max(MAX_ANSWER_LENGTH) });

const correctSchema = z.object({ feedback: z.string().trim().min(1).max(MAX_LESSON_LENGTH), asLesson: z.boolean().default(false) });

const roleQuery = z.object({ role: z.enum(['ATENCION', 'INTERNO']).default('ATENCION') });

const testSchema = z.object({ provider: catalogEnum, model: z.string().trim().min(1).max(120), apiKey: z.string().trim().min(8).max(300).optional(), stepId: z.string().max(60).optional() });

const configSchema = z
  .object({
    enabled: z.boolean(),
    autoReply: z.boolean(),
    trainingMode: z.boolean(),
    name: z.string().trim().min(1).max(40),
    instructions: z.string().max(8000),
    tone: z.string().max(300).nullable(),
    knowledgeBase: z.string().max(60_000),
    qualificationCriteria: z.array(z.object({ key: z.string().regex(/^[a-z0-9_]{2,30}$/), question: z.string().min(3).max(200) })).max(10),
    replyDelaySeconds: z.coerce.number().int().min(0).max(120),
    monthlyBudgetUsd: z.coerce.number().nonnegative().nullable(),
  })
  .partial();

const priceSchema = z.object({
  provider: z.string().min(1),
  model: z.string().min(1),
  inputPerMTok: z.coerce.number().nonnegative(),
  outputPerMTok: z.coerce.number().nonnegative(),
  cachedPerMTok: z.coerce.number().nonnegative().optional(),
  effectiveFrom: z.string().optional(),
});

@Controller('ai')
export class AiController {
  constructor(
    private readonly agent: AgentService,
    private readonly usage: AiUsageService,
    private readonly suggestions: AiSuggestionsService,
    private readonly providersService: AiProvidersService,
    private readonly lessons: AiLessonsService,
    private readonly questions: AiQuestionsService,
  ) {}

  @AccountScoped('OWNER', 'ADMIN', 'MANAGER')
  @Get('config')
  config() {
    return this.agent.getConfig();
  }

  @AccountScoped('OWNER', 'ADMIN')
  @Put('config')
  updateConfig(@Body({ schema: configSchema }) body: z.infer<typeof configSchema>) {
    return this.agent.updateConfig(body);
  }

  @AccountScoped('OWNER', 'ADMIN')
  @Get('providers')
  providers(@Query({ schema: roleQuery }) query: z.infer<typeof roleQuery>) {
    return this.providersService.view(query.role);
  }

  @AccountScoped('OWNER', 'ADMIN')
  @Put('providers')
  replaceProviders(@Query({ schema: roleQuery }) query: z.infer<typeof roleQuery>, @Body({ schema: chainSchema }) body: z.infer<typeof chainSchema>) {
    return this.providersService.replace(query.role, body.chain);
  }

  // Probar gasta una llamada del proveedor (a veces de la llave compartida): tope bajo por minuto.
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @AccountScoped('OWNER', 'ADMIN')
  @Post('providers/test')
  @HttpCode(200)
  testProvider(@Body({ schema: testSchema }) body: z.infer<typeof testSchema>) {
    return this.providersService.test(body);
  }

  @AccountScoped('OWNER', 'ADMIN', 'MANAGER')
  @Post('preview')
  @HttpCode(200)
  preview(@Body({ schema: z.object({ message: z.string().min(1).max(2000) }) }) body: { message: string }) {
    return this.agent.preview(body.message);
  }

  @AccountScoped('OWNER', 'ADMIN', 'MANAGER', 'ADVISOR')
  @Post('conversations/:id/suggest')
  @HttpCode(200)
  suggest(@Param('id') id: string) {
    return this.agent.suggest(id);
  }

  /** La propuesta de la IA que espera en este chat (la del modo entrenamiento o la del botón «Sugerir»). Vacío si no hay. */
  @AccountScoped('OWNER', 'ADMIN', 'MANAGER', 'ADVISOR')
  @Get('conversations/:id/suggestion')
  async pendingSuggestion(@Param('id') id: string) {
    const s = await this.suggestions.pendingForCurrentUser(id);
    return s ? { id: s.id, text: s.text, model: s.model, source: s.source, createdAt: s.createdAt } : {};
  }

  /** Los chats con una propuesta de la IA esperando (la lista de la bandeja los marca). */
  @AccountScoped('OWNER', 'ADMIN', 'MANAGER', 'ADVISOR')
  @Get('suggestions/pending')
  async pendingConversations() {
    return { conversationIds: await this.suggestions.pendingConversationIds() };
  }

  /** Descartar la propuesta pendiente: queda «no usada». */
  @AccountScoped('OWNER', 'ADMIN', 'MANAGER', 'ADVISOR')
  @Delete('conversations/:id/suggestion')
  @HttpCode(204)
  async discardSuggestion(@Param('id') id: string) {
    await this.suggestions.discard(id);
  }

  /** «Corregir»: la persona dice qué estuvo mal y la IA rehace la propuesta pendiente (no se envía nada al cliente). */
  @AccountScoped('OWNER', 'ADMIN', 'MANAGER', 'ADVISOR')
  @Post('conversations/:id/correct')
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @HttpCode(200)
  correct(@Param('id') id: string, @Body({ schema: correctSchema }) body: { feedback: string; asLesson: boolean }) {
    return this.agent.correct(id, body.feedback, body.asLesson);
  }

  /** Lecciones de la cuenta: por aprobar, activas y apagadas. */
  @AccountScoped('OWNER', 'ADMIN', 'MANAGER')
  @Get('lessons')
  listLessons() {
    return this.lessons.list();
  }

  /** Pide a la IA de trabajo interno que proponga lecciones con las correcciones nuevas. */
  @AccountScoped('OWNER', 'ADMIN')
  @Post('lessons/propose')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @HttpCode(200)
  proposeLessons() {
    return this.lessons.propose();
  }

  /** Aprobar (con el texto editado si se quiere), descartar o desactivar una lección. */
  @AccountScoped('OWNER', 'ADMIN')
  @Patch('lessons/:id')
  decideLesson(@Param('id') id: string, @Body({ schema: decideSchema }) body: { action: 'approve' | 'discard' | 'disable'; text?: string }) {
    return this.lessons.decide(id, body.action, body.text);
  }

  /** Preguntas que la IA no supo responder: pendientes y las últimas resueltas. */
  @AccountScoped('OWNER', 'ADMIN', 'MANAGER')
  @Get('questions')
  listQuestions() {
    return this.questions.list();
  }

  /** Escribir la respuesta: queda como lección por aprobar. */
  @AccountScoped('OWNER', 'ADMIN', 'MANAGER')
  @Post('questions/:id/answer')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @HttpCode(200)
  answerQuestion(@Param('id') id: string, @Body({ schema: answerSchema }) body: { answer: string }) {
    return this.questions.answer(id, body.answer);
  }

  /** Quitar una pregunta de la lista sin crear lección. */
  @AccountScoped('OWNER', 'ADMIN', 'MANAGER')
  @Post('questions/:id/discard')
  @HttpCode(200)
  discardQuestion(@Param('id') id: string) {
    return this.questions.discard(id);
  }

  /** Acierto de la IA sobre las últimas propuestas resueltas, para decidir cuándo pasar a modo activo. */
  @AccountScoped('OWNER', 'ADMIN', 'MANAGER', 'ADVISOR', 'VIEWER')
  @Get('training')
  async training() {
    const accountId = TenantContext.current().accountId;
    const [stats, state, improvement] = await Promise.all([this.suggestions.stats(accountId), this.agent.trainingState(), this.lessons.improvement(accountId)]);
    return { ...stats, ...state, improvement };
  }

  /** Encender o apagar el entrenamiento: por ahora lo puede hacer cualquier cargo que atiende (no el observador). */
  @AccountScoped('OWNER', 'ADMIN', 'MANAGER', 'ADVISOR')
  @Put('training-mode')
  trainingMode(@Body({ schema: z.object({ enabled: z.boolean() }) }) body: { enabled: boolean }) {
    return this.agent.setTrainingMode(body.enabled);
  }

  @AccountScoped('OWNER', 'ADMIN', 'MANAGER', 'ADVISOR')
  @Post('conversations/:id/summarize')
  @HttpCode(200)
  summarize(@Param('id') id: string) {
    return this.agent.summarize(id);
  }

  @AccountScoped('OWNER', 'ADMIN', 'MANAGER')
  @Get('daily-use')
  dailyUse() {
    return this.agent.dailyUse();
  }

  @AccountScoped('OWNER', 'ADMIN', 'MANAGER')
  @Get('usage')
  accountUsage(@Query('from') from?: string) {
    return this.usage.forCurrentAccount(from);
  }
}

/** Panel central: consumo de IA por empresa, modelo y conversación; tabla de precios con fecha. */
@PlatformAdmin()
@Controller('admin/ai')
export class AdminAiController {
  constructor(private readonly usage: AiUsageService) {}

  @Get('usage')
  usageReport(@Query('from') from?: string, @Query('accountId') accountId?: string) {
    return this.usage.forPlatform({ from, accountId });
  }

  @Get('prices')
  prices() {
    return this.usage.prices();
  }

  @Post('prices')
  setPrice(@Body({ schema: priceSchema }) body: z.infer<typeof priceSchema>) {
    return this.usage.setPrice(body);
  }
}

const keyBody = z.object({ key: z.string().trim().min(8).max(300) });
const capBody = z.object({ dailyCap: z.coerce.number().int().min(0).max(1_000_000) });

/**
 * D6 · «IA de la plataforma»: llaves de la IA de arranque, topes por plan y qué cuentas usan cada vía.
 * Solo el equipo de la plataforma; las llaves nunca salen completas.
 */
@PlatformAdmin()
@Controller('admin/ai/platform')
export class AdminPlatformAiController {
  constructor(private readonly keys: PlatformAiKeysService) {}

  @Get('keys')
  overview() {
    return this.keys.overview();
  }

  @Put('keys/:provider/:slot')
  setKey(@Param() params: Record<string, string>, @Body({ schema: keyBody }) body: z.infer<typeof keyBody>, @CurrentUser() user: AuthUser) {
    return this.keys.setKey(params.provider, params.slot, body.key, user.id);
  }

  @Delete('keys/:provider/:slot')
  removeKey(@Param() params: Record<string, string>, @CurrentUser() user: AuthUser) {
    return this.keys.removeKey(params.provider, params.slot, user.id);
  }

  @Post('keys/:provider/:slot/test')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @HttpCode(200)
  testKey(@Param() params: Record<string, string>, @CurrentUser() user: AuthUser) {
    return this.keys.testKey(params.provider, params.slot, user.id);
  }

  @Get('plan-caps')
  planCaps() {
    return this.keys.planCaps();
  }

  @Put('plan-caps/:plan')
  setPlanCap(@Param('plan') plan: string, @Body({ schema: capBody }) body: z.infer<typeof capBody>) {
    return this.keys.setPlanCap(plan, body.dailyCap);
  }

  @Get('accounts')
  accounts() {
    return this.keys.accounts();
  }
}
