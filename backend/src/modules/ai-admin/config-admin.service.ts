import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { AuthUser } from '../../common/auth';
import { Errors } from '../../common/errors';
import { AuditService } from '../../core/audit.service';
import { paginate } from '../../core/pagination';
import { SETTING_DEFAULTS, SettingKey, SettingsService } from '../../core/settings.service';
import { Where } from '../../core/sql';
import { EmbeddingsService } from '../ai/embeddings.service';
import { AiRegistryService } from '../ai/registry.service';
import { AuditQueryDto, CriteriaUpdateDto, ThemeDto, ThemeUpdateDto } from './ai-admin.dto';

/** Evaluation criteria, strategic themes, settings and the audit log (api-design §3.10). */
@Injectable()
export class ConfigAdminService {
  constructor(
    private readonly ds: DataSource,
    private readonly audit: AuditService,
    private readonly settings: SettingsService,
    private readonly registry: AiRegistryService,
    private readonly embeddings: EmbeddingsService,
  ) {}

  // ───────────── criteria ─────────────
  async criteria() {
    const items = await this.ds.query(
      `SELECT c.code, c.name, c.description, c.rubric, c.weight::float AS weight, c.is_active AS "isActive", c.higher_is_better AS "higherIsBetter",
              c.display_order AS "displayOrder", a.slug AS "coverageAgentSlug", a.name AS "coverageAgentName", c.updated_at AS "updatedAt"
       FROM evaluation_criteria c LEFT JOIN ai_agents a ON a.id = c.coverage_agent_id ORDER BY c.display_order`,
    );
    const total = items.filter((c: { isActive: boolean }) => c.isActive).reduce((n: number, c: { weight: number }) => n + c.weight, 0);
    return { items, activeWeightTotal: Math.round(total * 100) / 100 };
  }

  async updateCriteria(dto: CriteriaUpdateDto, user: AuthUser) {
    const current: { code: string; weight: number; is_active: boolean; name: string; description: string; rubric: Record<string, string> }[] = await this.ds.query(
      `SELECT code, weight::float AS weight, is_active, name, description, rubric FROM evaluation_criteria`,
    );
    const codes = dto.criteria.map((c) => c.code);
    if (new Set(codes).size !== codes.length) throw Errors.validation('Each criterion can be listed once.', [{ field: 'criteria', issue: 'duplicate code' }]);
    const unknown = codes.filter((c) => !current.some((x) => x.code === c));
    if (unknown.length) throw Errors.validation(`Unknown criteria: ${unknown.join(', ')}. New criteria are added through a migration.`, unknown.map((u) => ({ field: 'criteria', issue: u })));
    for (const c of dto.criteria) {
      if (c.rubric) {
        const keys = Object.keys(c.rubric).sort().join(',');
        const bad = keys !== '1,2,3,4,5' || Object.values(c.rubric).some((t) => typeof t !== 'string' || t.trim().length < 5 || t.length > 300);
        if (bad) throw Errors.validation(`The ${c.code} rubric needs a 5–300 character description for each rating 1 to 5.`, [{ field: `${c.code}.rubric`, issue: 'invalid rubric' }]);
      }
    }
    const merged = current.map((x) => {
      const u = dto.criteria.find((c) => c.code === x.code);
      return { code: x.code, weight: u?.weight ?? x.weight, active: u?.isActive ?? x.is_active };
    });
    const total = merged.filter((m) => m.active).reduce((n, m) => n + m.weight, 0);
    if (Math.abs(total - 100) > 0.001) throw Errors.rule('WEIGHTS_MUST_TOTAL_100', `Active criterion weights add up to ${Math.round(total * 100) / 100}. They must total 100.`);
    if (merged.some((m) => !m.active && m.weight > 0)) throw Errors.rule('WEIGHTS_MUST_TOTAL_100', 'Set the weight of an inactive criterion to 0.');
    await this.ds.transaction(async (em) => {
      for (const c of dto.criteria) {
        await em.query(
          `UPDATE evaluation_criteria SET weight = $2, name = COALESCE($3, name), description = COALESCE($4, description), rubric = COALESCE($5, rubric),
                  is_active = COALESCE($6, is_active), updated_by = $7, updated_at = now() WHERE code = $1`,
          [c.code, c.weight, c.name ?? null, c.description ?? null, c.rubric ? JSON.stringify(c.rubric) : null, c.isActive ?? null, user.id],
        );
      }
      await this.audit.log(em, {
        actorId: user.id, action: 'EVALUATION_CRITERIA_UPDATED', entityType: 'evaluation_criteria', entityId: 'all',
        before: current.map((c) => ({ code: c.code, weight: c.weight, isActive: c.is_active })), after: dto.criteria,
      });
    });
    // Existing evaluations keep their weights snapshot; nothing is rescored (api-design §3.10).
    return { ...(await this.criteria()), note: 'Existing evaluations keep the weights they were scored with. Start a re-run to rescore an idea.' };
  }

  // ───────────── strategic themes ─────────────
  themes() {
    return this.ds.query(`SELECT id, name, description, is_active AS "isActive", display_order AS "displayOrder" FROM strategic_themes ORDER BY display_order, name`);
  }

  async createTheme(dto: ThemeDto, user: AuthUser) {
    const id = await this.ds.transaction(async (em) => {
      const [dup] = await em.query(`SELECT 1 FROM strategic_themes WHERE lower(name) = lower($1)`, [dto.name]);
      if (dup) throw Errors.conflict('THEME_EXISTS', 'A theme with this name already exists.');
      const [t] = await em.query(`INSERT INTO strategic_themes (name, description, is_active, display_order) VALUES ($1,$2,$3,$4) RETURNING id`, [dto.name, dto.description, dto.isActive ?? true, dto.displayOrder ?? 100]);
      await this.audit.log(em, { actorId: user.id, action: 'THEME_CREATED', entityType: 'strategic_theme', entityId: t.id, after: dto });
      return t.id as string;
    });
    return (await this.themes()).find((t: { id: string }) => t.id === id);
  }

  async updateTheme(id: string, dto: ThemeUpdateDto, user: AuthUser) {
    await this.ds.transaction(async (em) => {
      const [before] = await em.query(`SELECT name, description, is_active, display_order FROM strategic_themes WHERE id = $1`, [id]);
      if (!before) throw Errors.notFound('Theme');
      if (dto.name) {
        const [dup] = await em.query(`SELECT 1 FROM strategic_themes WHERE lower(name) = lower($2) AND id <> $1`, [id, dto.name]);
        if (dup) throw Errors.conflict('THEME_EXISTS', 'Another theme already uses this name.');
      }
      await em.query(
        `UPDATE strategic_themes SET name = COALESCE($2, name), description = COALESCE($3, description), is_active = COALESCE($4, is_active), display_order = COALESCE($5, display_order) WHERE id = $1`,
        [id, dto.name ?? null, dto.description ?? null, dto.isActive ?? null, dto.displayOrder ?? null],
      );
      await this.audit.log(em, { actorId: user.id, action: 'THEME_UPDATED', entityType: 'strategic_theme', entityId: id, before, after: dto });
    });
    return (await this.themes()).find((t: { id: string }) => t.id === id);
  }

  // ───────────── settings ─────────────
  async allSettings() {
    const values = await this.settings.all();
    const rows: { key: string; description: string | null; updated_at: Date }[] = await this.ds.query(`SELECT key, description, updated_at FROM system_settings`);
    return {
      values,
      meta: Object.keys(SETTING_DEFAULTS).map((k) => {
        const r = rows.find((x) => x.key === k);
        return { key: k, default: SETTING_DEFAULTS[k as SettingKey], description: r?.description ?? null, updatedAt: r?.updated_at ?? null };
      }),
      warnings: await this.settingWarnings(values),
    };
  }

  private async settingWarnings(values: Record<string, unknown>) {
    const max = values['selection.max_agents'] as number;
    const rows: { name: string; n: number }[] = await this.ds.query(
      `SELECT c.name, count(*)::int AS n FROM idea_categories c JOIN ai_agent_categories m ON m.category_id = c.id JOIN ai_agents a ON a.id = m.agent_id
       WHERE c.is_active AND a.status = 'ACTIVE' AND m.role = 'MANDATORY' GROUP BY c.name HAVING count(*) > $1`,
      [max],
    );
    return rows.map((r) => ({ code: 'PROTECTED_AGENTS_EXCEED_LIMIT', message: `${r.name} has ${r.n} mandatory agents, more than the limit of ${max}. Mandatory agents are still kept, so runs for it can exceed the limit.` }));
  }

  async updateSettings(values: Record<string, unknown>, user: AuthUser) {
    const keys = Object.keys(values);
    if (!keys.length) throw Errors.validation('Send at least one setting.', [{ field: 'values', issue: 'empty' }]);
    const invalid = keys.filter((k) => !this.settings.isValid(k, values[k]));
    if (invalid.length) throw Errors.validation(`Invalid settings: ${invalid.join(', ')}.`, invalid.map((k) => ({ field: k, issue: k in SETTING_DEFAULTS ? `expected ${typeof SETTING_DEFAULTS[k as SettingKey]} within the allowed range` : 'unknown setting' })));
    const ranged: Partial<Record<string, [number, number]>> = {
      'duplicate.potential_duplicate_threshold': [0.5, 1], 'duplicate.related_threshold': [0.1, 0.95], 'duplicate.lexical_related_threshold': [0.05, 0.9],
      'duplicate.lexical_supporting_threshold': [0.01, 0.9], 'duplicate.max_candidates': [1, 20], 'review.required_reviewers': [1, 5], 'review.sla_days': [1, 60],
      'workflow.max_revisions': [0, 10], 'park.default_revisit_days': [7, 365], 'classification.include_threshold': [0.1, 0.95], 'classification.max_categories': [1, 3],
      'classification.llm_weight': [0, 1], 'selection.hybrid_autostart_hours': [1, 168], 'orchestrator.concurrency': [1, 12], 'orchestrator.run_timeout_ms': [30000, 600000],
      'aggregation.supporting_authority': [0, 1], 'aggregation.ungrounded_factor': [0, 1], 'rerun.max_per_reviewer_per_idea_per_day': [1, 20],
    };
    const out = keys.filter((k) => ranged[k] && ((values[k] as number) < ranged[k]![0] || (values[k] as number) > ranged[k]![1]));
    if (out.length) throw Errors.validation('Some values are out of range.', out.map((k) => ({ field: k, issue: `must be between ${ranged[k]![0]} and ${ranged[k]![1]}` })));
    const merged = { ...(await this.settings.all()), ...values };
    if ((merged['duplicate.related_threshold'] as number) >= (merged['duplicate.potential_duplicate_threshold'] as number)) {
      throw Errors.validation('The related threshold must be lower than the duplicate threshold.', [{ field: 'duplicate.related_threshold', issue: 'must be < potential_duplicate_threshold' }]);
    }
    if (typeof values.currency === 'string' && !/^[A-Z]{3}$/.test(values.currency)) throw Errors.validation('Currency is a 3-letter code.', [{ field: 'currency', issue: 'ISO 4217 code' }]);
    const before = await this.settings.all();
    for (const k of keys) await this.settings.set(k as SettingKey, values[k], user.id);
    await this.ds.transaction((em) => this.audit.log(em, { actorId: user.id, action: 'SETTINGS_UPDATED', entityType: 'system_settings', entityId: keys.join(','), before: Object.fromEntries(keys.map((k) => [k, before[k]])), after: values }));
    return this.allSettings();
  }

  // ───────────── audit log ─────────────
  async auditLogs(q: AuditQueryDto) {
    const w = new Where();
    if (q.entityType) w.add('l.entity_type = ?', q.entityType);
    if (q.entityId) w.add('l.entity_id = ?', q.entityId);
    if (q.actorId) w.add('l.actor_id = ?', q.actorId);
    if (q.action) w.add('l.action ILIKE ?', `%${q.action}%`);
    if (q.from) w.add('l.created_at >= ?', q.from);
    if (q.to) w.add('l.created_at <= ?', q.to);
    const [{ count }] = await this.ds.query(`SELECT count(*)::int AS count FROM audit_logs l ${w.sql}`, w.params);
    const items = await this.ds.query(
      `SELECT l.id::text AS id, l.action, l.entity_type AS "entityType", l.entity_id AS "entityId", l.before, l.after, l.request_id AS "requestId", l.created_at AS "createdAt",
              CASE WHEN u.id IS NULL THEN NULL ELSE json_build_object('id', u.id, 'fullName', u.full_name) END AS actor
       FROM audit_logs l LEFT JOIN users u ON u.id = l.actor_id ${w.sql}
       ORDER BY l.created_at DESC, l.id DESC LIMIT ${w.bind(q.pageSize)} OFFSET ${w.bind((q.page - 1) * q.pageSize)}`,
      w.params,
    );
    return paginate(items, count, q.page, q.pageSize);
  }

  // ───────────── system health (public) ─────────────
  async systemHealth() {
    let db: 'up' | 'down' = 'up';
    try {
      await this.ds.query('SELECT 1');
    } catch {
      db = 'down';
    }
    if (db === 'down') return { status: 'degraded', db, ai: { llm: 'unknown', embeddings: 'unknown' } };
    const [enabled] = await this.ds.query(
      `SELECT count(*)::int AS n FROM ai_models m JOIN ai_providers p ON p.id = m.provider_id WHERE m.status = 'ENABLED' AND p.is_enabled AND (p.adapter_type <> 'FAKE' OR $1)`,
      [process.env.NODE_ENV === 'test' || process.env.ALLOW_FAKE_PROVIDER === 'true'],
    );
    const llm = enabled.n === 0 ? 'disabled' : (await this.registry.anyEvaluatorRunnable()) ? 'up' : 'down';
    const embeddings = (await this.embeddings.available()) ? 'up' : 'disabled';
    return { status: llm === 'down' ? 'degraded' : 'ok', db, ai: { llm, embeddings } };
  }
}
