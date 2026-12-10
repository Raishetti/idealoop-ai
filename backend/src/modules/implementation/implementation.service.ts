import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { DataSource, EntityManager } from 'typeorm';
import { AuthUser, hasPermission } from '../../common/auth';
import { Errors } from '../../common/errors';
import { AuditService } from '../../core/audit.service';
import { NotificationsService } from '../../core/notifications.service';
import { paginate } from '../../core/pagination';
import { Where } from '../../core/sql';
import { IdeaAccessPolicy } from '../ideas/access-policy.service';
import { IdeaTransitionService } from '../ideas/transitions.service';
import { computeImpact, computeProgress } from './impact';
import {
  CancelProjectDto, CreateProjectDto, MeasurementDto, MetricDto, MetricUpdateDto, MilestoneDto, MilestoneUpdateDto, ProjectListQueryDto, ProjectUpdateDto, UpdateProjectDto,
} from './implementation.dto';

interface ProjectRow {
  id: string;
  idea_id: string;
  owner_id: string;
  status: 'PLANNED' | 'ACTIVE' | 'ON_HOLD' | 'COMPLETED' | 'CANCELLED';
  health: string;
  start_date: string | null;
  target_end_date: string | null;
  title: string;
}

const day = (d: string | Date | null | undefined) => (d ? (typeof d === 'string' ? d.slice(0, 10) : d.toISOString().slice(0, 10)) : null);
const today = () => new Date().toISOString().slice(0, 10);

/** Implementation projects, milestones, updates and impact metrics (api-design §3.7, BR-P01…P11). */
@Injectable()
export class ImplementationService {
  private readonly logger = new Logger('Implementation');

  constructor(
    private readonly ds: DataSource,
    private readonly access: IdeaAccessPolicy,
    private readonly transitions: IdeaTransitionService,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
  ) {}

  // ───────────── reads ─────────────
  async list(q: ProjectListQueryDto, user: AuthUser) {
    const w = new Where();
    if (!hasPermission(user, 'analytics:view') || q.mine) w.add('p.owner_id = ?', user.id);
    if (q.status) w.add('p.status = ?::project_status', q.status);
    if (q.health) w.add('p.health = ?::project_health', q.health);
    if (q.q) w.add('(p.title ILIKE ? OR i.reference_code ILIKE ? OR i.title ILIKE ?)', `%${q.q}%`, `%${q.q}%`, `%${q.q}%`);
    const [{ count }] = await this.ds.query(`SELECT count(*)::int AS count FROM implementation_projects p JOIN ideas i ON i.id = p.idea_id ${w.sql}`, w.params);
    const items = await this.ds.query(
      `SELECT p.id, p.title, p.status, p.health, p.progress_pct::float AS "progressPct", p.start_date AS "startDate", p.target_end_date AS "targetEndDate",
              p.actual_end_date AS "actualEndDate", p.budget_planned::float AS "budgetPlanned", p.budget_actual::float AS "budgetActual",
              json_build_object('id', i.id, 'referenceCode', i.reference_code, 'title', i.title, 'status', i.status) AS idea,
              json_build_object('id', o.id, 'fullName', o.full_name) AS owner,
              (SELECT count(*)::int FROM implementation_milestones m WHERE m.project_id = p.id AND m.status NOT IN ('DONE','CANCELLED') AND m.due_date < current_date) AS "overdueMilestones",
              (SELECT count(*)::int FROM impact_metrics im WHERE im.project_id = p.id) AS "metricCount",
              (SELECT bool_or(im.is_demo_data) FROM impact_metrics im WHERE im.project_id = p.id) AS "hasDemoData"
       FROM implementation_projects p JOIN ideas i ON i.id = p.idea_id JOIN users o ON o.id = p.owner_id
       ${w.sql} ORDER BY (p.status IN ('ACTIVE','PLANNED','ON_HOLD')) DESC, p.target_end_date ASC NULLS LAST LIMIT ${w.bind(q.pageSize)} OFFSET ${w.bind((q.page - 1) * q.pageSize)}`,
      w.params,
    );
    return paginate(items, count, q.page, q.pageSize);
  }

  private async project(em: Pick<EntityManager, 'query'>, id: string, lock = false): Promise<ProjectRow> {
    const [p] = await em.query(`SELECT * FROM implementation_projects WHERE id = $1 ${lock ? 'FOR UPDATE' : ''}`, [id]);
    if (!p) throw Errors.notFound('Project');
    return p;
  }

  private async visibleProject(em: EntityManager, id: string, user: AuthUser, lock = false) {
    const p = await this.project(em, id, lock);
    if (!(await this.access.canSee(user, p.idea_id, em))) throw Errors.notFound('Project');
    return p;
  }

  /** Writes need the owner (BR-P05, BR-P08), with the matching permission. */
  private static assertOwner(p: ProjectRow, user: AuthUser, perm: 'implementation:manage' | 'impact:record') {
    if (!hasPermission(user, perm) || p.owner_id !== user.id) throw Errors.forbidden('Only the implementation owner can change this project.');
  }

  private static assertOpen(p: ProjectRow) {
    if (p.status === 'COMPLETED' || p.status === 'CANCELLED') throw Errors.conflict('PROJECT_CLOSED', `The project is ${p.status.toLowerCase()}.`);
  }

  async detail(id: string, user: AuthUser) {
    const p = await this.visibleProject(this.ds.manager, id, user);
    const [head] = await this.ds.query(
      `SELECT p.id, p.title, p.objective, p.status, p.health, p.progress_pct::float AS "progressPct", p.start_date AS "startDate", p.target_end_date AS "targetEndDate",
              p.actual_end_date AS "actualEndDate", p.budget_planned::float AS "budgetPlanned", p.budget_actual::float AS "budgetActual", p.cancel_reason AS "cancelReason",
              p.created_at AS "createdAt", p.updated_at AS "updatedAt",
              json_build_object('id', i.id, 'referenceCode', i.reference_code, 'title', i.title, 'status', i.status) AS idea,
              json_build_object('id', o.id, 'fullName', o.full_name) AS owner
       FROM implementation_projects p JOIN ideas i ON i.id = p.idea_id JOIN users o ON o.id = p.owner_id WHERE p.id = $1`,
      [id],
    );
    const milestones = await this.ds.query(
      `SELECT m.id, m.title, m.description, m.due_date AS "dueDate", m.status, m.weight, m.display_order AS "displayOrder", m.completed_at AS "completedAt",
              (m.status NOT IN ('DONE','CANCELLED') AND m.due_date < current_date) AS overdue,
              CASE WHEN u.id IS NULL THEN NULL ELSE json_build_object('id', u.id, 'fullName', u.full_name) END AS owner
       FROM implementation_milestones m LEFT JOIN users u ON u.id = m.owner_id WHERE m.project_id = $1 ORDER BY m.display_order`,
      [id],
    );
    const updates = await this.updates(id, user, 30);
    const metrics = await this.metrics(id, user);
    const timeline = await this.ds.query(
      `SELECT h.from_status AS "from", h.to_status AS "to", h.reason, h.created_at AS "at", u.full_name AS "by"
       FROM idea_status_history h LEFT JOIN users u ON u.id = h.changed_by WHERE h.idea_id = $1 ORDER BY h.created_at`,
      [p.idea_id],
    );
    const isOwner = p.owner_id === user.id;
    const blockedPastDue = milestones.some((m: { status: string; overdue: boolean }) => m.status === 'BLOCKED' && m.overdue);
    return {
      ...head, milestones, updates, metrics, timeline,
      hints: blockedPastDue && head.health === 'ON_TRACK' ? ['A blocked milestone is past due. Consider marking the project at risk.'] : [],
      allowedActions: [
        ...(isOwner && hasPermission(user, 'implementation:manage') && !['COMPLETED', 'CANCELLED'].includes(p.status) ? ['edit', 'addMilestone', 'postUpdate', 'complete'] : []),
        ...(isOwner && hasPermission(user, 'impact:record') ? ['addMetric', 'recordMeasurement'] : []),
        ...(hasPermission(user, 'implementation:assign') && !['COMPLETED', 'CANCELLED'].includes(p.status) ? ['reassign', 'cancel'] : []),
      ],
    };
  }

  async updates(projectId: string, user: AuthUser, limit = 100) {
    await this.visibleProject(this.ds.manager, projectId, user);
    return this.ds.query(
      `SELECT u.id, u.update_type AS "updateType", u.body, u.health_snapshot AS "healthSnapshot", u.progress_snapshot::float AS "progressSnapshot",
              u.is_demo_data AS "isDemoData", u.created_at AS "createdAt", json_build_object('id', a.id, 'fullName', a.full_name) AS author
       FROM implementation_updates u JOIN users a ON a.id = u.author_id WHERE u.project_id = $1 ORDER BY u.created_at DESC LIMIT $2`,
      [projectId, limit],
    );
  }

  async metrics(projectId: string, user: AuthUser) {
    await this.visibleProject(this.ds.manager, projectId, user);
    const rows: Record<string, unknown>[] = await this.ds.query(
      `SELECT m.id, m.name, m.metric_type AS "metricType", m.unit, m.direction, m.aggregation, m.baseline_value::float AS "baselineValue",
              m.planned_value::float AS "plannedValue", m.target_date AS "targetDate", m.measurement_method AS "measurementMethod", m.source,
              m.source_suggestion_id AS "sourceSuggestionId", m.is_demo_data AS "isDemoData",
              COALESCE((SELECT json_agg(json_build_object('id', x.id, 'measuredOn', x.measured_on, 'actualValue', x.actual_value::float, 'notes', x.notes,
                                                          'evidenceUrl', x.evidence_url, 'isDemoData', x.is_demo_data) ORDER BY x.measured_on)
                        FROM impact_measurements x WHERE x.metric_id = m.id), '[]') AS measurements
       FROM impact_metrics m WHERE m.project_id = $1 ORDER BY m.created_at`,
      [projectId],
    );
    return rows.map((m) => ({
      ...m,
      // Planned values are commitments, shown beside realised values, never summed as results (BR-P11).
      ...computeImpact(
        { aggregation: m.aggregation as 'SUM' | 'LATEST', direction: m.direction as 'INCREASE' | 'DECREASE', baselineValue: m.baselineValue as number | null, plannedValue: m.plannedValue as number, targetDate: day(m.targetDate as string) },
        (m.measurements as { measuredOn: string; actualValue: number }[]).map((x) => ({ measuredOn: day(x.measuredOn)!, actualValue: x.actualValue })),
      ),
    }));
  }

  async measurements(metricId: string, user: AuthUser) {
    const [m] = await this.ds.query(`SELECT project_id FROM impact_metrics WHERE id = $1`, [metricId]);
    if (!m) throw Errors.notFound('Metric');
    await this.visibleProject(this.ds.manager, m.project_id, user);
    return this.ds.query(
      `SELECT x.id, x.measured_on AS "measuredOn", x.actual_value::float AS "actualValue", x.notes, x.evidence_url AS "evidenceUrl", x.is_demo_data AS "isDemoData",
              x.created_at AS "createdAt", json_build_object('id', u.id, 'fullName', u.full_name) AS "recordedBy"
       FROM impact_measurements x JOIN users u ON u.id = x.recorded_by WHERE x.metric_id = $1 ORDER BY x.measured_on DESC`,
      [metricId],
    );
  }

  // ───────────── project lifecycle ─────────────
  private async assertImplementationOwner(em: EntityManager, userId: string) {
    const [ok] = await em.query(
      `SELECT 1 FROM users u JOIN user_roles ur ON ur.user_id = u.id JOIN roles r ON r.id = ur.role_id WHERE u.id = $1 AND u.is_active AND r.code = 'IMPLEMENTATION_OWNER'`,
      [userId],
    );
    if (!ok) throw Errors.validation('The owner must be an active user with the implementation owner role.', [{ field: 'ownerId', issue: 'not an implementation owner' }]);
  }

  private async validateMetric(em: EntityManager, ideaId: string, m: MetricDto) {
    if (m.direction === 'INCREASE' && m.baselineValue != null && m.plannedValue < m.baselineValue) throw Errors.validation(`${m.name}: an increasing metric needs a planned value above the baseline.`, [{ field: 'plannedValue', issue: 'below baseline' }]);
    if (m.direction === 'DECREASE' && m.baselineValue != null && m.plannedValue > m.baselineValue) throw Errors.validation(`${m.name}: a decreasing metric needs a planned value below the baseline.`, [{ field: 'plannedValue', issue: 'above baseline' }]);
    if (m.aggregation === 'LATEST' && m.baselineValue == null) throw Errors.validation(`${m.name}: record a baseline so attainment can be measured.`, [{ field: 'baselineValue', issue: 'required for LATEST metrics' }]);
    if (!m.sourceSuggestionId) return 'MANUAL';
    // BR-I03: only an accepted success-metric suggestion of the same idea can be the source.
    const [s] = await em.query(`SELECT 1 FROM idea_suggestions WHERE id = $1 AND idea_id = $2 AND category = 'SUCCESS_METRIC' AND status IN ('ACCEPTED','APPLIED')`, [m.sourceSuggestionId, ideaId]);
    if (!s) throw Errors.validation('The source suggestion must be an accepted success-metric suggestion for this idea.', [{ field: 'sourceSuggestionId', issue: 'invalid suggestion' }]);
    return 'AI_SUGGESTED_ACCEPTED';
  }

  private async insertMetric(em: EntityManager, projectId: string, ideaId: string, m: MetricDto, userId: string) {
    const source = await this.validateMetric(em, ideaId, m);
    const [row] = await em.query(
      `INSERT INTO impact_metrics (project_id, name, metric_type, unit, direction, aggregation, baseline_value, planned_value, target_date, measurement_method, source, source_suggestion_id, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING id`,
      [projectId, m.name, m.metricType, m.unit, m.direction, m.aggregation, m.baselineValue ?? null, m.plannedValue, m.targetDate?.slice(0, 10) ?? null, m.measurementMethod, source, m.sourceSuggestionId ?? null, userId],
    );
    return row.id as string;
  }

  async create(ideaId: string, dto: CreateProjectDto, user: AuthUser) {
    if (dto.targetEndDate.slice(0, 10) < dto.startDate.slice(0, 10)) throw Errors.validation('The target end date cannot be before the start date.', [{ field: 'targetEndDate', issue: 'before startDate' }]);
    const projectId = await this.ds.transaction(async (em) => {
      const [idea] = await em.query(`SELECT id, reference_code, title, status, submitter_id FROM ideas WHERE id = $1 FOR UPDATE`, [ideaId]);
      if (!idea || !(await this.access.canSee(user, ideaId, em))) throw Errors.notFound('Idea');
      if (idea.status !== 'APPROVED') throw Errors.conflict('IDEA_INVALID_TRANSITION', 'Projects can be created only for approved ideas.');
      const [live] = await em.query(`SELECT 1 FROM implementation_projects WHERE idea_id = $1 AND status <> 'CANCELLED'`, [ideaId]);
      if (live) throw Errors.conflict('ALREADY_EXISTS', 'This idea already has a project.');
      const [approval] = await em.query(`SELECT implementation_owner_id FROM idea_approvals WHERE idea_id = $1 AND decision = 'APPROVED' ORDER BY decided_at DESC LIMIT 1`, [ideaId]);
      const ownerId = dto.ownerId ?? approval?.implementation_owner_id;
      if (!ownerId) throw Errors.validation('Choose an implementation owner.', [{ field: 'ownerId', issue: 'required (no owner was named in the approval)' }]);
      await this.assertImplementationOwner(em, ownerId);
      for (const d of dto.milestones ?? []) {
        if (d.dueDate && d.dueDate.slice(0, 10) < dto.startDate.slice(0, 10)) throw Errors.validation(`Milestone "${d.title}" is due before the project starts.`, [{ field: 'milestones.dueDate', issue: 'before startDate' }]);
      }
      // BR-P03: active only with at least one milestone and one planned metric.
      const status = dto.milestones?.length && dto.metrics?.length ? 'ACTIVE' : 'PLANNED';
      const [p] = await em.query(
        `INSERT INTO implementation_projects (idea_id, owner_id, title, objective, status, start_date, target_end_date, budget_planned, created_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
        [ideaId, ownerId, dto.title, dto.objective ?? null, status, dto.startDate.slice(0, 10), dto.targetEndDate.slice(0, 10), dto.budgetPlanned ?? null, user.id],
      );
      for (const [i, m] of (dto.milestones ?? []).entries()) {
        await em.query(
          `INSERT INTO implementation_milestones (project_id, title, description, owner_id, due_date, weight, display_order) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
          [p.id, m.title, m.description ?? null, m.ownerId ?? null, m.dueDate?.slice(0, 10) ?? null, m.weight ?? 1, i + 1],
        );
      }
      for (const m of dto.metrics ?? []) await this.insertMetric(em, p.id, ideaId, m, user.id);
      await this.transitions.apply(em, { ideaId, to: 'IN_IMPLEMENTATION', actor: 'IMPLEMENTATION', userId: user.id, metadata: { projectId: p.id } });
      await em.query(`INSERT INTO implementation_updates (project_id, author_id, update_type, body, health_snapshot, progress_snapshot) VALUES ($1,$2,'STATUS_CHANGE',$3,'ON_TRACK',0)`, [p.id, user.id, `Project created (${status.toLowerCase()}).`]);
      await this.notifications.notify(em, { userIds: [ownerId], type: 'IMPLEMENTATION_ASSIGNED', title: `You own the implementation of ${idea.reference_code} ${idea.title}`, entityType: 'project', entityId: p.id, linkPath: `/implementation/${p.id}`, excludeUserId: user.id });
      await this.notifications.notify(em, { userIds: [idea.submitter_id], type: 'STATUS_CHANGED', title: `${idea.reference_code} is now in implementation`, entityType: 'idea', entityId: ideaId, linkPath: `/ideas/${ideaId}` });
      await this.audit.log(em, { actorId: user.id, action: 'PROJECT_CREATED', entityType: 'project', entityId: p.id, after: { ideaId, ownerId, status, milestones: dto.milestones?.length ?? 0, metrics: dto.metrics?.length ?? 0 } });
      return p.id as string;
    });
    return this.detail(projectId, user);
  }

  private async recomputeProgress(em: EntityManager, projectId: string) {
    const ms: { status: string; weight: number }[] = await em.query(`SELECT status, weight FROM implementation_milestones WHERE project_id = $1`, [projectId]);
    const pct = computeProgress(ms);
    await em.query(`UPDATE implementation_projects SET progress_pct = $2, updated_at = now() WHERE id = $1`, [projectId, pct]);
    return pct;
  }

  async update(id: string, dto: UpdateProjectDto, user: AuthUser) {
    await this.ds.transaction(async (em) => {
      const p = await this.visibleProject(em, id, user, true);
      ImplementationService.assertOpen(p);
      const reassign = dto.ownerId && dto.ownerId !== p.owner_id;
      const ownFields = Object.keys(dto).filter((k) => k !== 'ownerId');
      if (reassign && !hasPermission(user, 'implementation:assign')) throw Errors.forbidden('Reassigning a project needs the implementation:assign permission.');
      if (ownFields.length) ImplementationService.assertOwner(p, user, 'implementation:manage');
      if (reassign) await this.assertImplementationOwner(em, dto.ownerId!);
      const start = dto.startDate?.slice(0, 10) ?? day(p.start_date);
      const end = dto.targetEndDate?.slice(0, 10) ?? day(p.target_end_date);
      if (start && end && end < start) throw Errors.validation('The target end date cannot be before the start date.', [{ field: 'targetEndDate', issue: 'before startDate' }]);
      if (dto.status === 'ACTIVE' && p.status !== 'ACTIVE') {
        const [{ ms, mt }] = await em.query(`SELECT (SELECT count(*) FROM implementation_milestones WHERE project_id = $1)::int AS ms, (SELECT count(*) FROM impact_metrics WHERE project_id = $1)::int AS mt`, [id]);
        if (!ms || !mt) throw Errors.rule('PROJECT_NOT_READY', 'Add at least one milestone and one planned impact metric before activating the project.');
      }
      await em.query(
        `UPDATE implementation_projects SET title = COALESCE($2, title), objective = COALESCE($3, objective), status = COALESCE($4::project_status, status),
                health = COALESCE($5::project_health, health), start_date = COALESCE($6::date, start_date), target_end_date = COALESCE($7::date, target_end_date),
                budget_planned = COALESCE($8, budget_planned), budget_actual = COALESCE($9, budget_actual), owner_id = COALESCE($10, owner_id), updated_at = now()
         WHERE id = $1`,
        [id, dto.title ?? null, dto.objective ?? null, dto.status ?? null, dto.health ?? null, dto.startDate?.slice(0, 10) ?? null, dto.targetEndDate?.slice(0, 10) ?? null,
          dto.budgetPlanned ?? null, dto.budgetActual ?? null, dto.ownerId ?? null],
      );
      const changes: string[] = [];
      if (dto.status && dto.status !== p.status) changes.push(`status ${p.status.toLowerCase()} → ${dto.status.toLowerCase()}`);
      if (dto.health && dto.health !== p.health) changes.push(`health ${p.health.toLowerCase().replace('_', ' ')} → ${dto.health.toLowerCase().replace('_', ' ')}`);
      if (reassign) changes.push('owner changed');
      if (changes.length) {
        const [{ progress_pct }] = await em.query(`SELECT progress_pct FROM implementation_projects WHERE id = $1`, [id]);
        await em.query(`INSERT INTO implementation_updates (project_id, author_id, update_type, body, health_snapshot, progress_snapshot) VALUES ($1,$2,'STATUS_CHANGE',$3,$4,$5)`, [id, user.id, `Project ${changes.join(', ')}.`, dto.health ?? p.health, progress_pct]);
      }
      if (reassign) {
        const [idea] = await em.query(`SELECT reference_code, title FROM ideas WHERE id = $1`, [p.idea_id]);
        await this.notifications.notify(em, { userIds: [dto.ownerId], type: 'IMPLEMENTATION_ASSIGNED', title: `You now own the implementation of ${idea.reference_code} ${idea.title}`, entityType: 'project', entityId: id, linkPath: `/implementation/${id}`, excludeUserId: user.id });
      }
      await this.audit.log(em, { actorId: user.id, action: 'PROJECT_UPDATED', entityType: 'project', entityId: id, before: { status: p.status, health: p.health, ownerId: p.owner_id }, after: dto });
    });
    return this.detail(id, user);
  }

  async complete(id: string, user: AuthUser) {
    await this.ds.transaction(async (em) => {
      const p = await this.visibleProject(em, id, user, true);
      ImplementationService.assertOwner(p, user, 'implementation:manage');
      ImplementationService.assertOpen(p);
      const open: { title: string }[] = await em.query(`SELECT title FROM implementation_milestones WHERE project_id = $1 AND status NOT IN ('DONE','CANCELLED')`, [id]);
      const [{ n }] = await em.query(`SELECT count(*)::int AS n FROM implementation_milestones WHERE project_id = $1 AND status = 'DONE'`, [id]);
      if (open.length) throw Errors.rule('MILESTONES_INCOMPLETE', `Finish or cancel the open milestones first: ${open.map((m) => m.title).join(', ')}.`);
      if (!n) throw Errors.rule('MILESTONES_INCOMPLETE', 'At least one milestone must be done to complete the project.');
      await em.query(`UPDATE implementation_projects SET status = 'COMPLETED', actual_end_date = current_date, progress_pct = 100, updated_at = now() WHERE id = $1`, [id]);
      await this.transitions.apply(em, { ideaId: p.idea_id, to: 'COMPLETED', actor: 'IMPLEMENTATION', userId: user.id, metadata: { projectId: id } });
      await em.query(`INSERT INTO implementation_updates (project_id, author_id, update_type, body, health_snapshot, progress_snapshot) VALUES ($1,$2,'STATUS_CHANGE','Project completed.',$3,100)`, [id, user.id, p.health]);
      const [idea] = await em.query(`SELECT reference_code, title, submitter_id FROM ideas WHERE id = $1`, [p.idea_id]);
      await this.notifications.notify(em, { userIds: [idea.submitter_id], type: 'STATUS_CHANGED', title: `${idea.reference_code} ${idea.title} has been implemented`, body: 'Impact measurements can still be recorded.', entityType: 'idea', entityId: p.idea_id, linkPath: `/ideas/${p.idea_id}` });
    });
    return this.detail(id, user);
  }

  /** T17: cancelling a project returns the idea to APPROVED so a new project can be planned. */
  async cancel(id: string, dto: CancelProjectDto, user: AuthUser) {
    await this.ds.transaction(async (em) => {
      const p = await this.visibleProject(em, id, user, true);
      if (!hasPermission(user, 'implementation:assign')) throw Errors.forbidden('Cancelling a project needs the implementation:assign permission.');
      ImplementationService.assertOpen(p);
      await em.query(`UPDATE implementation_projects SET status = 'CANCELLED', cancel_reason = $2, updated_at = now() WHERE id = $1`, [id, dto.reason]);
      await this.transitions.apply(em, { ideaId: p.idea_id, to: 'APPROVED', actor: 'IMPLEMENTATION', userId: user.id, reason: dto.reason, metadata: { projectCancelled: id } });
      await em.query(`INSERT INTO implementation_updates (project_id, author_id, update_type, body, health_snapshot) VALUES ($1,$2,'STATUS_CHANGE',$3,$4)`, [id, user.id, `Project cancelled: ${dto.reason}`, p.health]);
      const [idea] = await em.query(`SELECT reference_code, submitter_id FROM ideas WHERE id = $1`, [p.idea_id]);
      await this.notifications.notify(em, { userIds: [p.owner_id, idea.submitter_id], type: 'STATUS_CHANGED', title: `Implementation of ${idea.reference_code} was cancelled`, body: dto.reason, entityType: 'idea', entityId: p.idea_id, linkPath: `/ideas/${p.idea_id}`, excludeUserId: user.id });
    });
    return this.detail(id, user);
  }

  // ───────────── milestones ─────────────
  async addMilestone(projectId: string, dto: MilestoneDto, user: AuthUser) {
    await this.ds.transaction(async (em) => {
      const p = await this.visibleProject(em, projectId, user, true);
      ImplementationService.assertOwner(p, user, 'implementation:manage');
      ImplementationService.assertOpen(p);
      const [{ n, max }] = await em.query(`SELECT count(*)::int AS n, COALESCE(max(display_order), 0)::int AS max FROM implementation_milestones WHERE project_id = $1`, [projectId]);
      if (n >= 20) throw Errors.rule('MILESTONE_LIMIT', 'A project can have at most 20 milestones.');
      if (dto.dueDate && p.start_date && dto.dueDate.slice(0, 10) < day(p.start_date)!) throw Errors.validation('The milestone is due before the project starts.', [{ field: 'dueDate', issue: 'before project start' }]);
      await em.query(
        `INSERT INTO implementation_milestones (project_id, title, description, owner_id, due_date, weight, display_order) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
        [projectId, dto.title, dto.description ?? null, dto.ownerId ?? null, dto.dueDate?.slice(0, 10) ?? null, dto.weight ?? 1, max + 1],
      );
      await this.recomputeProgress(em, projectId);
    });
    return this.detail(projectId, user);
  }

  private async milestone(em: EntityManager, id: string, user: AuthUser) {
    const [m] = await em.query(`SELECT * FROM implementation_milestones WHERE id = $1 FOR UPDATE`, [id]);
    if (!m) throw Errors.notFound('Milestone');
    const p = await this.visibleProject(em, m.project_id, user, true);
    ImplementationService.assertOwner(p, user, 'implementation:manage');
    ImplementationService.assertOpen(p);
    return { m, p };
  }

  async updateMilestone(id: string, dto: MilestoneUpdateDto, user: AuthUser) {
    const projectId = await this.ds.transaction(async (em) => {
      const { m, p } = await this.milestone(em, id, user);
      await em.query(
        `UPDATE implementation_milestones SET title = COALESCE($2, title), description = COALESCE($3, description), due_date = COALESCE($4::date, due_date),
                weight = COALESCE($5, weight), status = COALESCE($6::milestone_status, status), owner_id = COALESCE($7, owner_id),
                completed_at = CASE WHEN $6 = 'DONE' THEN now() WHEN $6 IS NOT NULL THEN NULL ELSE completed_at END, updated_at = now() WHERE id = $1`,
        [id, dto.title ?? null, dto.description ?? null, dto.dueDate?.slice(0, 10) ?? null, dto.weight ?? null, dto.status ?? null, dto.ownerId ?? null],
      );
      const pct = await this.recomputeProgress(em, p.id);
      if (dto.status && dto.status !== m.status) {
        const label = dto.status.toLowerCase().replace('_', ' ');
        await em.query(`INSERT INTO implementation_updates (project_id, author_id, update_type, body, health_snapshot, progress_snapshot) VALUES ($1,$2,'MILESTONE',$3,$4,$5)`, [p.id, user.id, `Milestone "${dto.title ?? m.title}" is ${label}.`, p.health, pct]);
      }
      return p.id;
    });
    return this.detail(projectId, user);
  }

  async deleteMilestone(id: string, user: AuthUser) {
    const projectId = await this.ds.transaction(async (em) => {
      const { m, p } = await this.milestone(em, id, user);
      if (m.status !== 'NOT_STARTED') throw Errors.conflict('MILESTONE_STARTED', 'Only milestones that have not started can be deleted. Cancel this one instead.');
      await em.query(`DELETE FROM implementation_milestones WHERE id = $1`, [id]);
      await this.recomputeProgress(em, p.id);
      return p.id;
    });
    return this.detail(projectId, user);
  }

  // ───────────── updates ─────────────
  async postUpdate(projectId: string, dto: ProjectUpdateDto, user: AuthUser) {
    await this.ds.transaction(async (em) => {
      const p = await this.visibleProject(em, projectId, user, true);
      ImplementationService.assertOwner(p, user, 'implementation:manage');
      ImplementationService.assertOpen(p);
      if (dto.health && dto.health !== p.health) await em.query(`UPDATE implementation_projects SET health = $2, updated_at = now() WHERE id = $1`, [projectId, dto.health]);
      const [{ progress_pct }] = await em.query(`SELECT progress_pct FROM implementation_projects WHERE id = $1`, [projectId]);
      await em.query(
        `INSERT INTO implementation_updates (project_id, author_id, update_type, body, health_snapshot, progress_snapshot) VALUES ($1,$2,$3,$4,$5,$6)`,
        [projectId, user.id, dto.updateType, dto.body, dto.health ?? p.health, progress_pct],
      );
    });
    return this.updates(projectId, user, 30);
  }

  // ───────────── metrics and measurements ─────────────
  async addMetric(projectId: string, dto: MetricDto, user: AuthUser) {
    await this.ds.transaction(async (em) => {
      const p = await this.visibleProject(em, projectId, user, true);
      ImplementationService.assertOwner(p, user, 'impact:record');
      if (p.status === 'CANCELLED') throw Errors.conflict('PROJECT_CLOSED', 'The project is cancelled.');
      const [{ n }] = await em.query(`SELECT count(*)::int AS n FROM impact_metrics WHERE project_id = $1`, [projectId]);
      if (n >= 10) throw Errors.rule('METRIC_LIMIT', 'A project can have at most 10 impact metrics.');
      const id = await this.insertMetric(em, projectId, p.idea_id, dto, user.id);
      await this.audit.log(em, { actorId: user.id, action: 'IMPACT_METRIC_CREATED', entityType: 'impact_metric', entityId: id, after: dto });
    });
    return this.metrics(projectId, user);
  }

  async updateMetric(metricId: string, dto: MetricUpdateDto, user: AuthUser) {
    const projectId = await this.ds.transaction(async (em) => {
      const [m] = await em.query(`SELECT * FROM impact_metrics WHERE id = $1 FOR UPDATE`, [metricId]);
      if (!m) throw Errors.notFound('Metric');
      const p = await this.visibleProject(em, m.project_id, user, true);
      ImplementationService.assertOwner(p, user, 'impact:record');
      const plannedChanged = dto.plannedValue !== undefined && Number(dto.plannedValue) !== Number(m.planned_value);
      const baselineChanged = dto.baselineValue !== undefined && Number(dto.baselineValue) !== Number(m.baseline_value);
      if ((plannedChanged || baselineChanged) && !dto.changeReason) throw Errors.validation('Explain why the planned or baseline value changes.', [{ field: 'changeReason', issue: 'required when changing planned or baseline values' }]);
      const next = { direction: m.direction, aggregation: m.aggregation, name: dto.name ?? m.name, baselineValue: dto.baselineValue !== undefined ? dto.baselineValue : m.baseline_value === null ? null : Number(m.baseline_value), plannedValue: dto.plannedValue ?? Number(m.planned_value) } as MetricDto;
      await this.validateMetric(em, p.idea_id, { ...next, sourceSuggestionId: null } as MetricDto);
      await em.query(
        `UPDATE impact_metrics SET name = COALESCE($2, name), unit = COALESCE($3, unit), baseline_value = CASE WHEN $4::boolean THEN $5 ELSE baseline_value END,
                planned_value = COALESCE($6, planned_value), target_date = COALESCE($7::date, target_date), measurement_method = COALESCE($8, measurement_method), updated_at = now()
         WHERE id = $1`,
        [metricId, dto.name ?? null, dto.unit ?? null, dto.baselineValue !== undefined, dto.baselineValue ?? null, dto.plannedValue ?? null, dto.targetDate?.slice(0, 10) ?? null, dto.measurementMethod ?? null],
      );
      // Planned values are commitments: every change is audit-logged with its reason.
      await this.audit.log(em, {
        actorId: user.id, action: plannedChanged || baselineChanged ? 'IMPACT_METRIC_PLAN_CHANGED' : 'IMPACT_METRIC_UPDATED', entityType: 'impact_metric', entityId: metricId,
        before: { plannedValue: Number(m.planned_value), baselineValue: m.baseline_value === null ? null : Number(m.baseline_value), name: m.name }, after: dto,
      });
      return p.id;
    });
    return this.metrics(projectId, user);
  }

  async addMeasurement(metricId: string, dto: MeasurementDto, user: AuthUser) {
    const on = dto.measuredOn.slice(0, 10);
    if (on > today()) throw Errors.validation('Measurements cannot be dated in the future.', [{ field: 'measuredOn', issue: 'in the future' }]);
    await this.ds.transaction(async (em) => {
      const [m] = await em.query(`SELECT id, project_id, name FROM impact_metrics WHERE id = $1`, [metricId]);
      if (!m) throw Errors.notFound('Metric');
      const p = await this.visibleProject(em, m.project_id, user);
      ImplementationService.assertOwner(p, user, 'impact:record');
      if (p.status === 'CANCELLED') throw Errors.conflict('PROJECT_CLOSED', 'The project is cancelled.');
      if (p.start_date && on < day(p.start_date)!) throw Errors.validation('Measurements cannot be dated before the project start.', [{ field: 'measuredOn', issue: 'before project start' }]);
      const [dup] = await em.query(`SELECT 1 FROM impact_measurements WHERE metric_id = $1 AND measured_on = $2`, [metricId, on]);
      if (dup) throw Errors.conflict('ALREADY_EXISTS', 'This metric already has a measurement for that date.');
      await em.query(
        `INSERT INTO impact_measurements (metric_id, measured_on, actual_value, notes, evidence_url, recorded_by) VALUES ($1,$2,$3,$4,$5,$6)`,
        [metricId, on, dto.actualValue, dto.notes ?? null, dto.evidenceUrl ?? null, user.id],
      );
      const [idea] = await em.query(`SELECT i.id, i.reference_code, i.submitter_id FROM ideas i WHERE i.id = $1`, [p.idea_id]);
      await this.notifications.notify(em, { userIds: [idea.submitter_id], type: 'IMPACT_RECORDED', title: `New impact measurement for ${idea.reference_code}: ${m.name}`, entityType: 'project', entityId: p.id, linkPath: `/implementation/${p.id}`, excludeUserId: user.id });
    });
    return this.measurements(metricId, user);
  }

  /** Milestone reminders two days before the due date, once per milestone. */
  @Cron(CronExpression.EVERY_DAY_AT_8AM, { name: 'milestone-reminders' })
  async sendMilestoneReminders() {
    try {
      await this.ds.transaction(async (em) => {
        const due: { id: string; title: string; project_id: string; owner_id: string; milestone_owner: string | null; due_date: string }[] = await em.query(
          `SELECT m.id, m.title, m.project_id, p.owner_id, m.owner_id AS milestone_owner, m.due_date FROM implementation_milestones m JOIN implementation_projects p ON p.id = m.project_id
           WHERE p.status IN ('ACTIVE','PLANNED','ON_HOLD') AND m.status NOT IN ('DONE','CANCELLED') AND m.due_date BETWEEN current_date AND current_date + 2
             AND NOT EXISTS (SELECT 1 FROM notifications n WHERE n.type = 'MILESTONE_DUE' AND n.entity_type = 'milestone' AND n.entity_id = m.id)`,
        );
        for (const m of due) {
          await this.notifications.notify(em, { userIds: [m.owner_id, m.milestone_owner], type: 'MILESTONE_DUE', title: `Milestone due ${day(m.due_date)}: ${m.title}`, entityType: 'milestone', entityId: m.id, linkPath: `/implementation/${m.project_id}` });
        }
      });
    } catch (e) {
      this.logger.error(`Milestone reminders failed: ${(e as Error).message}`);
    }
  }
}
