import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { DataSource, EntityManager } from 'typeorm';
import { AuthUser, hasPermission } from '../../common/auth';
import { Errors } from '../../common/errors';
import { AuditService } from '../../core/audit.service';
import { NotificationsService } from '../../core/notifications.service';
import { paginate } from '../../core/pagination';
import { SettingsService } from '../../core/settings.service';
import { Where, rowsOf } from '../../core/sql';
import { IdeaAccessPolicy } from '../ideas/access-policy.service';
import { ReviewAssignmentService } from '../ideas/review-assignment.service';
import { IdeaTransitionService } from '../ideas/transitions.service';
import { AssignReviewersDto, DeclineDto, QueueQueryDto, ReviewDraftDto, ReviewSubmitDto } from './reviews.dto';

interface ReviewRow {
  id: string;
  idea_id: string;
  idea_version_number: number;
  reviewer_id: string;
  stage: 'REVIEW' | 'COMMITTEE';
  status: 'ASSIGNED' | 'IN_PROGRESS' | 'SUBMITTED' | 'DECLINED' | 'EXPIRED';
}

/** Review assignments, drafts, submission and decline (api-design §3.5, BR-V01…V09, BR-RV01…RV03). */
@Injectable()
export class ReviewsService {
  private readonly logger = new Logger('Reviews');

  constructor(
    private readonly ds: DataSource,
    private readonly access: IdeaAccessPolicy,
    private readonly transitions: IdeaTransitionService,
    private readonly assignment: ReviewAssignmentService,
    private readonly notifications: NotificationsService,
    private readonly settings: SettingsService,
    private readonly audit: AuditService,
  ) {}

  async queue(q: QueueQueryDto, user: AuthUser) {
    const w = new Where().add('r.reviewer_id = ?', user.id);
    const status = q.status ?? 'OPEN';
    if (status === 'OPEN') w.add(`r.status IN ('ASSIGNED','IN_PROGRESS')`);
    else if (status !== 'ALL') w.add('r.status = ?::review_status', status);
    if (q.stage) w.add('r.stage = ?::review_stage', q.stage);
    if (q.overdue) w.add(`r.due_at < now() AND r.status IN ('ASSIGNED','IN_PROGRESS')`);
    const [{ count }] = await this.ds.query(`SELECT count(*)::int AS count FROM idea_reviews r ${w.sql}`, w.params);
    const items = await this.ds.query(
      `SELECT r.id, r.stage, r.status, r.assigned_at AS "assignedAt", r.due_at AS "dueAt", r.submitted_at AS "submittedAt", r.recommendation,
              (r.due_at < now() AND r.status IN ('ASSIGNED','IN_PROGRESS')) AS overdue, r.idea_version_number AS "ideaVersion",
              json_build_object('id', i.id, 'referenceCode', i.reference_code, 'title', i.title, 'status', i.status, 'latestOverallScore', i.latest_overall_score,
                                'needsClarification', i.needs_clarification, 'department', d.name,
                                'reportStatus', (SELECT e.report_status FROM idea_evaluations e WHERE e.idea_id = i.id AND e.is_current)) AS idea
       FROM idea_reviews r JOIN ideas i ON i.id = r.idea_id JOIN departments d ON d.id = i.department_id
       ${w.sql} ORDER BY (r.status IN ('ASSIGNED','IN_PROGRESS')) DESC, r.due_at ASC LIMIT ${w.bind(q.pageSize)} OFFSET ${w.bind((q.page - 1) * q.pageSize)}`,
      w.params,
    );
    return paginate(items, count, q.page, q.pageSize);
  }

  /**
   * Who sees what (BR-V07, api-design §3.5): committee and assigners see everything; an assigned reviewer sees
   * their own review and, once it is submitted (or blind review is off), the other submitted reviews without
   * committee notes; the owner sees submitted feedback without committee notes.
   */
  async forIdea(ideaId: string, user: AuthUser) {
    await this.access.assertVisible(user, ideaId);
    const [idea] = await this.ds.query(`SELECT submitter_id, current_version FROM ideas WHERE id = $1`, [ideaId]);
    const rows = await this.ds.query(
      `SELECT r.id, r.idea_version_number AS "ideaVersion", r.stage, r.status, r.assigned_at AS "assignedAt", r.due_at AS "dueAt", r.submitted_at AS "submittedAt",
              r.recommendation, r.feedback, r.criterion_ratings AS "criterionRatings", r.revision_requests AS "revisionRequests", r.committee_note AS "committeeNote",
              r.decline_reason AS "declineReason", r.is_demo_data AS "isDemoData", (r.due_at < now() AND r.status IN ('ASSIGNED','IN_PROGRESS')) AS overdue,
              json_build_object('id', u.id, 'fullName', u.full_name, 'department', d.name) AS reviewer
       FROM idea_reviews r JOIN users u ON u.id = r.reviewer_id JOIN departments d ON d.id = u.department_id
       WHERE r.idea_id = $1 ORDER BY r.idea_version_number DESC, r.assigned_at`,
      [ideaId],
    );
    const full = hasPermission(user, 'decisions:make') || hasPermission(user, 'reviews:assign');
    if (full) return { visibility: 'FULL', items: rows };
    const mine = rows.filter((r: { reviewer: { id: string } }) => r.reviewer.id === user.id);
    const isOwner = idea.submitter_id === user.id;
    if (!mine.length && !isOwner) throw Errors.forbidden('Only the idea owner, its reviewers and the committee can read reviews.');
    const submittedOthers = rows
      .filter((r: { reviewer: { id: string }; status: string }) => r.reviewer.id !== user.id && r.status === 'SUBMITTED')
      .map((r: Record<string, unknown>) => ({ ...r, committeeNote: undefined, declineReason: undefined }));
    if (isOwner) return { visibility: 'OWNER', items: submittedOthers };
    const blind = await this.settings.get('review.blind');
    const ownSubmitted = mine.some((r: { status: string; ideaVersion: number }) => r.status === 'SUBMITTED' && r.ideaVersion === idea.current_version);
    if (blind && !ownSubmitted) return { visibility: 'BLIND', items: mine, hiddenCount: submittedOthers.length, note: 'Other reviews appear after you submit yours.' };
    return { visibility: 'REVIEWER', items: [...mine, ...submittedOthers] };
  }

  async assign(ideaId: string, dto: AssignReviewersDto, user: AuthUser) {
    const stage = dto.stage ?? 'REVIEW';
    if (dto.dueAt && new Date(dto.dueAt) <= new Date()) throw Errors.validation('The due date must be in the future.', [{ field: 'dueAt', issue: 'past' }]);
    const ids = [...new Set(dto.reviewerIds)];
    const assigned = await this.ds.transaction(async (em) => {
      const [idea] = await em.query(`SELECT id, reference_code, title, status, submitter_id, current_version FROM ideas WHERE id = $1 FOR UPDATE`, [ideaId]);
      if (!idea || !(await this.access.canSee(user, ideaId, em))) throw Errors.notFound('Idea');
      const allowed = stage === 'REVIEW' ? 'UNDER_REVIEW' : 'COMMITTEE_REVIEW';
      if (idea.status !== allowed) throw Errors.conflict('IDEA_INVALID_TRANSITION', `${stage === 'REVIEW' ? 'Reviewers' : 'Committee reviewers'} can be added only while the idea is ${allowed}.`);
      const role = stage === 'REVIEW' ? 'REVIEWER' : 'COMMITTEE';
      const users: { id: string; is_active: boolean; has_role: boolean; contributor: boolean }[] = await em.query(
        `SELECT u.id, u.is_active,
                EXISTS (SELECT 1 FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.user_id = u.id AND r.code = $2) AS has_role,
                EXISTS (SELECT 1 FROM idea_contributors c WHERE c.idea_id = $3 AND c.user_id = u.id) AS contributor
         FROM users u WHERE u.id = ANY($1)`,
        [ids, role, ideaId],
      );
      const problems = ids.flatMap((id) => {
        const u = users.find((x) => x.id === id);
        if (!u) return [{ field: id, issue: 'user not found' }];
        if (!u.is_active) return [{ field: id, issue: 'user is inactive' }];
        if (!u.has_role) return [{ field: id, issue: `user does not hold the ${role} role` }];
        return [];
      });
      if (problems.length) throw Errors.validation('Some users cannot review this idea.', problems);
      if (ids.includes(idea.submitter_id) || users.some((u) => u.contributor)) throw Errors.rule('SELF_REVIEW_NOT_ALLOWED', 'The submitter and co-authors cannot review their own idea.');
      const sla = await this.settings.get('review.sla_days');
      const out: string[] = [];
      for (const id of ids) {
        const res = await em.query(
          `INSERT INTO idea_reviews (idea_id, idea_version_number, reviewer_id, stage, assigned_by, due_at)
           VALUES ($1,$2,$3,$4,$5, COALESCE($6::timestamptz, now() + make_interval(days => $7::int)))
           ON CONFLICT (idea_id, reviewer_id, stage, idea_version_number) DO NOTHING RETURNING id`,
          [ideaId, idea.current_version, id, stage, user.id, dto.dueAt ?? null, sla],
        );
        if (rowsOf(res).length) out.push(id);
      }
      if (!out.length) throw Errors.conflict('ALREADY_EXISTS', 'These users are already assigned to this version of the idea.');
      await this.notifications.notify(em, {
        userIds: out, type: 'REVIEW_ASSIGNED', title: `Review assigned: ${idea.reference_code} ${idea.title}`,
        body: stage === 'COMMITTEE' ? 'Advisory review for the committee.' : undefined, entityType: 'idea', entityId: ideaId, linkPath: `/ideas/${ideaId}?tab=reviews`,
      });
      await this.audit.log(em, { actorId: user.id, action: 'REVIEWERS_ASSIGNED', entityType: 'idea', entityId: ideaId, after: { stage, reviewerIds: out } });
      return out;
    });
    return { assigned, reviews: (await this.forIdea(ideaId, user)).items };
  }

  private async loadOwn(em: EntityManager, id: string, user: AuthUser): Promise<ReviewRow & { idea_status: string; current_version: number; submitter_id: string }> {
    const [r] = await em.query(
      `SELECT r.*, i.status AS idea_status, i.current_version, i.submitter_id FROM idea_reviews r JOIN ideas i ON i.id = r.idea_id WHERE r.id = $1 FOR UPDATE OF r`,
      [id],
    );
    // Someone else's review is reported as missing rather than forbidden, so ids cannot be probed.
    if (!r || r.reviewer_id !== user.id) throw Errors.notFound('Review');
    return r;
  }

  private static assertOpen(r: ReviewRow & { idea_status: string; current_version: number }) {
    if (r.status === 'SUBMITTED') throw Errors.conflict('REVIEW_ALREADY_SUBMITTED', 'This review has already been submitted.');
    if (r.status === 'DECLINED' || r.status === 'EXPIRED') throw Errors.conflict('REVIEW_CLOSED', 'This review is no longer open.');
    const expected = r.stage === 'REVIEW' ? 'UNDER_REVIEW' : 'COMMITTEE_REVIEW';
    if (r.idea_status !== expected || r.idea_version_number !== r.current_version) throw Errors.conflict('REVIEW_CLOSED', 'The idea has moved on since this review was assigned.');
  }

  private async checkRatings(ratings: ReviewDraftDto['criterionRatings']) {
    if (!ratings?.length) return;
    const codes = ratings.map((r) => r.code);
    if (new Set(codes).size !== codes.length) throw Errors.validation('Rate each criterion once.', [{ field: 'criterionRatings', issue: 'duplicate code' }]);
    const active: { code: string }[] = await this.ds.query(`SELECT code FROM evaluation_criteria WHERE is_active AND code = ANY($1)`, [codes]);
    const bad = codes.filter((c) => !active.some((a) => a.code === c));
    if (bad.length) throw Errors.validation(`Unknown criteria: ${bad.join(', ')}.`, bad.map((b) => ({ field: 'criterionRatings', issue: b })));
  }

  async saveDraft(id: string, dto: ReviewDraftDto, user: AuthUser) {
    await this.checkRatings(dto.criterionRatings);
    await this.ds.transaction(async (em) => {
      const r = await this.loadOwn(em, id, user);
      ReviewsService.assertOpen(r);
      await em.query(
        `UPDATE idea_reviews SET status = 'IN_PROGRESS', recommendation = COALESCE($2::recommendation, recommendation), feedback = COALESCE($3, feedback),
                criterion_ratings = COALESCE($4::jsonb, criterion_ratings), revision_requests = COALESCE($5::jsonb, revision_requests),
                committee_note = COALESCE($6, committee_note), updated_at = now() WHERE id = $1`,
        [id, dto.recommendation ?? null, dto.feedback ?? null, dto.criterionRatings ? JSON.stringify(dto.criterionRatings) : null,
          dto.revisionRequests ? JSON.stringify(dto.revisionRequests) : null, dto.committeeNote ?? null],
      );
    });
    return this.one(id);
  }

  private async one(id: string) {
    const [r] = await this.ds.query(
      `SELECT r.id, r.idea_id AS "ideaId", r.idea_version_number AS "ideaVersion", r.stage, r.status, r.due_at AS "dueAt", r.submitted_at AS "submittedAt",
              r.recommendation, r.feedback, r.criterion_ratings AS "criterionRatings", r.revision_requests AS "revisionRequests", r.committee_note AS "committeeNote"
       FROM idea_reviews r WHERE r.id = $1`,
      [id],
    );
    return r;
  }

  async submit(id: string, dto: ReviewSubmitDto, user: AuthUser) {
    if (dto.recommendation === 'NEEDS_REVISION' && !dto.revisionRequests?.length) {
      throw Errors.validation('List at least one specific change when you ask for a revision.', [{ field: 'revisionRequests', issue: 'required for NEEDS_REVISION' }]);
    }
    await this.checkRatings(dto.criterionRatings);
    const outcome = await this.ds.transaction(async (em) => {
      const r = await this.loadOwn(em, id, user);
      if (r.submitter_id === user.id) throw Errors.rule('SELF_REVIEW_NOT_ALLOWED', 'You cannot review your own idea.');
      ReviewsService.assertOpen(r);
      await em.query(
        `UPDATE idea_reviews SET status = 'SUBMITTED', recommendation = $2, feedback = $3, criterion_ratings = $4, revision_requests = $5, committee_note = $6,
                submitted_at = now(), updated_at = now() WHERE id = $1`,
        [id, dto.recommendation, dto.feedback, dto.criterionRatings ? JSON.stringify(dto.criterionRatings) : null,
          JSON.stringify(dto.recommendation === 'NEEDS_REVISION' ? dto.revisionRequests : []), dto.committeeNote ?? null],
      );
      await this.audit.log(em, { actorId: user.id, action: 'REVIEW_SUBMITTED', entityType: 'idea', entityId: r.idea_id, after: { reviewId: id, recommendation: dto.recommendation, stage: r.stage } });
      if (r.stage === 'REVIEW') return this.completeReviewStage(em, r.idea_id, user.id);
      return { transitioned: null };
    });
    return { review: await this.one(id), ...outcome };
  }

  /** BR-V08: after the last required review, move to NEEDS_REVISION or COMMITTEE_REVIEW. */
  private async completeReviewStage(em: EntityManager, ideaId: string, actorId: string) {
    const [idea] = await em.query(`SELECT id, reference_code, title, submitter_id, current_version, revision_count FROM ideas WHERE id = $1`, [ideaId]);
    const reviews: { status: string; recommendation: string | null; revision_requests: string[]; reviewer: string }[] = await em.query(
      `SELECT r.status, r.recommendation, r.revision_requests, u.full_name AS reviewer FROM idea_reviews r JOIN users u ON u.id = r.reviewer_id
       WHERE r.idea_id = $1 AND r.idea_version_number = $2 AND r.stage = 'REVIEW' AND r.status NOT IN ('DECLINED','EXPIRED')`,
      [ideaId, idea.current_version],
    );
    const required = await this.settings.get('review.required_reviewers');
    const submitted = reviews.filter((r) => r.status === 'SUBMITTED');
    const open = reviews.filter((r) => r.status !== 'SUBMITTED');
    if (open.length || submitted.length < required) return { transitioned: null, waitingFor: Math.max(open.length, required - submitted.length) };
    const wantsRevision = submitted.filter((r) => r.recommendation === 'NEEDS_REVISION');
    const limit = await this.settings.get('workflow.max_revisions');
    if (wantsRevision.length && idea.revision_count < limit) {
      await this.transitions.apply(em, { ideaId, to: 'NEEDS_REVISION', actor: 'SYSTEM', userId: actorId, metadata: { reason: 'reviewer requested revision' } });
      // BR-RV03: collate requests into one system comment for the owner.
      const lines = wantsRevision.flatMap((r) => r.revision_requests.map((q) => `- ${q}`));
      await em.query(
        `INSERT INTO idea_comments (idea_id, author_id, body, comment_type, visibility) VALUES ($1, NULL, $2, 'SYSTEM', 'PUBLIC')`,
        [ideaId, `Reviewers asked for these changes before the idea goes to the committee:\n${lines.join('\n')}`],
      );
      await this.notifications.notify(em, {
        userIds: [idea.submitter_id], type: 'REVISION_REQUESTED', title: `Revision requested: ${idea.reference_code} ${idea.title}`,
        body: `${lines.length} change${lines.length === 1 ? '' : 's'} requested. Revision ${idea.revision_count + 1} of ${limit}.`, entityType: 'idea', entityId: ideaId, linkPath: `/ideas/${ideaId}?tab=reviews`,
      });
      return { transitioned: 'NEEDS_REVISION' };
    }
    await this.transitions.apply(em, {
      ideaId, to: 'COMMITTEE_REVIEW', actor: 'SYSTEM', userId: actorId,
      metadata: wantsRevision.length ? { revisionLimitReached: true } : {},
    });
    const committee = await this.notifications.usersWithRole(em, 'COMMITTEE');
    await this.notifications.notify(em, {
      userIds: committee, type: 'STATUS_CHANGED', title: `Ready for decision: ${idea.reference_code} ${idea.title}`,
      body: wantsRevision.length ? 'Reviewers asked for changes but the revision limit is reached, so the committee decides.' : undefined,
      entityType: 'idea', entityId: ideaId, linkPath: `/ideas/${ideaId}`, excludeUserId: idea.submitter_id,
    });
    await this.notifications.notify(em, { userIds: [idea.submitter_id], type: 'STATUS_CHANGED', title: `${idea.reference_code} moved to committee review`, entityType: 'idea', entityId: ideaId, linkPath: `/ideas/${ideaId}` });
    return { transitioned: 'COMMITTEE_REVIEW', revisionLimitReached: wantsRevision.length > 0 };
  }

  async decline(id: string, dto: DeclineDto, user: AuthUser) {
    const result = await this.ds.transaction(async (em) => {
      const r = await this.loadOwn(em, id, user);
      ReviewsService.assertOpen(r);
      await em.query(`UPDATE idea_reviews SET status = 'DECLINED', decline_reason = $2, updated_at = now() WHERE id = $1`, [id, dto.reason]);
      await this.audit.log(em, { actorId: user.id, action: 'REVIEW_DECLINED', entityType: 'idea', entityId: r.idea_id, after: { reviewId: id, reason: dto.reason } });
      if (r.stage !== 'REVIEW') return { reassignedTo: 0 };
      // BR-V05: the next eligible reviewer is assigned automatically.
      const next = await this.assignment.assignForReview(em, r.idea_id, { excludeUserIds: [user.id] });
      if (!next.length) {
        const [idea] = await em.query(`SELECT reference_code, title FROM ideas WHERE id = $1`, [r.idea_id]);
        await this.notifications.notify(em, {
          userIds: await this.notifications.usersWithRole(em, 'COMMITTEE'), type: 'REVIEW_ASSIGNED',
          title: `No reviewer available for ${idea.reference_code} ${idea.title}`, body: 'A reviewer declined and nobody else is eligible. Assign a reviewer manually.',
          entityType: 'idea', entityId: r.idea_id, linkPath: `/ideas/${r.idea_id}?tab=reviews`,
        });
      }
      // The decline may have been the last open review.
      const moved = await this.completeReviewStage(em, r.idea_id, user.id);
      return { reassignedTo: next.length, ...moved };
    });
    return result;
  }

  /** BR-V04: reminder 24 h before the deadline, once per review. */
  @Cron(CronExpression.EVERY_HOUR, { name: 'review-reminders' })
  async sendDueReminders() {
    try {
      await this.ds.transaction(async (em) => {
        const due: { id: string; reviewer_id: string; idea_id: string; reference_code: string; title: string; due_at: Date }[] = await em.query(
          `SELECT r.id, r.reviewer_id, r.idea_id, i.reference_code, i.title, r.due_at FROM idea_reviews r JOIN ideas i ON i.id = r.idea_id
           WHERE r.status IN ('ASSIGNED','IN_PROGRESS') AND r.due_at BETWEEN now() AND now() + interval '24 hours'
             AND NOT EXISTS (SELECT 1 FROM notifications n WHERE n.type = 'REVIEW_DUE_SOON' AND n.entity_type = 'review' AND n.entity_id = r.id)`,
        );
        for (const r of due) {
          await this.notifications.notify(em, {
            userIds: [r.reviewer_id], type: 'REVIEW_DUE_SOON', title: `Review due within 24 hours: ${r.reference_code} ${r.title}`,
            entityType: 'review', entityId: r.id, linkPath: `/ideas/${r.idea_id}?tab=reviews`,
          });
        }
      });
    } catch (e) {
      this.logger.error(`Review reminders failed: ${(e as Error).message}`);
    }
  }
}
