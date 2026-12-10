import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AuthUser, CurrentUser, RequirePermissions } from '../../common/auth';
import { DecisionsService } from './decisions.service';
import { AssignReviewersDto, DecisionDto, DeclineDto, QueueQueryDto, ReopenDto, ReviewDraftDto, ReviewSubmitDto } from './reviews.dto';
import { ReviewsService } from './reviews.service';

const uuid = new ParseUUIDPipe();

@ApiTags('Reviews and decisions')
@ApiBearerAuth()
@Controller()
export class ReviewsController {
  constructor(
    private readonly reviews: ReviewsService,
    private readonly decisions: DecisionsService,
  ) {}

  @Get('reviews/queue') @RequirePermissions('reviews:perform')
  queue(@Query() q: QueueQueryDto, @CurrentUser() u: AuthUser) { return this.reviews.queue(q, u); }

  @Get('ideas/:id/reviews') @RequirePermissions('ideas:read')
  forIdea(@Param('id', uuid) id: string, @CurrentUser() u: AuthUser) { return this.reviews.forIdea(id, u); }

  @Post('ideas/:id/reviews/assign') @RequirePermissions('reviews:assign')
  assign(@Param('id', uuid) id: string, @Body() dto: AssignReviewersDto, @CurrentUser() u: AuthUser) { return this.reviews.assign(id, dto, u); }

  @Patch('reviews/:id') @RequirePermissions('reviews:perform')
  save(@Param('id', uuid) id: string, @Body() dto: ReviewDraftDto, @CurrentUser() u: AuthUser) { return this.reviews.saveDraft(id, dto, u); }

  @Post('reviews/:id/submit') @RequirePermissions('reviews:perform') @HttpCode(200)
  submit(@Param('id', uuid) id: string, @Body() dto: ReviewSubmitDto, @CurrentUser() u: AuthUser) { return this.reviews.submit(id, dto, u); }

  @Post('reviews/:id/decline') @HttpCode(200)
  decline(@Param('id', uuid) id: string, @Body() dto: DeclineDto, @CurrentUser() u: AuthUser) { return this.reviews.decline(id, dto, u); }

  @Get('committee/queue') @RequirePermissions('decisions:make')
  committeeQueue() { return this.decisions.queue(); }

  @Post('ideas/:id/decision') @RequirePermissions('decisions:make') @HttpCode(200)
  decide(@Param('id', uuid) id: string, @Body() dto: DecisionDto, @CurrentUser() u: AuthUser) { return this.decisions.decide(id, dto, u); }

  @Post('ideas/:id/reopen') @RequirePermissions('decisions:make') @HttpCode(200)
  reopen(@Param('id', uuid) id: string, @Body() dto: ReopenDto, @CurrentUser() u: AuthUser) { return this.decisions.reopen(id, dto, u); }

  @Get('ideas/:id/decisions') @RequirePermissions('ideas:read')
  history(@Param('id', uuid) id: string, @CurrentUser() u: AuthUser) { return this.decisions.history(id, u); }
}
