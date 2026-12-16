import { Controller, Get, Module, Query } from '@nestjs/common';
import { z } from 'zod';
import { AccountScoped } from '../../common/decorators/auth.decorators.js';
import { AnalyticsService } from './analytics.service.js';
import { PERIODOS, type InformePeriodo } from './period.js';

const periodQuery = z.object({ period: z.enum(PERIODOS).default('30d') });

@Controller('analytics')
export class AnalyticsController {
  constructor(private readonly analytics: AnalyticsService) {}

  @AccountScoped('OWNER', 'ADMIN', 'MANAGER', 'VIEWER', 'ADVISOR')
  @Get('overview')
  overview(@Query({ schema: periodQuery }) q: { period: InformePeriodo }) {
    return this.analytics.overview(q.period);
  }

  @AccountScoped('OWNER', 'ADMIN', 'MANAGER', 'VIEWER', 'ADVISOR')
  @Get('team')
  team(@Query({ schema: periodQuery }) q: { period: InformePeriodo }) {
    return this.analytics.team(q.period);
  }

  @AccountScoped()
  @Get('attention')
  attention() {
    return this.analytics.attention();
  }
}

@Module({
  controllers: [AnalyticsController],
  providers: [AnalyticsService],
})
export class AnalyticsModule {}
