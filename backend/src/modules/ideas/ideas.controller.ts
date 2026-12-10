import { Body, Controller, Delete, Get, HttpCode, Param, ParseIntPipe, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiAcceptedResponse, ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { AuthUser, CurrentUser, RequirePermissions } from '../../common/auth';
import { CreateIdeaDto, CreateLinkDto, IdeaListQueryDto, MergeDto, ReasonDto, SubmitIdeaDto, UpdateIdeaDto } from './ideas.dto';
import { IdeasService } from './ideas.service';

@ApiTags('Ideas')
@ApiBearerAuth()
@Controller('ideas')
export class IdeasController {
  constructor(private readonly ideas: IdeasService) {}

  @Get()
  @RequirePermissions('ideas:read')
  @ApiOperation({ summary: 'List ideas visible to the caller' })
  list(@Query() q: IdeaListQueryDto, @CurrentUser() user: AuthUser) {
    return this.ideas.list(q, user);
  }

  @Post()
  @RequirePermissions('ideas:create')
  @Throttle({ default: { limit: 10, ttl: 3_600_000 } })
  @ApiOperation({ summary: 'Create a draft' })
  create(@Body() dto: CreateIdeaDto, @CurrentUser() user: AuthUser) {
    return this.ideas.create(dto, user);
  }

  @Get(':id([0-9a-fA-F-]{36})')
  @RequirePermissions('ideas:read')
  detail(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.ideas.detail(id, user);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Edit content (owner; DRAFT, AI_EVALUATED, NEEDS_REVISION; requires rowVersion)' })
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateIdeaDto, @CurrentUser() user: AuthUser) {
    return this.ideas.update(id, dto, user);
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    await this.ideas.deleteDraft(id, user);
  }

  @Post(':id/submit')
  @HttpCode(202)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiAcceptedResponse({ description: 'Idea submitted; AI pipeline queued' })
  submit(@Param('id', ParseUUIDPipe) id: string, @Body() dto: SubmitIdeaDto, @CurrentUser() user: AuthUser) {
    return this.ideas.submit(id, user, dto.changeSummary);
  }

  @Post(':id/send-to-review')
  @HttpCode(200)
  sendToReview(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.ideas.sendToReview(id, user);
  }

  @Post(':id/withdraw')
  @HttpCode(200)
  withdraw(@Param('id', ParseUUIDPipe) id: string, @Body() dto: ReasonDto, @CurrentUser() user: AuthUser) {
    return this.ideas.withdraw(id, dto.reason, user);
  }

  @Get(':id/versions')
  @RequirePermissions('ideas:read')
  versions(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.ideas.versions(id, user);
  }

  @Get(':id/versions/:n')
  @RequirePermissions('ideas:read')
  version(@Param('id', ParseUUIDPipe) id: string, @Param('n', ParseIntPipe) n: number, @CurrentUser() user: AuthUser) {
    return this.ideas.version(id, n, user);
  }

  @Get(':id/history')
  @RequirePermissions('ideas:read')
  history(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.ideas.history(id, user);
  }

  @Get(':id/links')
  @RequirePermissions('ideas:read')
  links(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.ideas.links(id, user);
  }

  @Post(':id/links')
  @RequirePermissions('ideas:link')
  createLink(@Param('id', ParseUUIDPipe) id: string, @Body() dto: CreateLinkDto, @CurrentUser() user: AuthUser) {
    return this.ideas.createLink(id, dto, user);
  }

  @Delete(':id/links/:linkId')
  @HttpCode(204)
  async deleteLink(@Param('id', ParseUUIDPipe) id: string, @Param('linkId', ParseUUIDPipe) linkId: string, @CurrentUser() user: AuthUser) {
    await this.ideas.deleteLink(id, linkId, user);
  }

  @Post(':id/merge-into')
  @HttpCode(200)
  @RequirePermissions('ideas:merge')
  merge(@Param('id', ParseUUIDPipe) id: string, @Body() dto: MergeDto, @CurrentUser() user: AuthUser) {
    return this.ideas.mergeInto(id, dto, user);
  }
}
