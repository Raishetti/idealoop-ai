import { Body, Controller, Delete, Get, HttpCode, Module, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AuthUser, CurrentUser, RequirePermissions } from '../../common/auth';
import { IdeasModule } from '../ideas/ideas.module';
import { CommentsService, CreateCommentDto, EditCommentDto } from './comments.service';

const uuid = new ParseUUIDPipe();

@ApiTags('Comments')
@ApiBearerAuth()
@Controller()
export class CommentsController {
  constructor(private readonly comments: CommentsService) {}

  @Get('ideas/:id/comments') @RequirePermissions('ideas:read')
  list(@Param('id', uuid) id: string, @CurrentUser() u: AuthUser) { return this.comments.list(id, u); }

  @Post('ideas/:id/comments') @RequirePermissions('comments:create')
  create(@Param('id', uuid) id: string, @Body() dto: CreateCommentDto, @CurrentUser() u: AuthUser) { return this.comments.create(id, dto, u); }

  @Patch('comments/:id')
  edit(@Param('id', uuid) id: string, @Body() dto: EditCommentDto, @CurrentUser() u: AuthUser) { return this.comments.edit(id, dto, u); }

  @Delete('comments/:id') @HttpCode(204)
  remove(@Param('id', uuid) id: string, @CurrentUser() u: AuthUser) { return this.comments.remove(id, u); }
}

@Module({ imports: [IdeasModule], controllers: [CommentsController], providers: [CommentsService] })
export class CommentsModule {}
