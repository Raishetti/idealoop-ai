import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { DataSource } from 'typeorm';
import { AuthUser } from '../../common/auth';
import { Errors } from '../../common/errors';
import { NotificationsService } from '../../core/notifications.service';
import { SettingsService } from '../../core/settings.service';
import { IdeaAccessPolicy } from '../ideas/access-policy.service';
import { IdeaTransitionService } from '../ideas/transitions.service';
import { DecisionDto, ReopenDto } from './reviews.dto';

const QUEUE_SELECT = `
  SELECT i.id, i.reference_code AS "referenceCode", i.title, i.status, i.revision_count AS "revisionCount", i.needs_clarification AS "needsClarification",
         d.name AS department, u.full_name AS submitter,
         (SELECT max(h.created_at) FROM idea_status_history h WHERE h.idea_id = i.id AND h.to_status = i.status) AS "inStatusSince",
         e.overall_score::float AS "aiScore", e.score_low::float AS "aiScoreLow", e.score_high::float AS "aiScoreHigh", e.report_status AS "reportStatus",
         e.confidence AS "aiConfidence", e.advisory_summary AS "advisorySummary", e.reduced_scope AS "reducedScope",
         COALESCE((SELECT json_object_agg(x.recommendation, x.n) FROM (
             SELECT r.recommendation, count(*)::int AS n FROM idea_reviews r
             WHERE r.idea_id = i.id AND r.idea_version_number = i.current_version AND r.status = 'SUBMITTED' GROUP BY r.recommendation) x), '{}') AS "reviewerRecommendations",
         (SELECT count(*)::int FROM idea_similarities s WHERE (s.idea_a_id = i.id OR s.idea_b_id = i.id) AND s.status = 'OPEN' AND s.relationship = 'POTENTIAL_DUPLICATE') AS "openPotentialDuplicates",
         (SELECT count(*)::int FROM idea_similarities s WHERE (s.idea_a_id = i.id OR s.idea_b_id = i.id) AND s.status = 'OPEN') AS "openSimilarities",
         a.revisit_on AS "revisitOn"
  FROM ideas i JOIN departments d ON d.id = i.department_id JOIN users u ON u.id = i.submitter_id
  LEFT JOIN LATERAL (SELECT * FROM idea_evaluations ev WHERE ev.idea_id = i.id ORDER BY ev.created_at DESC, ev.aggregation_sequence DESC LIMIT 1) e ON true
  LEFT JOIN LATERAL (SELECT revisit_on FROM idea_approvals ap WHERE ap.idea_id = i.id ORDER BY ap.decided_at DESC LIMIT 1) a ON true`;

/** Committee queue and decisions (api-design §3.5, BR-CD01…CD06, BR-RV02, BR-RV04). */
@Injectable()
export class DecisionsService {
  private readonly logger = new Logger('Decisions');

  constructor(
    private readonly ds: DataSource,
    private readonly access: IdeaAccessPolicy,
    private readonly transitions: IdeaTransitionService,
    private readonly notifications: NotificationsService,
    private readonly settings: SettingsService,
  ) {}

  /**
   * Ideas awaiting a decision, parked ideas due for revisit and stale revisions. The AI advisory distribution is
   * shown for context; nothing here suggests a decision (BR-CD06).
   */
  async queue() {
    const awaiting = await this.ds.query(`${QUEUE_SELECT} WHERE i.status = 'COMMITTEE_REVIEW' ORDER BY "inStatusSince" ASC NULLS LAST`);
    const revisit = await this.ds.query(`${QUEUE_SELECT} WHERE i.status = 'PARKED' AND a.revisit_on <= current_date ORDER BY a.revisit_on ASC`);
    const stale = await this.ds.query(
      `${QUEUE_SELECT} WHERE i.status = 'NEEDS_REVISION'
         AND (SELECT max(h.created_at) FROM idea_status_history h WHERE h.idea_id = i.id AND h.to_status = 'NEEDS_REVISION') < now() - interval '30 days'
       ORDER BY "inStatusSince" ASC`,
    );
    return { awaitingDecision: awaiting, parkedDueForRevisit: revisit, staleRevisions: stale };
  }

  async history(ideaId: string, user: AuthUser) {
    await this.access.assertVisible(user, ideaId);
    return this.ds.query(
      `SELECT a.id, a.decision, a.rationale, a.conditions, a.vote_summary AS "voteSummary", a.revisit_on AS "revisitOn", a.decided_at AS "decidedAt",
              a.idea_version_number AS "ideaVersion", a.is_demo_data AS "isDemoData", json_build_object('id', u.id, 'fullName', u.full_name) AS "decidedBy",
              CASE WHEN o.id IS NULL THEN NULL ELSE json_build_object('id', o.id, 'fullName', o.full_name) END AS "implementationOwner"
       FROM idea_approvals a JOIN users u ON u.id = a.decided_by LEFT JOIN users o ON o.id = a.implementation_owner_id
       WHERE a.idea_id = $1 ORDER BY a.decided_at DESC`,
      [ideaId],
    );
  }

  async decide(ideaId: string, dto: DecisionDto, user: AuthUser) {
    const today = new Date().toISOString().slice(0, 10);
    if (dto.decision === 'PARKED') {
      if (!dto.revisitOn) throw Errors.validation('Choose a revisit date for a parked idea.', [{ field: 'revisitOn', issue: 'required for PARKED' }]);
      if (dto.revisitOn.slice(0, 10) <= today) throw Errors.validation('The revisit date must be in the future.', [{ field: 'revisitOn', issue: 'must be after today' }]);
    } else if (dto.revisitOn) throw Errors.validation('A revisit date applies only to parked ideas.', [{ field: 'revisitOn', issue: 'only for PARKED' }]);
    if (dto.implementationOwnerId && dto.decision !== 'APPROVED') throw Errors.validation('An implementation owner applies only to approved ideas.', [{ field: 'implementationOwnerId', issue: 'only for APPROVED' }]);
    if (dto.revisionRequests?.length && dto.decision !== 'NEEDS_REVISION') throw Errors.validation('Revision requests apply only to a revision decision.', [{ field: 'revisionRequests', issue: 'only for NEEDS_REVISION' }]);

    await this.ds.transaction(async (em) => {
      const [idea] = await em.query(`SELECT id, reference_code, title, status, submitter_id, current_version, revision_count FROM ideas WHERE id = $1 FOR UPDATE`, [ideaId]);
      if (!idea || !(await this.access.canSee(user, ideaId, em))) throw Errors.notFound('Idea');
      // BR-CD03: separation from one's own idea.
      const [contrib] = await em.query(`SELECT 1 FROM idea_contributors WHERE idea_id = $1 AND user_id = $2`, [ideaId, user.id]);
      if (idea.submitter_id === user.id || contrib) throw Errors.rule('SELF_REVIEW_NOT_ALLOWED', 'You submitted or co-authored this idea, so another committee member must record the decision.');
      if (idea.status !== 'COMMITTEE_REVIEW') throw Errors.conflict('IDEA_INVALID_TRANSITION', `Decisions are recorded while the idea is in committee review (it is ${idea.status}).`);
      if (dto.decision === 'NEEDS_REVISION' && idea.revision_count >= (await this.settings.get('workflow.max_revisions'))) {
        throw Errors.rule('REVISION_LIMIT_REACHED', 'The revision limit is reached. Approve, reject or park the idea.');
      }
      if (dto.implementationOwnerId) {
        const [owner] = await em.query(
          `SELECT 1 FROM users u JOIN user_roles ur ON ur.user_id = u.id JOIN roles r ON r.id = ur.role_id WHERE u.id = $1 AND u.is_active AND r.code = 'IMPLEMENTATION_OWNER'`,
          [dto.implementationOwnerId],
        );
        if (!owner) throw Errors.validation('The implementation owner must be an active user with the implementation owner role.', [{ field: 'implementationOwnerId', issue: 'not an implementation owner' }]);
      }
      await em.query(
        `INSERT INTO idea_approvals (idea_id, idea_version_number, decision, rationale, conditions, vote_summary, revisit_on, implementation_owner_id, decided_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
        [ideaId, idea.current_version, dto.decision, dto.rationale, dto.conditions ?? null, dto.voteSummary ? JSON.stringify(dto.voteSummary) : null,
          dto.revisitOn?.slice(0, 10) ?? null, dto.implementationOwnerId ?? null, user.id],
      );
      await this.transitions.apply(em, { ideaId, to: dto.decision, actor: 'COMMITTEE', userId: user.id, reason: dto.rationale, metadata: { decision: dto.decision } });
      // Open committee-stage reviews end with the decision.
      await em.query(`UPDATE idea_reviews SET status = 'EXPIRED', updated_at = now() WHERE idea_id = $1 AND status IN ('ASSIGNED','IN_PROGRESS')`, [ideaId]);
      const label = { APPROVED: 'Approved', REJECTED: 'Rejected', PARKED: 'Parked', NEEDS_REVISION: 'Revision requested' }[dto.decision];
      const parts = [`${label} by the innovation committee.`, '', dto.rationale];
      if (dto.conditions) parts.push('', `Conditions: ${dto.conditions}`);
      if (dto.revisitOn) parts.push('', `Revisit on ${dto.revisitOn.slice(0, 10)}.`);
      if (dto.revisionRequests?.length) parts.push('', 'Requested changes:', ...dto.revisionRequests.map((r) => `- ${r}`));
      await em.query(`INSERT INTO idea_comments (idea_id, author_id, body, comment_type, visibility) VALUES ($1,$2,$3,'DECISION_NOTE','PUBLIC')`, [ideaId, user.id, parts.join('\n')]);
      const reviewers: { reviewer_id: string }[] = await em.query(`SELECT DISTINCT reviewer_id FROM idea_reviews WHERE idea_id = $1 AND status = 'SUBMITTED'`, [ideaId]);
      await this.notifications.notify(em, {
        userIds: [idea.submitter_id, ...reviewers.map((r) => r.reviewer_id), dto.implementationOwnerId],
        type: dto.decision === 'NEEDS_REVISION' ? 'REVISION_REQUESTED' : 'DECISION_MADE', title: `${label}: ${idea.reference_code} ${idea.title}`,
        entityType: 'idea', entityId: ideaId, linkPath: `/ideas/${ideaId}`, excludeUserId: user.id,
      });
    });
    return { decisions: await this.history(ideaId, user) };
  }

  /** T12: a parked idea returns to committee review. */
  async reopen(ideaId: string, dto: ReopenDto, user: AuthUser) {
    await this.ds.transaction(async (em) => {
      const [idea] = await em.query(`SELECT id, reference_code, title, status, submitter_id FROM ideas WHERE id = $1`, [ideaId]);
      if (!idea || !(await this.access.canSee(user, ideaId, em))) throw Errors.notFound('Idea');
      await this.transitions.apply(em, { ideaId, to: 'COMMITTEE_REVIEW', actor: 'COMMITTEE', userId: user.id, reason: dto.reason, metadata: { reopened: true } });
      await this.notifications.notify(em, { userIds: [idea.submitter_id], type: 'STATUS_CHANGED', title: `${idea.reference_code} is back in committee review`, body: dto.reason, entityType: 'idea', entityId: ideaId, linkPath: `/ideas/${ideaId}` });
    });
    return { decisions: await this.history(ideaId, user) };
  }

  /** BR-CD04: parked ideas reappear on their revisit date; the committee is told once. */
  @Cron(CronExpression.EVERY_DAY_AT_7AM, { name: 'parked-revisit' })
  async notifyRevisits() {
    try {
      await this.ds.transaction(async (em) => {
        const due: { id: string; reference_code: string; title: string }[] = await em.query(
          `SELECT i.id, i.reference_code, i.title FROM ideas i
           JOIN LATERAL (SELECT revisit_on, decided_at FROM idea_approvals a WHERE a.idea_id = i.id ORDER BY a.decided_at DESC LIMIT 1) a ON true
           WHERE i.status = 'PARKED' AND a.revisit_on <= current_date
             AND NOT EXISTS (SELECT 1 FROM notifications n WHERE n.entity_type = 'idea_revisit' AND n.entity_id = i.id AND n.created_at > a.decided_at)`,
        );
        if (!due.length) return;
        const committee = await this.notifications.usersWithRole(em, 'COMMITTEE');
        for (const i of due) {
          await this.notifications.notify(em, { userIds: committee, type: 'STATUS_CHANGED', title: `Parked idea due for revisit: ${i.reference_code} ${i.title}`, entityType: 'idea_revisit', entityId: i.id, linkPath: `/ideas/${i.id}` });
        }
      });
    } catch (e) {
      this.logger.error(`Revisit reminders failed: ${(e as Error).message}`);
    }
  }
}
