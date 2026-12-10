import { Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { DataSource, EntityManager } from 'typeorm';
import { AuthUser, hasPermission } from '../../common/auth';
import { Errors } from '../../common/errors';
import { AuditService } from '../../core/audit.service';
import { NotificationsService } from '../../core/notifications.service';
import { SettingsService } from '../../core/settings.service';
import { paginate, sortClause } from '../../core/pagination';
import { Where, rowsOf } from '../../core/sql';
import { IdeaAccessPolicy } from './access-policy.service';
import { CreateIdeaDto, CreateLinkDto, IdeaListQueryDto, MergeDto, UpdateIdeaDto } from './ideas.dto';
import { ReviewAssignmentService } from './review-assignment.service';
import { IdeaTransitionService } from './transitions.service';
import { EDITABLE_STATUSES, IdeaStatus } from './workflow';

export const IDEA_SUBMITTED = 'idea.submitted';
export interface IdeaSubmittedEvent {
  ideaId: string;
  versionNumber: number;
  trigger: 'SUBMISSION' | 'RESUBMISSION';
  userId: string;
}

const LIST_SELECT = `
  SELECT i.id, i.reference_code AS "referenceCode", i.title, i.status, i.source,
         i.latest_overall_score AS "latestOverallScore", i.needs_clarification AS "needsClarification",
         i.submitted_at AS "submittedAt", i.updated_at AS "updatedAt", i.revision_count AS "revisionCount",
         json_build_object('id', d.id, 'code', d.code, 'name', d.name) AS department,
         json_build_object('id', u.id, 'fullName', u.full_name) AS submitter,
         (SELECT report_status FROM idea_evaluations e WHERE e.idea_id = i.id AND e.is_current) AS "reportStatus",
         COALESCE((SELECT json_agg(json_build_object('code', c.code, 'name', c.name, 'primary', a.is_primary) ORDER BY a.is_primary DESC)
                   FROM idea_category_assignments a JOIN idea_categories c ON c.id = a.category_id WHERE a.idea_id = i.id AND a.is_active), '[]') AS categories
  FROM ideas i JOIN departments d ON d.id = i.department_id JOIN users u ON u.id = i.submitter_id`;

@Injectable()
export class IdeasService {
  constructor(
    private readonly ds: DataSource,
    private readonly access: IdeaAccessPolicy,
    private readonly transitions: IdeaTransitionService,
    private readonly assignment: ReviewAssignmentService,
    private readonly notifications: NotificationsService,
    private readonly settings: SettingsService,
    private readonly audit: AuditService,
    private readonly events: EventEmitter2,
  ) {}

  // ───────────── reads ─────────────
  async list(q: IdeaListQueryDto, user: AuthUser) {
    const w = new Where();
    await this.access.applyFilter(w, user);
    if (q.scope === 'mine') w.add('(i.submitter_id = ? OR EXISTS (SELECT 1 FROM idea_contributors c WHERE c.idea_id = i.id AND c.user_id = ?))', user.id, user.id);
    if (q.status?.length) w.add('i.status = ANY(?::idea_status[])', q.status);
    if (q.departmentId?.length) w.add('i.department_id = ANY(?::uuid[])', q.departmentId);
    if (q.minScore !== undefined) w.add('i.latest_overall_score >= ?', q.minScore);
    if (q.maxScore !== undefined) w.add('i.latest_overall_score <= ?', q.maxScore);
    if (q.needsClarification !== undefined) w.add('i.needs_clarification = ?', q.needsClarification);
    if (q.categoryId) w.add('EXISTS (SELECT 1 FROM idea_category_assignments a WHERE a.idea_id = i.id AND a.is_active AND a.category_id = ?)', q.categoryId);
    if (q.q) w.add(`(to_tsvector('english', i.title || ' ' || i.description) @@ plainto_tsquery('english', ?) OR i.reference_code ILIKE ?)`, q.q, `%${q.q}%`);
    const order = sortClause(
      q.sort,
      { submittedAt: 'i.submitted_at', latestOverallScore: 'i.latest_overall_score', title: 'i.title', updatedAt: 'i.updated_at', referenceCode: 'i.reference_code' },
      'i.updated_at DESC',
    );
    const [{ count }] = await this.ds.query(`SELECT count(*)::int AS count FROM ideas i ${w.sql}`, w.params);
    const items = await this.ds.query(
      `${LIST_SELECT} ${w.sql} ORDER BY ${order}, i.id LIMIT ${w.bind(q.pageSize)} OFFSET ${w.bind((q.page - 1) * q.pageSize)}`,
      w.params,
    );
    return paginate(items, count, q.page, q.pageSize);
  }

  async getRow(id: string, em: EntityManager = this.ds.manager) {
    const [row] = await em.query(`SELECT * FROM ideas WHERE id = $1`, [id]);
    if (!row) throw Errors.notFound('Idea');
    return row;
  }

  async detail(id: string, user: AuthUser) {
    await this.access.assertVisible(user, id);
    const [idea] = await this.ds.query(
      `SELECT i.id, i.reference_code AS "referenceCode", i.title, i.description, i.problem_statement AS "problemStatement",
              i.proposed_solution AS "proposedSolution", i.expected_impact AS "expectedImpact", i.target_users AS "targetUsers",
              i.estimated_effort AS "estimatedEffort", i.status, i.source, i.current_version AS "currentVersion",
              i.revision_count AS "revisionCount", i.row_version AS "rowVersion", i.latest_overall_score AS "latestOverallScore",
              i.needs_clarification AS "needsClarification", i.suggested_category_ids AS "categoryHints",
              i.submitted_at AS "submittedAt", i.decided_at AS "decidedAt", i.created_at AS "createdAt", i.updated_at AS "updatedAt",
              i.merged_into_id AS "mergedIntoId",
              json_build_object('id', d.id, 'code', d.code, 'name', d.name) AS department,
              json_build_object('id', u.id, 'fullName', u.full_name) AS submitter,
              COALESCE((SELECT array_agg(tag ORDER BY tag) FROM idea_tags t WHERE t.idea_id = i.id), '{}') AS tags
       FROM ideas i JOIN departments d ON d.id = i.department_id JOIN users u ON u.id = i.submitter_id WHERE i.id = $1`,
      [id],
    );
    const [evaluation] = await this.ds.query(
      `SELECT id, overall_score AS "overallScore", score_low AS "scoreLow", score_high AS "scoreHigh", confidence,
              report_status AS "reportStatus", clarity_status AS "clarityStatus", method, created_at AS "createdAt"
       FROM idea_evaluations WHERE idea_id = $1 AND is_current`,
      [id],
    );
    const categories = await this.ds.query(
      `SELECT c.id, c.code, c.name, a.is_primary AS primary, a.confidence, a.source, a.rationale
       FROM idea_category_assignments a JOIN idea_categories c ON c.id = a.category_id
       WHERE a.idea_id = $1 AND a.is_active ORDER BY a.is_primary DESC, a.confidence DESC NULLS LAST`,
      [id],
    );
    const [counts] = await this.ds.query(
      `SELECT (SELECT count(*)::int FROM idea_similarities s WHERE (s.idea_a_id = $1 OR s.idea_b_id = $1) AND s.status = 'OPEN') AS "openSimilarities",
              (SELECT count(*)::int FROM idea_suggestions s WHERE s.idea_id = $1 AND s.status = 'PROPOSED') AS "proposedSuggestions",
              (SELECT count(*)::int FROM idea_comments c WHERE c.idea_id = $1 AND c.deleted_at IS NULL) AS comments`,
      [id],
    );
    const reviewers = await this.ds.query(
      `SELECT r.id, r.stage, r.status, r.due_at AS "dueAt", r.idea_version_number AS "versionNumber",
              json_build_object('id', u.id, 'fullName', u.full_name) AS reviewer
       FROM idea_reviews r JOIN users u ON u.id = r.reviewer_id
       WHERE r.idea_id = $1 AND r.idea_version_number = (SELECT current_version FROM ideas WHERE id = $1) AND r.status NOT IN ('DECLINED','EXPIRED')`,
      [id],
    );
    const [project] = await this.ds.query(
      `SELECT p.id, p.status, p.health, p.progress_pct AS "progressPct", json_build_object('id', u.id, 'fullName', u.full_name) AS owner
       FROM implementation_projects p JOIN users u ON u.id = p.owner_id WHERE p.idea_id = $1 AND p.status <> 'CANCELLED'`,
      [id],
    );
    const [aiJob] = await this.ds.query(
      `SELECT id, status, steps, created_at AS "createdAt", finished_at AS "finishedAt" FROM ai_jobs WHERE idea_id = $1 ORDER BY created_at DESC LIMIT 1`,
      [id],
    );
    const [linked] = await this.ds.query(`SELECT count(*)::int AS n FROM idea_links WHERE source_idea_id = $1 OR target_idea_id = $1`, [id]);
    return {
      ...idea,
      currentEvaluation: evaluation ?? null,
      categories,
      counts: { ...counts, links: linked.n },
      reviewers,
      project: project ?? null,
      aiJob: aiJob ?? null,
      allowedActions: await this.allowedActions(idea, user, project),
    };
  }

  /** What the caller may do now (navigation-flow §6: the UI renders only these). */
  async allowedActions(idea: { id: string; status: IdeaStatus; submitter: { id: string } }, user: AuthUser, project?: { status: string }) {
    const isOwner = idea.submitter.id === user.id;
    const s = idea.status;
    const a: string[] = [];
    const preDecision = ['AI_EVALUATED', 'UNDER_REVIEW', 'NEEDS_REVISION', 'COMMITTEE_REVIEW'].includes(s);
    if (isOwner) {
      if (EDITABLE_STATUSES.includes(s)) a.push('edit', 'submit');
      if (s === 'DRAFT') a.push('delete');
      if (s === 'AI_EVALUATED') a.push('sendToReview', 'applySuggestions');
      if (s === 'NEEDS_REVISION') a.push('applySuggestions');
      if (['AI_EVALUATED', 'UNDER_REVIEW', 'NEEDS_REVISION'].includes(s)) a.push('withdraw');
    }
    if (s !== 'DRAFT' && hasPermission(user, 'comments:create')) a.push('comment');
    if (s !== 'DRAFT' && hasPermission(user, 'ideas:link')) a.push('link');
    const assigned = await this.access.isAssignedReviewer(user.id, idea.id);
    const unrestrictedAi = hasPermission(user, 'ideas:read_all');
    if (preDecision && hasPermission(user, 'ai:evaluate') && (unrestrictedAi || assigned)) a.push('rerunEvaluation', 'retryAgent');
    if (preDecision && hasPermission(user, 'ai:classify') && (unrestrictedAi || assigned)) a.push('changeCategories');
    if (s === 'UNDER_REVIEW' && assigned && hasPermission(user, 'reviews:perform')) a.push('review');
    if (['UNDER_REVIEW', 'COMMITTEE_REVIEW'].includes(s) && hasPermission(user, 'reviews:assign')) a.push('assignReviewers');
    if (hasPermission(user, 'decisions:make') && !isOwner) {
      if (s === 'COMMITTEE_REVIEW') a.push('decide');
      if (s === 'PARKED') a.push('reopen');
    }
    if (hasPermission(user, 'ideas:merge') && ['AI_EVALUATED', 'UNDER_REVIEW', 'NEEDS_REVISION', 'COMMITTEE_REVIEW', 'PARKED'].includes(s)) a.push('merge');
    if (s === 'APPROVED' && hasPermission(user, 'implementation:assign') && !project) a.push('createProject');
    return a;
  }

  // ───────────── writes ─────────────
  private async assertDepartment(em: EntityManager, id: string) {
    const [d] = await em.query(`SELECT is_active FROM departments WHERE id = $1`, [id]);
    if (!d?.is_active) throw Errors.validation('Choose an active department.', [{ field: 'departmentId', issue: 'inactive or missing' }]);
  }

  private async setTags(em: EntityManager, ideaId: string, tags?: string[]) {
    if (!tags) return;
    await em.query(`DELETE FROM idea_tags WHERE idea_id = $1`, [ideaId]);
    for (const t of [...new Set(tags.map((x) => x.toLowerCase()))]) await em.query(`INSERT INTO idea_tags (idea_id, tag) VALUES ($1,$2)`, [ideaId, t]);
  }

  async create(dto: CreateIdeaDto, user: AuthUser) {
    const id = await this.ds.transaction(async (em) => {
      const departmentId = dto.departmentId ?? user.departmentId;
      await this.assertDepartment(em, departmentId);
      const [{ code }] = await em.query(`SELECT 'IDEA-' || lpad(nextval('idea_reference_seq')::text, 3, '0') AS code`);
      const [row] = await em.query(
        `INSERT INTO ideas (reference_code, title, description, problem_statement, proposed_solution, expected_impact, target_users,
                            estimated_effort, department_id, submitter_id, suggested_category_ids)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id`,
        [code, dto.title, dto.description ?? '', dto.problemStatement ?? null, dto.proposedSolution ?? null, dto.expectedImpact ?? null,
          dto.targetUsers ?? null, dto.estimatedEffort ?? null, departmentId, user.id, dto.categoryHints ?? []],
      );
      await em.query(`INSERT INTO idea_contributors (idea_id, user_id, contribution_type) VALUES ($1,$2,'SUBMITTER')`, [row.id, user.id]);
      await em.query(`INSERT INTO idea_status_history (idea_id, from_status, to_status, changed_by) VALUES ($1, NULL, 'DRAFT', $2)`, [row.id, user.id]);
      await this.setTags(em, row.id, dto.tags);
      await this.audit.log(em, { actorId: user.id, action: 'idea.created', entityType: 'idea', entityId: row.id, after: { title: dto.title } });
      return row.id as string;
    });
    return this.detail(id, user);
  }

  async update(id: string, dto: UpdateIdeaDto, user: AuthUser) {
    await this.ds.transaction(async (em) => {
      const idea = await this.getRow(id, em);
      if (idea.submitter_id !== user.id) {
        if (await this.access.canSee(user, id, em)) throw Errors.forbidden('Only the submitter can edit this idea.');
        throw Errors.notFound('Idea');
      }
      if (!EDITABLE_STATUSES.includes(idea.status)) throw Errors.conflict('IDEA_NOT_EDITABLE', `Ideas in ${idea.status} cannot be edited.`);
      if (dto.departmentId) await this.assertDepartment(em, dto.departmentId);
      const res = await em.query(
        `UPDATE ideas SET title = COALESCE($3, title), description = COALESCE($4, description), problem_statement = COALESCE($5, problem_statement),
            proposed_solution = COALESCE($6, proposed_solution), expected_impact = COALESCE($7, expected_impact), target_users = COALESCE($8, target_users),
            estimated_effort = COALESCE($9, estimated_effort), department_id = COALESCE($10, department_id),
            suggested_category_ids = COALESCE($11, suggested_category_ids), row_version = row_version + 1, updated_at = now()
         WHERE id = $1 AND row_version = $2 RETURNING id`,
        [id, dto.rowVersion, dto.title ?? null, dto.description ?? null, dto.problemStatement ?? null, dto.proposedSolution ?? null,
          dto.expectedImpact ?? null, dto.targetUsers ?? null, dto.estimatedEffort ?? null, dto.departmentId ?? null, dto.categoryHints ?? null],
      );
      if (!rowsOf(res).length) throw Errors.conflict('CONCURRENT_MODIFICATION', 'This idea changed since you opened it. Reload to see the latest version.');
      await this.setTags(em, id, dto.tags);
      await this.audit.log(em, { actorId: user.id, action: 'idea.updated', entityType: 'idea', entityId: id, after: { ...dto } });
    });
    return this.detail(id, user);
  }

  async deleteDraft(id: string, user: AuthUser) {
    await this.ds.transaction(async (em) => {
      const idea = await this.getRow(id, em);
      if (idea.submitter_id !== user.id) throw Errors.notFound('Idea');
      if (idea.status !== 'DRAFT') throw Errors.conflict('IDEA_NOT_DRAFT', 'Only drafts can be deleted. Withdraw submitted ideas instead.');
      await em.query(`DELETE FROM ideas WHERE id = $1`, [id]);
      await this.audit.log(em, { actorId: user.id, action: 'idea.draft_deleted', entityType: 'idea', entityId: id });
    });
  }

  /** T1 / T3 / T7: snapshot a version, move to SUBMITTED and queue the AI pipeline (BR-S05, BR-E01). */
  async submit(id: string, user: AuthUser, changeSummary?: string) {
    const event = await this.ds.transaction(async (em) => {
      const idea = await this.getRow(id, em);
      if (idea.submitter_id !== user.id) throw Errors.notFound('Idea');
      if (!idea.expected_impact?.trim() || (idea.description ?? '').length < 20) {
        throw Errors.rule('IDEA_INCOMPLETE', 'Add a description (at least 20 characters) and the expected impact before submitting.', [
          ...(!idea.expected_impact?.trim() ? [{ field: 'expectedImpact', issue: 'required' }] : []),
          ...((idea.description ?? '').length < 20 ? [{ field: 'description', issue: 'at least 20 characters' }] : []),
        ]);
      }
      const isRevision = idea.status === 'NEEDS_REVISION';
      if (isRevision && idea.revision_count >= (await this.settings.get('workflow.max_revisions'))) {
        throw Errors.rule('REVISION_LIMIT_REACHED', 'The revision limit is reached; the committee will decide.');
      }
      const version = idea.current_version + 1;
      await this.transitions.apply(em, {
        ideaId: id,
        to: 'SUBMITTED',
        actor: 'OWNER',
        userId: user.id,
        metadata: { version },
        set: `current_version = $4, submitted_at = COALESCE(submitted_at, now())${isRevision ? ', revision_count = revision_count + 1' : ''}`,
        setParams: [version],
      });
      await em.query(
        `INSERT INTO idea_versions (idea_id, version_number, title, description, problem_statement, proposed_solution, expected_impact, target_users, change_summary, created_by)
         SELECT id, $2, title, description, problem_statement, proposed_solution, expected_impact, target_users, $3, $4 FROM ideas WHERE id = $1`,
        [id, version, changeSummary ?? null, user.id],
      );
      const [job] = await em.query(
        `INSERT INTO ai_jobs (idea_id, idea_version_number, job_type, triggered_by) VALUES ($1,$2,'FULL_PIPELINE',$3) RETURNING id, status`,
        [id, version, user.id],
      );
      return { job, payload: { ideaId: id, versionNumber: version, trigger: version === 1 ? 'SUBMISSION' : 'RESUBMISSION', userId: user.id } as IdeaSubmittedEvent };
    });
    await this.events.emitAsync(IDEA_SUBMITTED, event.payload);
    const idea = await this.getRow(id);
    return {
      idea: { id, referenceCode: idea.reference_code, status: idea.status, currentVersion: idea.current_version },
      aiJob: { id: event.job.id, status: event.job.status, statusUrl: `/api/v1/ideas/${id}/ai-status` },
    };
  }

  /** T4: owner sends an evaluated idea to review; reviewers are auto-assigned (BR-V01, BR-V03). */
  async sendToReview(id: string, user: AuthUser) {
    await this.ds.transaction(async (em) => {
      const idea = await this.getRow(id, em);
      if (idea.submitter_id !== user.id) throw Errors.notFound('Idea');
      await this.transitions.apply(em, { ideaId: id, to: 'UNDER_REVIEW', actor: 'OWNER', userId: user.id });
      if (await this.settings.get('review.auto_assign')) await this.assignment.assignForReview(em, id);
    });
    return this.detail(id, user);
  }

  /** T16 */
  async withdraw(id: string, reason: string, user: AuthUser) {
    await this.ds.transaction(async (em) => {
      const idea = await this.getRow(id, em);
      if (idea.submitter_id !== user.id) throw Errors.notFound('Idea');
      await this.transitions.apply(em, { ideaId: id, to: 'WITHDRAWN', actor: 'OWNER', userId: user.id, reason });
      const reviewers = await em.query(
        `UPDATE idea_reviews SET status = 'DECLINED', decline_reason = 'Idea withdrawn', updated_at = now()
         WHERE idea_id = $1 AND status IN ('ASSIGNED','IN_PROGRESS') RETURNING reviewer_id`,
        [id],
      );
      await this.notifications.notify(em, {
        userIds: rowsOf(reviewers).map((r: { reviewer_id: string }) => r.reviewer_id),
        type: 'STATUS_CHANGED',
        title: `${idea.reference_code} was withdrawn by its submitter`,
        entityType: 'idea',
        entityId: id,
        linkPath: `/ideas/${id}`,
      });
    });
    return this.detail(id, user);
  }

  async versions(id: string, user: AuthUser) {
    await this.access.assertVisible(user, id);
    return this.ds.query(
      `SELECT v.version_number AS "versionNumber", v.title, v.change_summary AS "changeSummary", v.created_at AS "createdAt",
              (SELECT overall_score FROM idea_evaluations e WHERE e.idea_id = v.idea_id AND e.idea_version_number = v.version_number
               ORDER BY e.created_at DESC LIMIT 1) AS "overallScore"
       FROM idea_versions v WHERE v.idea_id = $1 ORDER BY v.version_number DESC`,
      [id],
    );
  }

  async version(id: string, n: number, user: AuthUser) {
    await this.access.assertVisible(user, id);
    const [v] = await this.ds.query(
      `SELECT version_number AS "versionNumber", title, description, problem_statement AS "problemStatement", proposed_solution AS "proposedSolution",
              expected_impact AS "expectedImpact", target_users AS "targetUsers", change_summary AS "changeSummary", created_at AS "createdAt"
       FROM idea_versions WHERE idea_id = $1 AND version_number = $2`,
      [id, n],
    );
    if (!v) throw Errors.notFound('Version');
    return v;
  }

  async history(id: string, user: AuthUser) {
    await this.access.assertVisible(user, id);
    return this.ds.query(
      `SELECT h.id, h.from_status AS "fromStatus", h.to_status AS "toStatus", h.reason, h.metadata, h.created_at AS "createdAt",
              CASE WHEN u.id IS NULL THEN NULL ELSE json_build_object('id', u.id, 'fullName', u.full_name) END AS "changedBy"
       FROM idea_status_history h LEFT JOIN users u ON u.id = h.changed_by WHERE h.idea_id = $1 ORDER BY h.created_at, h.id`,
      [id],
    );
  }

  // ───────────── links and merge ─────────────
  async links(id: string, user: AuthUser) {
    await this.access.assertVisible(user, id);
    const rows = await this.ds.query(
      `SELECT l.id, l.link_type AS "linkType", l.note, l.created_at AS "createdAt", l.source_idea_id = $1 AS outgoing,
              o.id AS "otherId", o.reference_code AS "otherCode", o.title AS "otherTitle", o.status AS "otherStatus"
       FROM idea_links l JOIN ideas o ON o.id = CASE WHEN l.source_idea_id = $1 THEN l.target_idea_id ELSE l.source_idea_id END
       WHERE l.source_idea_id = $1 OR l.target_idea_id = $1 ORDER BY l.created_at`,
      [id],
    );
    const out = [];
    for (const r of rows) {
      const visible = await this.access.canSee(user, r.otherId);
      out.push({
        id: r.id, linkType: r.linkType, note: visible ? r.note : null, createdAt: r.createdAt, direction: r.outgoing ? 'OUTGOING' : 'INCOMING',
        otherIdea: { id: r.otherId, referenceCode: r.otherCode, title: visible || (await this.settings.get('ideas.restricted_preview_show_title')) ? r.otherTitle : null, status: r.otherStatus, restricted: !visible },
      });
    }
    return out;
  }

  async createLink(id: string, dto: CreateLinkDto, user: AuthUser) {
    if (id === dto.targetIdeaId) throw Errors.validation('An idea cannot be linked to itself.');
    await this.access.assertVisible(user, id);
    await this.access.assertVisible(user, dto.targetIdeaId);
    return this.ds.transaction(async (em) => {
      const [link] = await em.query(
        `INSERT INTO idea_links (source_idea_id, target_idea_id, link_type, similarity_id, note, created_by) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
        [id, dto.targetIdeaId, dto.linkType, dto.similarityId ?? null, dto.note ?? null, user.id],
      );
      if (dto.similarityId) {
        await em.query(
          `UPDATE idea_similarities SET status = 'LINKED', resolved_by = $2, resolved_at = now(), updated_at = now()
           WHERE id = $1 AND status = 'OPEN' AND $3 IN (idea_a_id, idea_b_id) AND $4 IN (idea_a_id, idea_b_id)`,
          [dto.similarityId, user.id, id, dto.targetIdeaId],
        );
      }
      const owners = await em.query(`SELECT submitter_id, reference_code FROM ideas WHERE id = ANY($1)`, [[id, dto.targetIdeaId]]);
      await this.notifications.notify(em, {
        userIds: owners.map((o: { submitter_id: string }) => o.submitter_id),
        excludeUserId: user.id,
        type: 'STATUS_CHANGED',
        title: `Ideas linked: ${owners.map((o: { reference_code: string }) => o.reference_code).join(' ↔ ')}`,
        entityType: 'idea',
        entityId: id,
        linkPath: `/ideas/${id}?tab=similar`,
      });
      await this.audit.log(em, { actorId: user.id, action: 'idea.linked', entityType: 'idea', entityId: id, after: dto });
      return { id: link.id };
    });
  }

  async deleteLink(id: string, linkId: string, user: AuthUser) {
    await this.ds.transaction(async (em) => {
      const [l] = await em.query(`SELECT * FROM idea_links WHERE id = $1 AND (source_idea_id = $2 OR target_idea_id = $2)`, [linkId, id]);
      if (!l) throw Errors.notFound('Link');
      if (l.link_type === 'MERGED_INTO') throw Errors.rule('LINK_PERMANENT', 'Merge links cannot be removed.');
      if (l.created_by !== user.id && !hasPermission(user, 'ideas:merge')) throw Errors.forbidden();
      await em.query(`DELETE FROM idea_links WHERE id = $1`, [linkId]);
      await this.audit.log(em, { actorId: user.id, action: 'idea.link_removed', entityType: 'idea', entityId: id, before: l });
    });
  }

  /** T15: merge this idea into the target, preserving contributor credit (database-design §6 rule 4). */
  async mergeInto(id: string, dto: MergeDto, user: AuthUser) {
    if (id === dto.targetIdeaId) throw Errors.rule('MERGE_NOT_ALLOWED', 'An idea cannot be merged into itself.');
    await this.ds.transaction(async (em) => {
      const source = await this.getRow(id, em);
      const target = await this.getRow(dto.targetIdeaId, em);
      const late = ['APPROVED', 'IN_IMPLEMENTATION', 'COMPLETED', 'REJECTED', 'MERGED', 'WITHDRAWN', 'DRAFT'];
      if (late.includes(source.status) || late.includes(target.status)) {
        throw Errors.rule('MERGE_NOT_ALLOWED', 'Only ideas that are still open (evaluated, in review or parked) can be merged.');
      }
      await this.transitions.apply(em, {
        ideaId: id, to: 'MERGED', actor: 'MERGER', userId: user.id, reason: dto.reason, metadata: { targetIdeaId: target.id },
        set: 'merged_into_id = $4',
        setParams: [target.id],
      });
      await em.query(`INSERT INTO idea_links (source_idea_id, target_idea_id, link_type, similarity_id, note, created_by) VALUES ($1,$2,'MERGED_INTO',$3,$4,$5)`, [
        id, target.id, dto.similarityId ?? null, dto.reason, user.id,
      ]);
      await em.query(
        `INSERT INTO idea_contributors (idea_id, user_id, contribution_type, source_idea_id)
         SELECT $2, c.user_id, 'MERGED_FROM', $1 FROM idea_contributors c WHERE c.idea_id = $1 AND c.contribution_type IN ('SUBMITTER','CO_AUTHOR')
         ON CONFLICT DO NOTHING`,
        [id, target.id],
      );
      await em.query(
        `UPDATE idea_similarities SET status = 'MERGED', resolved_by = $3, resolved_at = now(), updated_at = now()
         WHERE (idea_a_id = LEAST($1::uuid, $2::uuid) AND idea_b_id = GREATEST($1::uuid, $2::uuid))`,
        [id, target.id, user.id],
      );
      await em.query(`UPDATE idea_reviews SET status = 'EXPIRED', updated_at = now() WHERE idea_id = $1 AND status IN ('ASSIGNED','IN_PROGRESS')`, [id]);
      await this.notifications.notify(em, {
        userIds: [source.submitter_id, target.submitter_id],
        excludeUserId: user.id,
        type: 'STATUS_CHANGED',
        title: `${source.reference_code} was merged into ${target.reference_code}`,
        body: dto.reason,
        entityType: 'idea',
        entityId: target.id,
        linkPath: `/ideas/${target.id}`,
      });
    });
    return this.detail(dto.targetIdeaId, user);
  }
}
