import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiProperty, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Transform, Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsIn, IsOptional, IsString, IsUUID, Length, Matches, ValidateNested } from 'class-validator';
import { AuthUser, CurrentUser, RequirePermissions } from '../../common/auth';
import { AiActionsService } from './ai-actions.service';
import { AiQueryService } from './ai-query.service';
import { DuplicatesService } from './duplicates.service';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const SLUG = /^[a-z][a-z0-9-]{2,60}$/;
const REASONS = ['NEW_INFORMATION', 'INCORRECT_CATEGORY', 'AGENT_FAILURE', 'MISSING_PERSPECTIVE', 'SUSPECTED_AI_ERROR', 'OTHER'];

class SimilarCheckDto {
  @ApiProperty() @Transform(trim) @IsString() @Length(1, 150) title!: string;
  @ApiProperty() @Transform(trim) @IsString() @Length(1, 5000) description!: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() excludeIdeaId?: string;
}

class RunSelectionDto {
  @ApiPropertyOptional({ type: [String] }) @IsOptional() @IsArray() @ArrayMaxSize(15) @Matches(SLUG, { each: true }) addAgents?: string[];
  @ApiPropertyOptional({ type: [String] }) @IsOptional() @IsArray() @ArrayMaxSize(15) @Matches(SLUG, { each: true }) removeAgents?: string[];
  @ApiPropertyOptional() @IsOptional() @IsBoolean() acknowledgeCoverageGaps?: boolean;
}

class PreviewRunDto extends RunSelectionDto {
  @ApiPropertyOptional({ enum: ['AUTOMATIC', 'HYBRID', 'MANUAL'] }) @IsOptional() @IsIn(['AUTOMATIC', 'HYBRID', 'MANUAL']) mode?: 'AUTOMATIC' | 'HYBRID' | 'MANUAL';
  @ApiPropertyOptional({ type: [String] }) @IsOptional() @IsArray() @ArrayMaxSize(15) @Matches(SLUG, { each: true }) manualAgents?: string[];
  @ApiPropertyOptional() @IsOptional() @IsBoolean() forceReclassify?: boolean;
}

class StartRunDto extends PreviewRunDto {
  @ApiProperty({ enum: REASONS }) @IsIn(REASONS) reasonCode!: string;
  @ApiProperty({ description: '20–500 characters (40 for OTHER)' }) @Transform(trim) @IsString() @Length(20, 500) reason!: string;
  @ApiPropertyOptional({ description: 'HYBRID/MANUAL: start now instead of waiting for confirmation' }) @IsOptional() @IsBoolean() startImmediately?: boolean;
}

class AdjustSelectionDto extends RunSelectionDto {
  @ApiPropertyOptional() @IsOptional() @Transform(trim) @IsString() @Length(20, 500) reason?: string;
}

class CategoryChoiceDto {
  @ApiProperty() @IsUUID() categoryId!: string;
  @ApiProperty() @IsBoolean() isPrimary!: boolean;
}
class SetCategoriesDto {
  @ApiProperty({ type: [CategoryChoiceDto] }) @IsArray() @ArrayMaxSize(3) @ValidateNested({ each: true }) @Type(() => CategoryChoiceDto) categories!: CategoryChoiceDto[];
  @ApiProperty() @Transform(trim) @IsString() @Length(10, 500) reason!: string;
  @ApiProperty() @IsBoolean() rerunEvaluation!: boolean;
}

class SuggestionResponseDto {
  @ApiProperty({ enum: ['ACCEPTED', 'DISMISSED'] }) @IsIn(['ACCEPTED', 'DISMISSED']) status!: 'ACCEPTED' | 'DISMISSED';
}

class DismissSimilarityDto {
  @ApiProperty({ enum: ['DISMISSED'] }) @IsIn(['DISMISSED']) status!: 'DISMISSED';
  @ApiProperty() @Transform(trim) @IsString() @Length(10, 500) reason!: string;
}

@ApiTags('AI results and evaluation runs')
@ApiBearerAuth()
@Controller()
export class AiController {
  constructor(
    private readonly query: AiQueryService,
    private readonly actions: AiActionsService,
    private readonly duplicates: DuplicatesService,
  ) {}

  @Post('ideas/similar-check')
  @HttpCode(200)
  @RequirePermissions('ideas:create')
  similarCheck(@Body() dto: SimilarCheckDto) {
    return this.duplicates.similarCheck(dto.title, dto.description, dto.excludeIdeaId ?? null);
  }

  @Get('ideas/compare')
  @RequirePermissions('ideas:read')
  compare(@Query('a', ParseUUIDPipe) a: string, @Query('b', ParseUUIDPipe) b: string, @CurrentUser() user: AuthUser) {
    return this.query.compare(a, b, user);
  }

  @Get('ideas/:id/ai-status')
  @RequirePermissions('ideas:read')
  aiStatus(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.query.aiStatus(id, user);
  }

  @Get('ideas/:id/evaluations/current')
  @RequirePermissions('ideas:read')
  current(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.query.currentEvaluation(id, user);
  }

  @Get('ideas/:id/evaluations')
  @RequirePermissions('ideas:read')
  history(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.query.evaluationHistory(id, user);
  }

  @Get('ideas/:id/similarities')
  @RequirePermissions('ideas:read')
  similarities(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.query.similarities(id, user);
  }

  @Patch('similarities/:id')
  dismissSimilarity(@Param('id', ParseUUIDPipe) id: string, @Body() dto: DismissSimilarityDto, @CurrentUser() user: AuthUser) {
    return this.actions.dismissSimilarity(id, dto.reason, user);
  }

  @Get('ideas/:id/suggestions')
  suggestions(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.query.suggestions(id, user);
  }

  @Patch('suggestions/:id')
  respond(@Param('id', ParseUUIDPipe) id: string, @Body() dto: SuggestionResponseDto, @CurrentUser() user: AuthUser) {
    return this.actions.respondToSuggestion(id, dto.status, user);
  }

  @Post('ideas/:id/apply-suggestions')
  @HttpCode(202)
  apply(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.actions.applySuggestions(id, user);
  }

  @Get('ideas/:id/categories')
  @RequirePermissions('ideas:read')
  categories(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.query.activeCategories(id, user);
  }

  @Put('ideas/:id/categories')
  @RequirePermissions('ai:classify')
  setCategories(@Param('id', ParseUUIDPipe) id: string, @Body() dto: SetCategoriesDto, @CurrentUser() user: AuthUser) {
    return this.actions.setCategories(id, dto, user);
  }

  @Post('ideas/:id/evaluation-runs/preview')
  @HttpCode(200)
  @RequirePermissions('ai:evaluate')
  preview(@Param('id', ParseUUIDPipe) id: string, @Body() dto: PreviewRunDto, @CurrentUser() user: AuthUser) {
    return this.actions.preview(id, dto, user);
  }

  @Post('ideas/:id/evaluation-runs')
  @HttpCode(202)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @RequirePermissions('ai:evaluate')
  startRun(@Param('id', ParseUUIDPipe) id: string, @Body() dto: StartRunDto, @CurrentUser() user: AuthUser) {
    return this.actions.startRun(id, { ...dto, mode: dto.mode ?? 'AUTOMATIC' }, user);
  }

  @Get('ideas/:id/evaluation-runs')
  @RequirePermissions('ideas:read')
  runs(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.query.runs(id, user);
  }

  @Get('evaluation-runs/:runId')
  @RequirePermissions('ideas:read')
  run(@Param('runId', ParseUUIDPipe) runId: string, @CurrentUser() user: AuthUser) {
    return this.query.run(runId, user);
  }

  @Put('evaluation-runs/:runId/selection')
  @RequirePermissions('ai:evaluate')
  adjust(@Param('runId', ParseUUIDPipe) runId: string, @Body() dto: AdjustSelectionDto, @CurrentUser() user: AuthUser) {
    return this.actions.adjustSelection(runId, dto, user);
  }

  @Post('evaluation-runs/:runId/start')
  @HttpCode(202)
  @RequirePermissions('ai:evaluate')
  start(@Param('runId', ParseUUIDPipe) runId: string, @CurrentUser() user: AuthUser) {
    return this.actions.startAwaiting(runId, user);
  }

  @Post('evaluation-runs/:runId/cancel')
  @HttpCode(200)
  @RequirePermissions('ai:evaluate')
  cancel(@Param('runId', ParseUUIDPipe) runId: string, @CurrentUser() user: AuthUser) {
    return this.actions.cancel(runId, user);
  }

  @Get('evaluation-runs/:runId/agents')
  @RequirePermissions('ideas:read')
  async agents(@Param('runId', ParseUUIDPipe) runId: string, @CurrentUser() user: AuthUser) {
    await this.query.run(runId, user);
    return this.query.agentSummaries(runId, user);
  }

  @Get('evaluation-runs/:runId/agents/:runAgentId')
  @RequirePermissions('ideas:read')
  agent(@Param('runId', ParseUUIDPipe) runId: string, @Param('runAgentId', ParseUUIDPipe) runAgentId: string, @CurrentUser() user: AuthUser) {
    return this.query.agentDetail(runId, runAgentId, user);
  }

  @Get('evaluation-runs/:runId/consolidated')
  @RequirePermissions('ideas:read')
  consolidated(@Param('runId', ParseUUIDPipe) runId: string, @CurrentUser() user: AuthUser, @Query('sequence') sequence?: string) {
    return this.query.consolidatedForRun(runId, user, sequence ? Number(sequence) : undefined);
  }

  @Post('evaluation-runs/:runId/agents/:runAgentId/retry')
  @HttpCode(202)
  @RequirePermissions('ai:evaluate')
  retry(@Param('runId', ParseUUIDPipe) runId: string, @Param('runAgentId', ParseUUIDPipe) runAgentId: string, @CurrentUser() user: AuthUser) {
    return this.actions.retryAgent(runId, runAgentId, user);
  }
}
