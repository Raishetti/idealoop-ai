import { Controller, Get, Module, Query, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiProduces, ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import { AuthUser, CurrentUser, RequirePermissions } from '../../common/auth';
import { AnalyticsQueryDto, AnalyticsService, ExportQueryDto, TrendQueryDto } from './analytics.service';

@ApiTags('Analytics and dashboards')
@ApiBearerAuth()
@Controller()
export class AnalyticsController {
  constructor(private readonly analytics: AnalyticsService) {}

  @Get('dashboard/me')
  me(@CurrentUser() u: AuthUser) { return this.analytics.me(u); }

  @Get('analytics/summary') @RequirePermissions('analytics:view')
  summary(@Query() q: AnalyticsQueryDto) { return this.analytics.summary(q); }

  @Get('analytics/submission-trend') @RequirePermissions('analytics:view')
  trend(@Query() q: TrendQueryDto) { return this.analytics.submissionTrend(q); }

  @Get('analytics/status-distribution') @RequirePermissions('analytics:view')
  status(@Query() q: AnalyticsQueryDto) { return this.analytics.statusDistribution(q); }

  @Get('analytics/department-distribution') @RequirePermissions('analytics:view')
  departments(@Query() q: AnalyticsQueryDto) { return this.analytics.departmentDistribution(q); }

  @Get('analytics/score-distribution') @RequirePermissions('analytics:view')
  scores(@Query() q: AnalyticsQueryDto) { return this.analytics.scoreDistribution(q); }

  @Get('analytics/implementation-progress') @RequirePermissions('analytics:view')
  progress(@Query() q: AnalyticsQueryDto) { return this.analytics.implementationProgress(q); }

  @Get('analytics/impact') @RequirePermissions('analytics:view')
  impact(@Query() q: AnalyticsQueryDto) { return this.analytics.impact(q); }

  /** CSV is the one response outside the JSON envelope. */
  @Get('analytics/export') @RequirePermissions('analytics:view') @ApiProduces('text/csv')
  async export(@Query() q: ExportQueryDto, @Res() res: Response) {
    const { filename, csv } = await this.analytics.exportCsv(q);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send('﻿' + csv);
  }
}

@Module({ controllers: [AnalyticsController], providers: [AnalyticsService] })
export class AnalyticsModule {}
