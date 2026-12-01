import { Controller, Get, Module, Query } from '@nestjs/common';
import { z } from 'zod';
import { AccountScoped } from '../../common/decorators/auth.decorators.js';
import { AnalyticsService } from './analytics.service.js';

const daysQuery = z.object({ days: z.coerce.number().int().min(1).max(365).default(30) });

@Controller('analytics')
export class AnalyticsController {
  constructor(private readonly analytics: AnalyticsService) {}

  @AccountScoped('OWNER', 'ADMIN', 'MANAGER', 'VIEWER')
  @Get('overview')
  overview(@Query({ schema: daysQuery }) q: { days: number }) {
    return this.analytics.overview(q.days);
  }

  @AccountScoped('OWNER', 'ADMIN', 'MANAGER', 'VIEWER')
  @Get('team')
  team(@Query({ schema: daysQuery }) q: { days: number }) {
    return this.analytics.team(q.days);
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
