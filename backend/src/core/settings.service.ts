import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { SystemSettingEntity } from '../database/entities';

/** Typed defaults; the database row wins when present (database-design §4.2). */
export const SETTING_DEFAULTS = {
  'duplicate.potential_duplicate_threshold': 0.85,
  'duplicate.related_threshold': 0.41,
  'duplicate.lexical_related_threshold': 0.2,
  'duplicate.lexical_supporting_threshold': 0.1,
  'duplicate.max_candidates': 5,
  'review.required_reviewers': 1,
  'review.sla_days': 5,
  'review.auto_assign': true,
  'review.blind': true,
  'workflow.max_revisions': 3,
  'park.default_revisit_days': 90,
  currency: 'INR',
  'classification.include_threshold': 0.55,
  'classification.max_categories': 3,
  'classification.llm_weight': 0.6,
  'selection.max_agents': 6,
  'selection.max_agents_manual': 10,
  'selection.hybrid_autostart_hours': 24,
  'orchestrator.concurrency': 4,
  'orchestrator.run_timeout_ms': 120000,
  'aggregation.supporting_authority': 0.5,
  'aggregation.ungrounded_factor': 0.6,
  'ideas.employee_visibility': 'OWN' as 'OWN' | 'DEPARTMENT' | 'ALL',
  'ideas.restricted_preview_show_title': true,
  'rerun.max_per_reviewer_per_idea_per_day': 3,
};
export type SettingKey = keyof typeof SETTING_DEFAULTS;

const VALIDATORS: Partial<Record<SettingKey, (v: unknown) => boolean>> = {
  'selection.max_agents': (v) => Number.isInteger(v) && (v as number) >= 1 && (v as number) <= 12,
  'selection.max_agents_manual': (v) => Number.isInteger(v) && (v as number) >= 1 && (v as number) <= 15,
  'ideas.employee_visibility': (v) => ['OWN', 'DEPARTMENT', 'ALL'].includes(v as string),
};

@Injectable()
export class SettingsService {
  private cache = new Map<string, unknown>();
  private loadedAt = 0;

  constructor(private readonly ds: DataSource) {}

  private async load() {
    if (Date.now() - this.loadedAt < 5000) return;
    const rows = await this.ds.getRepository(SystemSettingEntity).find();
    this.cache = new Map(rows.map((r) => [r.key, r.value]));
    this.loadedAt = Date.now();
  }

  async get<K extends SettingKey>(key: K): Promise<(typeof SETTING_DEFAULTS)[K]> {
    await this.load();
    return (this.cache.has(key) ? this.cache.get(key) : SETTING_DEFAULTS[key]) as (typeof SETTING_DEFAULTS)[K];
  }

  async all(): Promise<Record<string, unknown>> {
    await this.load();
    return { ...SETTING_DEFAULTS, ...Object.fromEntries(this.cache) };
  }

  isValid(key: string, value: unknown): boolean {
    if (!(key in SETTING_DEFAULTS)) return false;
    const def = SETTING_DEFAULTS[key as SettingKey];
    if (typeof def !== typeof value) return false;
    return VALIDATORS[key as SettingKey]?.(value) ?? true;
  }

  async set(key: SettingKey, value: unknown, userId: string | null) {
    await this.ds.query(
      `INSERT INTO system_settings (key, value, updated_by, updated_at) VALUES ($1, $2::jsonb, $3, now())
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = now()`,
      [key, JSON.stringify(value), userId],
    );
    this.loadedAt = 0;
  }
}
