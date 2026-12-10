import { Body, Controller, Delete, Get, Module, Param, ParseUUIDPipe, Patch, Post, Query, HttpCode } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AuthUser, CurrentUser, RequirePermissions } from '../../common/auth';
import { IdeasModule } from '../ideas/ideas.module';
import {
  CancelProjectDto, CreateProjectDto, MeasurementDto, MetricDto, MetricUpdateDto, MilestoneDto, MilestoneUpdateDto, ProjectListQueryDto, ProjectUpdateDto, UpdateProjectDto,
} from './implementation.dto';
import { ImplementationService } from './implementation.service';

const uuid = new ParseUUIDPipe();

@ApiTags('Implementation and impact')
@ApiBearerAuth()
@Controller()
export class ImplementationController {
  constructor(private readonly impl: ImplementationService) {}

  @Get('implementation/projects')
  list(@Query() q: ProjectListQueryDto, @CurrentUser() u: AuthUser) { return this.impl.list(q, u); }

  @Post('ideas/:id/implementation') @RequirePermissions('implementation:assign')
  create(@Param('id', uuid) id: string, @Body() dto: CreateProjectDto, @CurrentUser() u: AuthUser) { return this.impl.create(id, dto, u); }

  @Get('implementation/projects/:id') @RequirePermissions('ideas:read')
  detail(@Param('id', uuid) id: string, @CurrentUser() u: AuthUser) { return this.impl.detail(id, u); }

  @Patch('implementation/projects/:id')
  update(@Param('id', uuid) id: string, @Body() dto: UpdateProjectDto, @CurrentUser() u: AuthUser) { return this.impl.update(id, dto, u); }

  @Post('implementation/projects/:id/complete') @RequirePermissions('implementation:manage') @HttpCode(200)
  complete(@Param('id', uuid) id: string, @CurrentUser() u: AuthUser) { return this.impl.complete(id, u); }

  @Post('implementation/projects/:id/cancel') @RequirePermissions('implementation:assign') @HttpCode(200)
  cancel(@Param('id', uuid) id: string, @Body() dto: CancelProjectDto, @CurrentUser() u: AuthUser) { return this.impl.cancel(id, dto, u); }

  @Post('implementation/projects/:id/milestones') @RequirePermissions('implementation:manage')
  addMilestone(@Param('id', uuid) id: string, @Body() dto: MilestoneDto, @CurrentUser() u: AuthUser) { return this.impl.addMilestone(id, dto, u); }

  @Patch('implementation/milestones/:id') @RequirePermissions('implementation:manage')
  updateMilestone(@Param('id', uuid) id: string, @Body() dto: MilestoneUpdateDto, @CurrentUser() u: AuthUser) { return this.impl.updateMilestone(id, dto, u); }

  @Delete('implementation/milestones/:id') @RequirePermissions('implementation:manage')
  deleteMilestone(@Param('id', uuid) id: string, @CurrentUser() u: AuthUser) { return this.impl.deleteMilestone(id, u); }

  @Get('implementation/projects/:id/updates') @RequirePermissions('ideas:read')
  updates(@Param('id', uuid) id: string, @CurrentUser() u: AuthUser) { return this.impl.updates(id, u); }

  @Post('implementation/projects/:id/updates') @RequirePermissions('implementation:manage')
  postUpdate(@Param('id', uuid) id: string, @Body() dto: ProjectUpdateDto, @CurrentUser() u: AuthUser) { return this.impl.postUpdate(id, dto, u); }

  @Get('implementation/projects/:id/metrics') @RequirePermissions('ideas:read')
  metrics(@Param('id', uuid) id: string, @CurrentUser() u: AuthUser) { return this.impl.metrics(id, u); }

  @Post('implementation/projects/:id/metrics') @RequirePermissions('impact:record')
  addMetric(@Param('id', uuid) id: string, @Body() dto: MetricDto, @CurrentUser() u: AuthUser) { return this.impl.addMetric(id, dto, u); }

  @Patch('impact/metrics/:id') @RequirePermissions('impact:record')
  updateMetric(@Param('id', uuid) id: string, @Body() dto: MetricUpdateDto, @CurrentUser() u: AuthUser) { return this.impl.updateMetric(id, dto, u); }

  @Get('impact/metrics/:id/measurements') @RequirePermissions('ideas:read')
  measurements(@Param('id', uuid) id: string, @CurrentUser() u: AuthUser) { return this.impl.measurements(id, u); }

  @Post('impact/metrics/:id/measurements') @RequirePermissions('impact:record')
  addMeasurement(@Param('id', uuid) id: string, @Body() dto: MeasurementDto, @CurrentUser() u: AuthUser) { return this.impl.addMeasurement(id, dto, u); }
}

@Module({ imports: [IdeasModule], controllers: [ImplementationController], providers: [ImplementationService] })
export class ImplementationModule {}
