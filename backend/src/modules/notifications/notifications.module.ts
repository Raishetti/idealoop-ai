import { Controller, Get, HttpCode, Injectable, Module, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsOptional } from 'class-validator';
import { DataSource } from 'typeorm';
import { AuthUser, CurrentUser } from '../../common/auth';
import { Errors } from '../../common/errors';
import { ListQueryDto, paginate } from '../../core/pagination';
import { rowsOf } from '../../core/sql';

class NotificationQueryDto extends ListQueryDto {
  @ApiPropertyOptional() @IsOptional() @Transform(({ value }) => value === 'true' || value === true) @IsBoolean() unreadOnly?: boolean;
}

/** In-app notifications, always scoped to the caller (api-design §3.9). */
@Injectable()
export class NotificationsQueryService {
  constructor(private readonly ds: DataSource) {}

  async list(q: NotificationQueryDto, user: AuthUser) {
    const unread = q.unreadOnly ? 'AND read_at IS NULL' : '';
    const [{ count }] = await this.ds.query(`SELECT count(*)::int AS count FROM notifications WHERE user_id = $1 ${unread}`, [user.id]);
    const items = await this.ds.query(
      `SELECT id, type, title, body, entity_type AS "entityType", entity_id AS "entityId", link_path AS "linkPath", read_at AS "readAt", created_at AS "createdAt"
       FROM notifications WHERE user_id = $1 ${unread} ORDER BY created_at DESC LIMIT $2 OFFSET $3`,
      [user.id, q.pageSize, (q.page - 1) * q.pageSize],
    );
    return paginate(items, count, q.page, q.pageSize);
  }

  async unreadCount(user: AuthUser) {
    const [{ count }] = await this.ds.query(`SELECT count(*)::int AS count FROM notifications WHERE user_id = $1 AND read_at IS NULL`, [user.id]);
    return { count };
  }

  async markRead(id: string, user: AuthUser) {
    const res = rowsOf(await this.ds.query(`UPDATE notifications SET read_at = COALESCE(read_at, now()) WHERE id = $1 AND user_id = $2 RETURNING id`, [id, user.id]));
    if (!res.length) throw Errors.notFound('Notification');
    return { id, read: true };
  }

  async markAll(user: AuthUser) {
    const res = rowsOf(await this.ds.query(`UPDATE notifications SET read_at = now() WHERE user_id = $1 AND read_at IS NULL RETURNING id`, [user.id]));
    return { updated: res.length };
  }
}

@ApiTags('Notifications')
@ApiBearerAuth()
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly svc: NotificationsQueryService) {}

  @Get()
  list(@Query() q: NotificationQueryDto, @CurrentUser() u: AuthUser) { return this.svc.list(q, u); }

  @Get('unread-count')
  unread(@CurrentUser() u: AuthUser) { return this.svc.unreadCount(u); }

  @Patch(':id/read')
  read(@Param('id', new ParseUUIDPipe()) id: string, @CurrentUser() u: AuthUser) { return this.svc.markRead(id, u); }

  @Post('read-all') @HttpCode(200)
  readAll(@CurrentUser() u: AuthUser) { return this.svc.markAll(u); }
}

@Module({ controllers: [NotificationsController], providers: [NotificationsQueryService] })
export class NotificationsModule {}
