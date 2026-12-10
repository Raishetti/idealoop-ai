import { Injectable } from '@nestjs/common';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsIn, IsOptional, IsString, IsUUID, Length } from 'class-validator';
import { DataSource, EntityManager } from 'typeorm';
import { AuthUser, hasPermission } from '../../common/auth';
import { Errors } from '../../common/errors';
import { AuditService } from '../../core/audit.service';
import { NotificationsService } from '../../core/notifications.service';
import { IdeaAccessPolicy } from '../ideas/access-policy.service';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const EDIT_WINDOW_MS = 15 * 60 * 1000;
const MENTION = /@\[([^\]]{1,100})\]\(([0-9a-f-]{36})\)/gi;

export class CreateCommentDto {
  @ApiProperty() @Transform(trim) @IsString() @Length(1, 5000) body!: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() parentId?: string;
  @ApiPropertyOptional({ enum: ['GENERAL', 'QUESTION', 'FEEDBACK'] }) @IsOptional() @IsIn(['GENERAL', 'QUESTION', 'FEEDBACK']) commentType?: string;
  @ApiPropertyOptional({ enum: ['PUBLIC', 'REVIEWERS_ONLY'] }) @IsOptional() @IsIn(['PUBLIC', 'REVIEWERS_ONLY']) visibility?: 'PUBLIC' | 'REVIEWERS_ONLY';
}

export class EditCommentDto {
  @ApiProperty() @Transform(trim) @IsString() @Length(1, 5000) body!: string;
}

/** Threaded comments with mentions and reviewers-only visibility (api-design §3.6, BR-A02, BR-A03). */
@Injectable()
export class CommentsService {
  constructor(
    private readonly ds: DataSource,
    private readonly access: IdeaAccessPolicy,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
  ) {}

  async list(ideaId: string, user: AuthUser) {
    await this.access.assertVisible(user, ideaId);
    const seesReviewerNotes = hasPermission(user, 'comments:reviewers_only');
    const rows: { id: string; parentId: string | null; deletedAt: Date | null; body: string | null; mentions: unknown }[] = await this.ds.query(
      `SELECT c.id, c.parent_id AS "parentId", c.body, c.comment_type AS "commentType", c.visibility, c.is_edited AS "isEdited", c.is_demo_data AS "isDemoData",
              c.created_at AS "createdAt", c.updated_at AS "updatedAt", c.deleted_at AS "deletedAt",
              CASE WHEN a.id IS NULL THEN NULL ELSE json_build_object('id', a.id, 'fullName', a.full_name) END AS author,
              COALESCE((SELECT json_agg(json_build_object('id', m.id, 'fullName', m.full_name)) FROM users m WHERE m.id = ANY(c.mentions)), '[]') AS mentions,
              (c.author_id = $2 AND c.deleted_at IS NULL AND c.comment_type NOT IN ('DECISION_NOTE','SYSTEM') AND c.created_at > now() - interval '15 minutes') AS "canEdit",
              ((c.author_id = $2 OR $4) AND c.deleted_at IS NULL AND c.comment_type NOT IN ('DECISION_NOTE','SYSTEM')) AS "canDelete"
       FROM idea_comments c LEFT JOIN users a ON a.id = c.author_id
       WHERE c.idea_id = $1 AND ($3 OR c.visibility = 'PUBLIC') ORDER BY c.created_at`,
      [ideaId, user.id, seesReviewerNotes, user.roles.includes('ADMIN')],
    );
    // Soft-deleted comments keep their place in the thread without their content.
    const clean = rows.map((r) => (r.deletedAt ? { ...r, body: null, mentions: [] } : r));
    const top = clean.filter((r) => !r.parentId);
    return top.map((t) => ({ ...t, replies: clean.filter((r) => r.parentId === t.id) }));
  }

  /** Mentions only of users who can see the idea (and, for reviewers-only comments, who may read them). */
  private async resolveMentions(em: EntityManager, body: string, ideaId: string, visibility: string) {
    const ids = [...new Set([...body.matchAll(MENTION)].map((m) => m[2].toLowerCase()))].slice(0, 20);
    const accepted: string[] = [];
    const rejected: string[] = [];
    for (const id of ids) {
      const ctx = await this.access.userContext(id, em);
      const ok = !!ctx && (await this.access.canSee(ctx, ideaId, em)) && (visibility === 'PUBLIC' || hasPermission(ctx, 'comments:reviewers_only'));
      (ok ? accepted : rejected).push(id);
    }
    return { accepted, rejected };
  }

  private async idea(em: EntityManager, ideaId: string, user: AuthUser) {
    const [idea] = await em.query(`SELECT id, reference_code, title, status, submitter_id FROM ideas WHERE id = $1`, [ideaId]);
    if (!idea || !(await this.access.canSee(user, ideaId, em))) throw Errors.notFound('Idea');
    return idea;
  }

  async create(ideaId: string, dto: CreateCommentDto, user: AuthUser) {
    const visibility = dto.visibility ?? 'PUBLIC';
    if (visibility === 'REVIEWERS_ONLY' && !hasPermission(user, 'comments:reviewers_only')) throw Errors.forbidden('Only reviewers, the committee and administrators can write reviewers-only comments.');
    return this.ds.transaction(async (em) => {
      const idea = await this.idea(em, ideaId, user);
      if (idea.status === 'DRAFT') throw Errors.conflict('IDEA_INVALID_TRANSITION', 'Drafts cannot be commented on.');
      let parent: { id: string; author_id: string | null; visibility: string } | undefined;
      if (dto.parentId) {
        [parent] = await em.query(`SELECT id, author_id, visibility FROM idea_comments WHERE id = $1 AND idea_id = $2 AND parent_id IS NULL AND deleted_at IS NULL`, [dto.parentId, ideaId]);
        if (!parent) throw Errors.validation('Replies go under an existing top-level comment on the same idea.', [{ field: 'parentId', issue: 'invalid parent' }]);
        if (parent.visibility === 'REVIEWERS_ONLY' && visibility === 'PUBLIC') throw Errors.validation('Replies to a reviewers-only comment must also be reviewers-only.', [{ field: 'visibility', issue: 'must match parent' }]);
      }
      const { accepted, rejected } = await this.resolveMentions(em, dto.body, ideaId, visibility);
      const [c] = await em.query(
        `INSERT INTO idea_comments (idea_id, parent_id, author_id, body, comment_type, visibility, mentions) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id, created_at AS "createdAt"`,
        [ideaId, dto.parentId ?? null, user.id, dto.body, dto.commentType ?? 'GENERAL', visibility, accepted],
      );
      const link = `/ideas/${ideaId}?tab=discussion#comment-${c.id}`;
      await this.notifications.notify(em, { userIds: accepted, type: 'MENTION', title: `${user.fullName} mentioned you on ${idea.reference_code}`, body: dto.body.slice(0, 200), entityType: 'idea', entityId: ideaId, linkPath: link, excludeUserId: user.id });
      if (parent?.author_id && !accepted.includes(parent.author_id)) {
        await this.notifications.notify(em, { userIds: [parent.author_id], type: 'COMMENT_REPLY', title: `${user.fullName} replied on ${idea.reference_code}`, body: dto.body.slice(0, 200), entityType: 'idea', entityId: ideaId, linkPath: link, excludeUserId: user.id });
      }
      return { id: c.id, createdAt: c.createdAt, mentions: accepted, droppedMentions: rejected, ...(rejected.length ? { note: 'Some people were not notified because they cannot see this idea or this comment.' } : {}) };
    });
  }

  private async own(em: EntityManager, id: string, user: AuthUser) {
    const [c] = await em.query(`SELECT id, idea_id, author_id, comment_type, visibility, created_at, deleted_at, mentions FROM idea_comments WHERE id = $1 FOR UPDATE`, [id]);
    if (!c || !(await this.access.canSee(user, c.idea_id, em))) throw Errors.notFound('Comment');
    if (c.visibility === 'REVIEWERS_ONLY' && !hasPermission(user, 'comments:reviewers_only')) throw Errors.notFound('Comment');
    if (c.deleted_at) throw Errors.conflict('COMMENT_DELETED', 'This comment was removed.');
    if (['DECISION_NOTE', 'SYSTEM'].includes(c.comment_type)) throw Errors.forbidden('Decision notes and system comments cannot be changed.');
    return c;
  }

  async edit(id: string, dto: EditCommentDto, user: AuthUser) {
    return this.ds.transaction(async (em) => {
      const c = await this.own(em, id, user);
      if (c.author_id !== user.id) throw Errors.forbidden('Only the author can edit a comment.');
      if (Date.now() - new Date(c.created_at).getTime() > EDIT_WINDOW_MS) throw Errors.rule('EDIT_WINDOW_CLOSED', 'Comments can be edited for 15 minutes after posting.');
      const { accepted, rejected } = await this.resolveMentions(em, dto.body, c.idea_id, c.visibility);
      await em.query(`UPDATE idea_comments SET body = $2, mentions = $3, is_edited = true, updated_at = now() WHERE id = $1`, [id, dto.body, accepted]);
      const fresh = accepted.filter((m) => !(c.mentions as string[]).includes(m));
      const [idea] = await em.query(`SELECT reference_code FROM ideas WHERE id = $1`, [c.idea_id]);
      await this.notifications.notify(em, { userIds: fresh, type: 'MENTION', title: `${user.fullName} mentioned you on ${idea.reference_code}`, body: dto.body.slice(0, 200), entityType: 'idea', entityId: c.idea_id, linkPath: `/ideas/${c.idea_id}?tab=discussion#comment-${id}`, excludeUserId: user.id });
      return { id, isEdited: true, mentions: accepted, droppedMentions: rejected };
    });
  }

  async remove(id: string, user: AuthUser) {
    await this.ds.transaction(async (em) => {
      const c = await this.own(em, id, user);
      const isAdmin = user.roles.includes('ADMIN');
      if (c.author_id !== user.id && !isAdmin) throw Errors.forbidden('Only the author or an administrator can remove a comment.');
      await em.query(`UPDATE idea_comments SET deleted_at = now(), updated_at = now() WHERE id = $1`, [id]);
      if (c.author_id !== user.id) await this.audit.log(em, { actorId: user.id, action: 'COMMENT_REMOVED_BY_ADMIN', entityType: 'idea', entityId: c.idea_id, after: { commentId: id } });
    });
  }
}
