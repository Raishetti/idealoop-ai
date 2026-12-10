import { Injectable } from '@nestjs/common';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsArray, IsDateString, IsIn, IsOptional, IsUUID } from 'class-validator';
import { DataSource } from 'typeorm';
import { AuthUser, hasPermission } from '../../common/auth';
import { Errors } from '../../common/errors';
import { withMeta } from '../../common/http';
import { Where } from '../../core/sql';
import { ImpactResult, computeImpact } from '../implementation/impact';

export class AnalyticsQueryDto {
  @ApiPropertyOptional() @IsOptional() @IsDateString() from?: string;
  @ApiPropertyOptional() @IsOptional() @IsDateString() to?: string;
  @ApiPropertyOptional({ type: [String] }) @IsOptional() @Transform(({ value }) => (Array.isArray(value) ? value : value ? [value] : undefined)) @IsArray() @IsUUID('all', { each: true }) departmentId?: string[];
}

export class TrendQueryDto extends AnalyticsQueryDto {
  @ApiPropertyOptional({ enum: ['week', 'month'], default: 'week' }) @IsOptional() @IsIn(['week', 'month']) interval?: 'week' | 'month';
}

export class ExportQueryDto extends AnalyticsQueryDto {
  @ApiPropertyOptional({ enum: ['ideas', 'impact'] }) @IsIn(['ideas', 'impact']) type!: 'ideas' | 'impact';
}

/** Approval rate (api-design §3.8): defined once, reused everywhere. */
export const APPROVED_STATUSES = ['APPROVED', 'IN_IMPLEMENTATION', 'COMPLETED'];
export const DECIDED_STATUSES = [...APPROVED_STATUSES, 'REJECTED', 'PARKED'];

/** Latest evaluation per idea whose score came from AI agents; heuristic estimates are excluded from averages. */
const SCORED = `
  SELECT DISTINCT ON (e.idea_id) e.idea_id, e.overall_score::float AS score, e.id AS evaluation_id
  FROM idea_evaluations e WHERE e.report_status IN ('COMPLETE','PARTIAL') AND e.overall_score IS NOT NULL
  ORDER BY e.idea_id, e.created_at DESC, e.aggregation_sequence DESC`;

interface MetricRow extends ImpactResult {
  id: string; name: string; metricType: string; unit: string; direction: string; aggregation: string; baselineValue: number | null; plannedValue: number;
  targetDate: string | null; isDemoData: boolean; projectId: string; projectTitle: string; projectStatus: string; ideaReference: string; ideaTitle: string;
}

const csvCell = (v: unknown) => {
  if (v === null || v === undefined) return '';
  let s = v instanceof Date ? v.toISOString() : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; // spreadsheet formula injection guard
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

@Injectable()
export class AnalyticsService {
  constructor(private readonly ds: DataSource) {}

  private filters(q: AnalyticsQueryDto, alias = 'i') {
    const w = new Where().add(`${alias}.status <> 'DRAFT'`);
    if (q.from) w.add(`${alias}.submitted_at >= ?`, q.from);
    if (q.to) w.add(`${alias}.submitted_at <= ?`, q.to);
    if (q.departmentId?.length) w.add(`${alias}.department_id = ANY(?::uuid[])`, q.departmentId);
    if (q.from && q.to && q.from > q.to) throw Errors.validation('"from" must be before "to".', [{ field: 'from', issue: 'after to' }]);
    return w;
  }

  /** True when any figure in scope comes from the fictional sample dataset or seeded demo records. */
  private async includesDemo(q: AnalyticsQueryDto) {
    const w = this.filters(q);
    const [r] = await this.ds.query(
      `SELECT EXISTS (SELECT 1 FROM ideas i ${w.sql} AND (i.source = 'SAMPLE_DATASET'
                OR EXISTS (SELECT 1 FROM implementation_projects p JOIN impact_metrics m ON m.project_id = p.id WHERE p.idea_id = i.id AND m.is_demo_data)
                OR EXISTS (SELECT 1 FROM idea_comments c WHERE c.idea_id = i.id AND c.is_demo_data))) AS demo`,
      w.params,
    );
    return r.demo as boolean;
  }

  private async wrap<T>(q: AnalyticsQueryDto, data: T) {
    return withMeta(data, { generatedAt: new Date().toISOString(), filters: { from: q.from ?? null, to: q.to ?? null, departmentId: q.departmentId ?? [] }, includesDemoData: await this.includesDemo(q) });
  }

  async summary(q: AnalyticsQueryDto) {
    const w = this.filters(q);
    const p = w.params.length;
    const [r] = await this.ds.query(
      `WITH scored AS (${SCORED})
       SELECT count(*)::int AS submissions,
              count(*) FILTER (WHERE i.status = ANY($${p + 1}::idea_status[]))::int AS approved,
              count(*) FILTER (WHERE i.status = ANY($${p + 2}::idea_status[]))::int AS decided,
              count(*) FILTER (WHERE i.status IN ('UNDER_REVIEW','COMMITTEE_REVIEW'))::int AS "underReview",
              count(*) FILTER (WHERE i.status = 'IN_IMPLEMENTATION')::int AS "inImplementation",
              count(*) FILTER (WHERE i.status = 'COMPLETED')::int AS completed,
              round(avg(s.score)::numeric, 1)::float AS "averageScore", count(s.score)::int AS "scoredIdeas"
       FROM ideas i LEFT JOIN scored s ON s.idea_id = i.id ${w.sql}`,
      [...w.params, APPROVED_STATUSES, DECIDED_STATUSES],
    );
    return this.wrap(q, {
      ...r,
      approvalRate: r.decided ? Math.round((r.approved / r.decided) * 1000) / 10 : null,
      definitions: {
        approvalRate: 'Approved, in implementation or completed ÷ every idea with a final decision (including rejected and parked).',
        averageScore: 'Average of the latest AI-agent score per idea. Heuristic estimates are excluded.',
      },
    });
  }

  async submissionTrend(q: TrendQueryDto) {
    const interval = q.interval ?? 'week';
    const w = this.filters(q);
    const p = w.params.length;
    const rows = await this.ds.query(
      `WITH subs AS (SELECT date_trunc('${interval}', i.submitted_at) AS bucket, count(*)::int AS n FROM ideas i ${w.sql} GROUP BY 1),
            decs AS (SELECT date_trunc('${interval}', a.decided_at) AS bucket, count(*)::int AS n FROM idea_approvals a JOIN ideas i ON i.id = a.idea_id ${w.sql}
                     AND a.decision IN ('APPROVED','REJECTED','PARKED') GROUP BY 1),
            span AS (SELECT COALESCE($${p + 1}::timestamptz, (SELECT min(bucket) FROM subs), now()) AS lo, COALESCE($${p + 2}::timestamptz, now()) AS hi)
       SELECT to_char(g, 'YYYY-MM-DD') AS period, COALESCE(s.n, 0) AS submissions, COALESCE(d.n, 0) AS decisions
       FROM span, generate_series(date_trunc('${interval}', span.lo), date_trunc('${interval}', span.hi), interval '1 ${interval}') g
       LEFT JOIN subs s ON s.bucket = g LEFT JOIN decs d ON d.bucket = g ORDER BY g`,
      [...w.params, q.from ?? null, q.to ?? null],
    );
    return this.wrap(q, { interval, series: rows });
  }

  async statusDistribution(q: AnalyticsQueryDto) {
    const w = this.filters(q);
    const rows = await this.ds.query(`SELECT i.status, count(*)::int AS count FROM ideas i ${w.sql} GROUP BY i.status ORDER BY count DESC`, w.params);
    return this.wrap(q, rows);
  }

  async departmentDistribution(q: AnalyticsQueryDto) {
    const w = this.filters(q);
    const p = w.params.length;
    const rows = await this.ds.query(
      `WITH scored AS (${SCORED})
       SELECT d.id, d.code, d.name, count(*)::int AS submissions,
              count(*) FILTER (WHERE i.status = ANY($${p + 1}::idea_status[]))::int AS approvals,
              count(*) FILTER (WHERE i.status = ANY($${p + 2}::idea_status[]))::int AS decided,
              round(avg(s.score)::numeric, 1)::float AS "averageScore"
       FROM ideas i JOIN departments d ON d.id = i.department_id LEFT JOIN scored s ON s.idea_id = i.id ${w.sql}
       GROUP BY d.id, d.code, d.name ORDER BY submissions DESC`,
      [...w.params, APPROVED_STATUSES, DECIDED_STATUSES],
    );
    return this.wrap(q, rows.map((r: { approvals: number; decided: number }) => ({ ...r, approvalRate: r.decided ? Math.round((r.approvals / r.decided) * 1000) / 10 : null })));
  }

  async scoreDistribution(q: AnalyticsQueryDto) {
    const w = this.filters(q);
    const buckets = await this.ds.query(
      `WITH scored AS (${SCORED})
       SELECT LEAST(floor(s.score / 10) * 10, 90)::int AS bucket, count(*)::int AS count
       FROM ideas i JOIN scored s ON s.idea_id = i.id ${w.sql} GROUP BY 1 ORDER BY 1`,
      w.params,
    );
    const histogram = Array.from({ length: 10 }, (_, k) => ({ range: `${k * 10}–${k * 10 + (k === 9 ? 10 : 9)}`, count: buckets.find((b: { bucket: number }) => b.bucket === k * 10)?.count ?? 0 }));
    const criteria = await this.ds.query(
      `WITH scored AS (${SCORED})
       SELECT c.criterion_code AS code, ec.name, round(avg(c.rating)::numeric, 2)::float AS "averageRating", round(avg(c.score)::numeric, 1)::float AS "averageScore", count(*)::int AS ideas
       FROM ideas i JOIN scored s ON s.idea_id = i.id JOIN evaluation_criterion_scores c ON c.evaluation_id = s.evaluation_id AND c.is_covered
       JOIN evaluation_criteria ec ON ec.code = c.criterion_code ${w.sql} GROUP BY c.criterion_code, ec.name, ec.display_order ORDER BY ec.display_order`,
      w.params,
    );
    return this.wrap(q, { histogram, criteria, note: 'Latest AI-agent evaluations only; heuristic estimates are excluded.' });
  }

  async implementationProgress(q: AnalyticsQueryDto) {
    const w = this.filters(q);
    const [totals] = await this.ds.query(
      `SELECT count(*)::int AS projects, round(avg(p.progress_pct) FILTER (WHERE p.status <> 'CANCELLED')::numeric, 1)::float AS "averageProgress"
       FROM implementation_projects p JOIN ideas i ON i.id = p.idea_id ${w.sql}`,
      w.params,
    );
    const byStatus = await this.ds.query(`SELECT p.status, count(*)::int AS count FROM implementation_projects p JOIN ideas i ON i.id = p.idea_id ${w.sql} GROUP BY p.status`, w.params);
    const byHealth = await this.ds.query(`SELECT p.health, count(*)::int AS count FROM implementation_projects p JOIN ideas i ON i.id = p.idea_id ${w.sql} AND p.status IN ('ACTIVE','PLANNED','ON_HOLD') GROUP BY p.health`, w.params);
    const overdue = await this.ds.query(
      `SELECT m.id, m.title, m.due_date AS "dueDate", m.status, p.id AS "projectId", p.title AS "projectTitle", i.reference_code AS "ideaReference"
       FROM implementation_milestones m JOIN implementation_projects p ON p.id = m.project_id JOIN ideas i ON i.id = p.idea_id
       ${w.sql} AND p.status IN ('ACTIVE','PLANNED','ON_HOLD') AND m.status NOT IN ('DONE','CANCELLED') AND m.due_date < current_date ORDER BY m.due_date`,
      w.params,
    );
    return this.wrap(q, { projects: totals.projects, averageProgress: totals.averageProgress, byStatus, byHealth, overdueMilestones: overdue });
  }

  private async metricRows(q: AnalyticsQueryDto): Promise<MetricRow[]> {
    const w = this.filters(q);
    const rows: Record<string, unknown>[] = await this.ds.query(
      `SELECT m.id, m.name, m.metric_type AS "metricType", m.unit, m.direction, m.aggregation, m.baseline_value::float AS "baselineValue", m.planned_value::float AS "plannedValue",
              m.target_date AS "targetDate", m.is_demo_data AS "isDemoData", p.id AS "projectId", p.title AS "projectTitle", p.status AS "projectStatus",
              i.reference_code AS "ideaReference", i.title AS "ideaTitle",
              COALESCE((SELECT json_agg(json_build_object('measuredOn', x.measured_on, 'actualValue', x.actual_value::float)) FROM impact_measurements x WHERE x.metric_id = m.id), '[]') AS measurements
       FROM impact_metrics m JOIN implementation_projects p ON p.id = m.project_id JOIN ideas i ON i.id = p.idea_id ${w.sql} AND p.status <> 'CANCELLED'
       ORDER BY i.reference_code, m.created_at`,
      w.params,
    );
    const iso = (d: unknown) => (d ? (d instanceof Date ? d.toISOString() : String(d)).slice(0, 10) : null);
    return rows.map((r) => {
      const { measurements, ...rest } = r;
      return {
        ...(rest as unknown as MetricRow),
        targetDate: iso(r.targetDate),
        ...computeImpact(
          { aggregation: r.aggregation as 'SUM' | 'LATEST', direction: r.direction as 'INCREASE' | 'DECREASE', baselineValue: r.baselineValue as number | null, plannedValue: r.plannedValue as number, targetDate: iso(r.targetDate) },
          (measurements as { measuredOn: string; actualValue: number }[]).map((x) => ({ measuredOn: iso(x.measuredOn)!, actualValue: x.actualValue })),
        ),
      };
    });
  }

  /** Planned and realised side by side; planned values are never added up as achieved impact (BR-P11). */
  async impact(q: AnalyticsQueryDto) {
    const metrics = await this.metricRows(q);
    const groups = new Map<string, typeof metrics>();
    for (const m of metrics) {
      const k = `${m.metricType}|${m.unit}`;
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k)!.push(m);
    }
    const byType = [...groups.entries()].map(([k, ms]) => {
      const [metricType, unit] = k.split('|');
      const measured = ms.filter((m) => m.attainmentPct !== null);
      return {
        metricType, unit, metrics: ms.length, measured: measured.length,
        averageAttainmentPct: measured.length ? Math.round((measured.reduce((n, m) => n + (m.attainmentPct as number), 0) / measured.length) * 10) / 10 : null,
        notMeasured: ms.filter((m) => m.status === 'NOT_MEASURED' || m.status === 'OVERDUE_NO_MEASUREMENT').length,
        overdueWithoutMeasurement: ms.filter((m) => m.status === 'OVERDUE_NO_MEASUREMENT').length,
      };
    });
    const projects = new Map<string, { projectId: string; projectTitle: string; ideaReference: string; metrics: number; measured: number; attainment: number[] }>();
    for (const m of metrics) {
      const p = projects.get(m.projectId as string) ?? { projectId: m.projectId as string, projectTitle: m.projectTitle as string, ideaReference: m.ideaReference as string, metrics: 0, measured: 0, attainment: [] };
      p.metrics++;
      if (m.attainmentPct !== null) {
        p.measured++;
        p.attainment.push(m.attainmentPct as number);
      }
      projects.set(p.projectId, p);
    }
    return this.wrap(q, {
      byType,
      byProject: [...projects.values()].map(({ attainment, ...p }) => ({ ...p, averageAttainmentPct: attainment.length ? Math.round((attainment.reduce((a, b) => a + b, 0) / attainment.length) * 10) / 10 : null })),
      metrics,
      note: 'Planned values are targets. Realised values come only from recorded measurements.',
    });
  }

  async exportCsv(q: ExportQueryDto): Promise<{ filename: string; csv: string }> {
    const stamp = new Date().toISOString().slice(0, 10);
    if (q.type === 'ideas') {
      const w = this.filters(q);
      const rows = await this.ds.query(
        `WITH scored AS (${SCORED})
         SELECT i.reference_code, i.title, d.name AS department, i.status, i.submitted_at, s.score AS ai_score,
                (SELECT a.decision FROM idea_approvals a WHERE a.idea_id = i.id ORDER BY a.decided_at DESC LIMIT 1) AS last_decision,
                (i.source = 'SAMPLE_DATASET') AS sample_data
         FROM ideas i JOIN departments d ON d.id = i.department_id LEFT JOIN scored s ON s.idea_id = i.id ${w.sql} ORDER BY i.reference_code`,
        w.params,
      );
      const head = ['Reference', 'Title', 'Department', 'Status', 'Submitted at', 'AI score (agents)', 'Last decision', 'Sample data'];
      const body = rows.map((r: Record<string, unknown>) => [r.reference_code, r.title, r.department, r.status, r.submitted_at, r.ai_score, r.last_decision, r.sample_data ? 'yes' : 'no'].map(csvCell).join(','));
      return { filename: `idealoop-ideas-${stamp}.csv`, csv: [head.join(','), ...body].join('\r\n') + '\r\n' };
    }
    const metrics = await this.metricRows(q);
    const head = ['Idea', 'Project', 'Metric', 'Type', 'Unit', 'Direction', 'Aggregation', 'Baseline', 'Planned', 'Realised', 'Attainment %', 'Status', 'Last measured', 'Demo data'];
    const body = metrics.map((m) => [m.ideaReference, m.projectTitle, m.name, m.metricType, m.unit, m.direction, m.aggregation, m.baselineValue, m.plannedValue, m.realisedValue, m.attainmentPct, m.status, m.lastMeasuredOn, m.isDemoData ? 'yes' : 'no'].map(csvCell).join(','));
    return { filename: `idealoop-impact-${stamp}.csv`, csv: [head.join(','), ...body].join('\r\n') + '\r\n' };
  }

  // ───────────── personal dashboard ─────────────
  async me(user: AuthUser) {
    const mine = await this.ds.query(`SELECT status, count(*)::int AS count FROM ideas WHERE submitter_id = $1 GROUP BY status`, [user.id]);
    const recent = await this.ds.query(
      `SELECT i.id, i.reference_code AS "referenceCode", i.title, i.status, i.latest_overall_score::float AS "latestOverallScore", i.needs_clarification AS "needsClarification",
              i.updated_at AS "updatedAt", e.report_status AS "reportStatus", e.confidence AS "aiConfidence", e.advisory_summary AS "advisorySummary",
              (SELECT count(*)::int FROM idea_suggestions s WHERE s.idea_id = i.id AND s.status = 'PROPOSED') AS "openSuggestions"
       FROM ideas i LEFT JOIN LATERAL (SELECT report_status, confidence, advisory_summary FROM idea_evaluations ev WHERE ev.idea_id = i.id ORDER BY ev.created_at DESC LIMIT 1) e ON true
       WHERE i.submitter_id = $1 ORDER BY i.updated_at DESC LIMIT 6`,
      [user.id],
    );
    const actions: { kind: string; count: number; label: string; link: string }[] = [];
    const push = (kind: string, count: number, label: string, link: string) => count > 0 && actions.push({ kind, count, label, link });
    const [own] = await this.ds.query(
      `SELECT count(*) FILTER (WHERE status = 'AI_EVALUATED')::int AS ready, count(*) FILTER (WHERE status = 'NEEDS_REVISION')::int AS revise,
              count(*) FILTER (WHERE status = 'DRAFT')::int AS drafts FROM ideas WHERE submitter_id = $1`,
      [user.id],
    );
    push('SEND_TO_REVIEW', own.ready, 'ideas are evaluated and ready to send for review', '/ideas?mine=true&status=AI_EVALUATED');
    push('REVISE', own.revise, 'ideas need your revision', '/ideas?mine=true&status=NEEDS_REVISION');
    push('DRAFTS', own.drafts, 'drafts not yet submitted', '/ideas?mine=true&status=DRAFT');
    if (hasPermission(user, 'reviews:perform')) {
      const [r] = await this.ds.query(
        `SELECT count(*)::int AS open, count(*) FILTER (WHERE due_at < now())::int AS overdue FROM idea_reviews WHERE reviewer_id = $1 AND status IN ('ASSIGNED','IN_PROGRESS')`,
        [user.id],
      );
      push('REVIEWS', r.open, `reviews assigned to you${r.overdue ? ` (${r.overdue} overdue)` : ''}`, '/reviews');
    }
    if (hasPermission(user, 'decisions:make')) {
      const [d] = await this.ds.query(
        `SELECT (SELECT count(*) FROM ideas WHERE status = 'COMMITTEE_REVIEW')::int AS pending,
                (SELECT count(*) FROM ideas i JOIN LATERAL (SELECT revisit_on FROM idea_approvals a WHERE a.idea_id = i.id ORDER BY a.decided_at DESC LIMIT 1) a ON true
                  WHERE i.status = 'PARKED' AND a.revisit_on <= current_date)::int AS revisit`,
      );
      push('DECISIONS', d.pending, 'ideas await a committee decision', '/committee');
      push('REVISIT', d.revisit, 'parked ideas are due for revisit', '/committee');
    }
    if (hasPermission(user, 'ai:evaluate')) {
      const [a] = await this.ds.query(`SELECT count(*)::int AS n FROM ai_evaluation_runs WHERE status = 'AWAITING_SELECTION'`);
      if (hasPermission(user, 'decisions:make')) push('AGENT_SELECTION', a.n, 'evaluations wait for specialist confirmation', '/committee');
    }
    if (hasPermission(user, 'implementation:manage')) {
      const [m] = await this.ds.query(
        `SELECT count(*) FILTER (WHERE m.due_date < current_date)::int AS overdue, count(*) FILTER (WHERE m.due_date BETWEEN current_date AND current_date + 7)::int AS soon
         FROM implementation_milestones m JOIN implementation_projects p ON p.id = m.project_id
         WHERE p.owner_id = $1 AND p.status IN ('ACTIVE','PLANNED','ON_HOLD') AND m.status NOT IN ('DONE','CANCELLED')`,
        [user.id],
      );
      push('MILESTONES_OVERDUE', m.overdue, 'milestones are overdue', '/implementation?mine=true');
      push('MILESTONES_SOON', m.soon, 'milestones are due within 7 days', '/implementation?mine=true');
    }
    const activity = await this.ds.query(
      `SELECT h.idea_id AS "ideaId", i.reference_code AS "referenceCode", i.title, h.from_status AS "from", h.to_status AS "to", h.created_at AS "at", u.full_name AS "by"
       FROM idea_status_history h JOIN ideas i ON i.id = h.idea_id LEFT JOIN users u ON u.id = h.changed_by
       WHERE i.submitter_id = $1 OR EXISTS (SELECT 1 FROM idea_reviews r WHERE r.idea_id = i.id AND r.reviewer_id = $1)
          OR EXISTS (SELECT 1 FROM implementation_projects p WHERE p.idea_id = i.id AND p.owner_id = $1)
       ORDER BY h.created_at DESC LIMIT 10`,
      [user.id],
    );
    const [{ count: unread }] = await this.ds.query(`SELECT count(*)::int AS count FROM notifications WHERE user_id = $1 AND read_at IS NULL`, [user.id]);
    return {
      myIdeasByStatus: mine, recentIdeas: recent, pendingActions: actions, recentActivity: activity, unreadNotifications: unread,
      note: 'AI scores and recommendations are advisory. Decisions are made by people.',
    };
  }
}
