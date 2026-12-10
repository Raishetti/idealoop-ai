import { Injectable } from '@nestjs/common';
import { createHash } from 'crypto';
import { DataSource, EntityManager } from 'typeorm';
import { AuthUser } from '../../common/auth';
import { Errors } from '../../common/errors';
import { AuditService } from '../../core/audit.service';
import { paginate, sortClause } from '../../core/pagination';
import { Where, rowsOf } from '../../core/sql';
import { ModelRow } from '../ai/models/model-gateway.service';
import { EvaluationOrchestrator } from '../ai/orchestrator.service';
import { AiRegistryService } from '../ai/registry.service';
import {
  AgentListQueryDto, AgentTestDto, AgentVersionConfigDto, CreateAgentDto, ExecutionQueryDto, ModelAssignmentDto, OUTPUT_SCHEMAS, PublishDto, UpdateAgentDto,
} from './ai-admin.dto';
import { coverageGaps } from './coverage';

const ALWAYS_CONTEXT = ['IDEA_CORE', 'EVALUATION_RUBRIC'];
const FRAMING_TOKENS = 1200; // code-owned framing template and rubric
const MAX_IDEA_TOKENS = 3200; // longest allowed idea text (~12.8k chars)
const CONTEXT_TOKENS: Record<string, number> = { STRATEGIC_THEMES: 600, SIMILAR_IDEAS: 500, DEPARTMENT_PROFILE: 150, CATEGORY_CONTEXT: 300 };

interface VersionRow {
  id: string;
  agent_id: string;
  version_number: number;
  status: 'DRAFT' | 'PUBLISHED' | 'SUPERSEDED';
  responsibilities: string;
  system_instructions: string;
  context_sources: string[];
  output_schema_key: string;
  custom_findings_fields: unknown[];
  primary_model_id: string;
  fallback_model_ids: string[];
  model_params: { temperature?: number; maxOutputTokens?: number };
  timeout_ms: number;
  max_retries: number;
  config_hash: string;
}

interface AgentRow {
  id: string;
  slug: string;
  name: string;
  kind: 'EVALUATOR' | 'SYSTEM';
  status: 'DRAFT' | 'ACTIVE' | 'INACTIVE' | 'ARCHIVED';
  current_version_id: string | null;
}

/** Agent registry administration (api-design §3.13, agent-model-management §3). */
@Injectable()
export class AgentsAdminService {
  constructor(
    private readonly ds: DataSource,
    private readonly audit: AuditService,
    private readonly orchestrator: EvaluationOrchestrator,
  ) {}

  // ───────────── reads ─────────────
  async list(q: AgentListQueryDto) {
    const w = new Where();
    if (q.kind) w.add('a.kind = ?::agent_kind', q.kind);
    if (q.status) w.add('a.status = ?::agent_status', q.status);
    else w.add(`a.status <> 'ARCHIVED'`);
    if (q.categoryId) w.add('EXISTS (SELECT 1 FROM ai_agent_categories m WHERE m.agent_id = a.id AND m.category_id = ?)', q.categoryId);
    if (q.q) w.add('(a.name ILIKE ? OR a.slug ILIKE ?)', `%${q.q}%`, `%${q.q}%`);
    const order = sortClause(q.sort, { name: 'a.name', priority: 'a.priority', status: 'a.status' }, 'a.kind ASC, a.priority DESC, a.name ASC');
    const [{ count }] = await this.ds.query(`SELECT count(*)::int AS count FROM ai_agents a ${w.sql}`, w.params);
    const items = await this.ds.query(
      `SELECT a.id, a.slug, a.name, a.description, a.kind, a.status, a.is_baseline AS "isBaseline", a.priority,
              v.version_number AS "currentVersion", m.display_name AS "primaryModel",
              (SELECT d.version_number FROM ai_agent_versions d WHERE d.agent_id = a.id AND d.status = 'DRAFT') AS "draftVersion",
              COALESCE((SELECT json_agg(json_build_object('code', c.code, 'name', c.name, 'role', ac.role) ORDER BY c.display_order)
                        FROM ai_agent_categories ac JOIN idea_categories c ON c.id = ac.category_id WHERE ac.agent_id = a.id), '[]') AS categories,
              s.executions, s."avgLatencyMs", s."failureRate"
       FROM ai_agents a
       LEFT JOIN ai_agent_versions v ON v.id = a.current_version_id
       LEFT JOIN ai_models m ON m.id = v.primary_model_id
       LEFT JOIN LATERAL (
         SELECT count(*)::int AS executions, round(avg(e.latency_ms))::int AS "avgLatencyMs",
                CASE WHEN count(*) = 0 THEN NULL ELSE round(avg(CASE WHEN e.outcome = 'SUCCEEDED' THEN 0 ELSE 1 END)::numeric, 3)::float END AS "failureRate"
         FROM ai_agent_executions e JOIN ai_agent_versions ev ON ev.id = e.agent_version_id
         WHERE ev.agent_id = a.id AND e.purpose = 'EVALUATION' AND e.started_at > now() - interval '30 days') s ON true
       ${w.sql} ORDER BY ${order} LIMIT ${w.bind(q.pageSize)} OFFSET ${w.bind((q.page - 1) * q.pageSize)}`,
      w.params,
    );
    return paginate(items, count, q.page, q.pageSize);
  }

  private async agent(id: string, em: Pick<EntityManager, 'query'> = this.ds): Promise<AgentRow> {
    const [a] = await em.query(`SELECT id, slug, name, kind, status, current_version_id FROM ai_agents WHERE id = $1`, [id]);
    if (!a) throw Errors.notFound('Agent');
    return a;
  }

  private async versionRow(agentId: string, n: number, em: Pick<EntityManager, 'query'> = this.ds): Promise<VersionRow> {
    const [v] = await em.query(`SELECT * FROM ai_agent_versions WHERE agent_id = $1 AND version_number = $2`, [agentId, n]);
    if (!v) throw Errors.notFound('Agent version');
    return v;
  }

  private async versionView(versionId: string) {
    const [v] = await this.ds.query(
      `SELECT v.id, v.version_number AS "versionNumber", v.status, v.responsibilities, v.system_instructions AS "systemInstructions",
              v.context_sources AS "contextSources", v.output_schema_key AS "outputSchemaKey", v.custom_findings_fields AS "customFindingsFields",
              v.model_params AS "modelParams", v.timeout_ms AS "timeoutMs", v.max_retries AS "maxRetries", v.change_note AS "changeNote",
              v.config_hash AS "configHash", v.created_at AS "createdAt", v.published_at AS "publishedAt",
              json_build_object('id', pm.id, 'displayName', pm.display_name, 'status', pm.status) AS "primaryModel",
              COALESCE((SELECT json_agg(json_build_object('id', fm.id, 'displayName', fm.display_name, 'status', fm.status) ORDER BY array_position(v.fallback_model_ids, fm.id))
                        FROM ai_models fm WHERE fm.id = ANY(v.fallback_model_ids)), '[]') AS "fallbackModels",
              COALESCE((SELECT json_agg(json_build_object('code', c.criterion_code, 'role', c.role) ORDER BY c.criterion_code)
                        FROM ai_agent_evaluation_criteria c WHERE c.agent_version_id = v.id), '[]') AS criteria,
              pu.full_name AS "publishedBy",
              (SELECT json_build_object('outcome', e.outcome, 'at', e.started_at, 'matchesConfig', (e.test_input->>'configHash' IS NULL OR e.test_input->>'configHash' = v.config_hash))
                 FROM ai_agent_executions e WHERE e.agent_version_id = v.id AND e.purpose = 'TEST' ORDER BY e.started_at DESC LIMIT 1) AS "lastTest"
       FROM ai_agent_versions v JOIN ai_models pm ON pm.id = v.primary_model_id LEFT JOIN users pu ON pu.id = v.published_by
       WHERE v.id = $1`,
      [versionId],
    );
    return v ?? null;
  }

  async detail(id: string) {
    const [a] = await this.ds.query(
      `SELECT a.id, a.slug, a.name, a.description, a.kind, a.status, a.is_baseline AS "isBaseline", a.priority, a.current_version_id AS "currentVersionId",
              a.archived_at AS "archivedAt", a.created_at AS "createdAt", a.updated_at AS "updatedAt",
              (SELECT id FROM ai_agent_versions d WHERE d.agent_id = a.id AND d.status = 'DRAFT') AS "draftVersionId",
              COALESCE((SELECT json_agg(json_build_object('id', c.id, 'code', c.code, 'name', c.name, 'role', ac.role))
                        FROM ai_agent_categories ac JOIN idea_categories c ON c.id = ac.category_id WHERE ac.agent_id = a.id), '[]') AS categories,
              COALESCE((SELECT json_agg(code) FROM evaluation_criteria WHERE coverage_agent_id = a.id), '[]') AS "coverageFor"
       FROM ai_agents a WHERE a.id = $1`,
      [id],
    );
    if (!a) throw Errors.notFound('Agent');
    const { currentVersionId, draftVersionId, ...rest } = a;
    return {
      ...rest,
      currentVersion: currentVersionId ? await this.versionView(currentVersionId) : null,
      draftVersion: draftVersionId ? await this.versionView(draftVersionId) : null,
    };
  }

  async versions(id: string) {
    await this.agent(id);
    return this.ds.query(
      `SELECT v.version_number AS "versionNumber", v.status, v.change_note AS "changeNote", v.created_at AS "createdAt", v.published_at AS "publishedAt",
              pu.full_name AS "publishedBy", m.display_name AS "primaryModel", v.config_hash AS "configHash",
              (SELECT count(*)::int FROM ai_evaluation_run_agents ra WHERE ra.agent_version_id = v.id) AS "runCount"
       FROM ai_agent_versions v JOIN ai_models m ON m.id = v.primary_model_id LEFT JOIN users pu ON pu.id = v.published_by
       WHERE v.agent_id = $1 ORDER BY v.version_number DESC`,
      [id],
    );
  }

  async version(id: string, n: number) {
    const v = await this.versionRow(id, n);
    return this.versionView(v.id);
  }

  async executions(id: string, q: ExecutionQueryDto) {
    await this.agent(id);
    const w = new Where().add('v.agent_id = ?', id);
    if (q.purpose) w.add('e.purpose = ?::execution_purpose', q.purpose);
    if (q.outcome) w.add('e.outcome = ?::execution_outcome', q.outcome);
    if (q.from) w.add('e.started_at >= ?', q.from);
    if (q.to) w.add('e.started_at <= ?', q.to);
    const [{ count }] = await this.ds.query(`SELECT count(*)::int AS count FROM ai_agent_executions e JOIN ai_agent_versions v ON v.id = e.agent_version_id ${w.sql}`, w.params);
    const items = await this.ds.query(
      `SELECT e.id, e.purpose, v.version_number AS "versionNumber", e.attempt_number AS "attemptNumber", e.outcome, e.error_code AS "errorCode",
              e.error_message AS "errorMessage", e.validation_errors AS "validationErrors", e.repair_attempted AS "repairAttempted",
              e.latency_ms AS "latencyMs", e.started_at AS "startedAt", m.display_name AS model, i.reference_code AS "ideaReference",
              u.input_tokens AS "inputTokens", u.output_tokens AS "outputTokens", u.estimated_cost::float AS "estimatedCost", e.test_input AS "testInput"
       FROM ai_agent_executions e JOIN ai_agent_versions v ON v.id = e.agent_version_id
       LEFT JOIN ai_models m ON m.id = e.model_id
       LEFT JOIN ai_evaluation_run_agents ra ON ra.id = e.run_agent_id LEFT JOIN ai_evaluation_runs r ON r.id = ra.run_id LEFT JOIN ideas i ON i.id = r.idea_id
       LEFT JOIN LATERAL (SELECT sum(input_tokens)::int AS input_tokens, sum(output_tokens)::int AS output_tokens, sum(estimated_cost) AS estimated_cost
                          FROM ai_model_usage_logs WHERE agent_execution_id = e.id) u ON true
       ${w.sql} ORDER BY e.started_at DESC LIMIT ${w.bind(q.pageSize)} OFFSET ${w.bind((q.page - 1) * q.pageSize)}`,
      w.params,
    );
    return paginate(items, count, q.page, q.pageSize);
  }

  // ───────────── validation helpers ─────────────
  private static hash(v: Pick<VersionRow, 'responsibilities' | 'system_instructions' | 'context_sources' | 'output_schema_key' | 'custom_findings_fields' | 'primary_model_id' | 'fallback_model_ids' | 'model_params' | 'timeout_ms' | 'max_retries'>, criteria: { code: string; role: string }[]) {
    const cfg = {
      responsibilities: v.responsibilities, instructions: v.system_instructions, contextSources: [...v.context_sources].sort(), schema: v.output_schema_key,
      custom: v.custom_findings_fields, primary: v.primary_model_id, chain: v.fallback_model_ids, params: v.model_params, timeoutMs: v.timeout_ms, maxRetries: v.max_retries,
      criteria: [...criteria].sort((a, b) => a.code.localeCompare(b.code)),
    };
    return createHash('sha256').update(JSON.stringify(cfg)).digest('hex');
  }

  private async validateCriteria(criteria: { code: string; role: string }[], kind: AgentRow['kind']) {
    if (kind === 'EVALUATOR' && criteria.length === 0) throw Errors.rule('AGENT_CRITERIA_REQUIRED', 'An evaluator needs at least one criterion.');
    const codes = criteria.map((c) => c.code);
    if (new Set(codes).size !== codes.length) throw Errors.validation('Each criterion can be listed once.', [{ field: 'criteria', issue: 'duplicate code' }]);
    const active: { code: string }[] = await this.ds.query(`SELECT code FROM evaluation_criteria WHERE is_active AND code = ANY($1)`, [codes]);
    const missing = codes.filter((c) => !active.some((a) => a.code === c));
    if (missing.length) throw Errors.validation(`Unknown or inactive criteria: ${missing.join(', ')}.`, missing.map((m) => ({ field: 'criteria', issue: `${m} is not an active criterion` })));
  }

  private static checkInstructions(text: string) {
    // The framing template supplies the output format; instructions must not redefine it (agent-model-management §3.1).
    if (/```|criterionAssessments|"advisoryRecommendation"|output format|respond (only )?in json/i.test(text)) {
      throw Errors.validation('Leave the output format out of the instructions. The platform adds it.', [{ field: 'systemInstructions', issue: 'contains output-format text' }]);
    }
  }

  /** Model compatibility checks (agent-model-management §5). Returns problems per model. */
  async compatibility(modelIds: string[], v: Pick<VersionRow, 'system_instructions' | 'responsibilities' | 'context_sources' | 'model_params'>) {
    const models: (ModelRow & { provider_key: string })[] = await this.ds.query(
      `SELECT m.id, m.display_name, m.status, m.capabilities, p.is_enabled AS provider_enabled FROM ai_models m JOIN ai_providers p ON p.id = m.provider_id WHERE m.id = ANY($1)`,
      [modelIds],
    );
    const promptTokens = Math.ceil((v.system_instructions.length + v.responsibilities.length) / 4) + FRAMING_TOKENS + MAX_IDEA_TOKENS + v.context_sources.reduce((n, c) => n + (CONTEXT_TOKENS[c] ?? 0), 0);
    const result: { modelId: string; displayName: string; problems: string[]; warnings: string[] }[] = [];
    for (const id of modelIds) {
      const m = models.find((x) => x.id === id);
      if (!m) {
        result.push({ modelId: id, displayName: '(unknown)', problems: ['model not found'], warnings: [] });
        continue;
      }
      const problems = AiRegistryService.compatibility(m, { needsTemperature: v.model_params.temperature, maxOutputTokens: v.model_params.maxOutputTokens ?? 1500, minContext: Math.ceil(promptTokens * 1.2) });
      if (m.capabilities?.structuredOutput === 'NONE') problems.push('structured output not supported');
      if (m.status !== 'ENABLED') problems.push('model disabled');
      const warnings: string[] = [];
      if (m.capabilities?.supportsSystemPrompt === false) warnings.push('no system prompt: instructions are merged into the user turn');
      if (!m.provider_enabled) warnings.push('provider disabled');
      result.push({ modelId: id, displayName: m.display_name, problems: [...new Set(problems)], warnings });
    }
    return result;
  }

  private async assertCompatible(modelIds: string[], v: Pick<VersionRow, 'system_instructions' | 'responsibilities' | 'context_sources' | 'model_params'>) {
    if (new Set(modelIds).size !== modelIds.length) throw Errors.validation('The fallback chain must not repeat a model.', [{ field: 'fallbackModelIds', issue: 'duplicate model' }]);
    const checks = await this.compatibility(modelIds, v);
    const failed = checks.filter((c) => c.problems.length);
    if (failed.length) {
      throw Errors.rule('MODEL_INCOMPATIBLE', 'One or more models cannot run this agent version.', failed.flatMap((f) => f.problems.map((p) => ({ field: f.displayName, issue: p }))));
    }
    return checks;
  }

  private async hasPassingTest(versionId: string, configHash: string | null) {
    const [r] = await this.ds.query(
      `SELECT 1 FROM ai_agent_executions WHERE agent_version_id = $1 AND purpose = 'TEST' AND outcome = 'SUCCEEDED'
         AND ($2::text IS NULL OR test_input->>'configHash' = $2) LIMIT 1`,
      [versionId, configHash],
    );
    return !!r;
  }

  // ───────────── writes ─────────────
  async create(dto: CreateAgentDto, user: AuthUser) {
    await this.validateCriteria(dto.criteria, 'EVALUATOR');
    AgentsAdminService.checkInstructions(dto.systemInstructions);
    const v = {
      responsibilities: dto.responsibilities, system_instructions: dto.systemInstructions,
      context_sources: [...new Set([...ALWAYS_CONTEXT, ...(dto.contextSources ?? [])])], output_schema_key: 'agent-evaluation.v1',
      custom_findings_fields: dto.customFindingsFields ?? [], primary_model_id: dto.primaryModelId, fallback_model_ids: dto.fallbackModelIds ?? [],
      model_params: { temperature: dto.modelParams?.temperature ?? 0.2, maxOutputTokens: dto.modelParams?.maxOutputTokens ?? 1500 },
      timeout_ms: dto.timeoutMs ?? 30000, max_retries: dto.maxRetries ?? 2,
    };
    if (dto.outputSchemaKey && OUTPUT_SCHEMAS[dto.outputSchemaKey] !== 'EVALUATOR') throw Errors.rule('OUTPUT_SCHEMA_INVALID', 'Evaluators use the agent-evaluation schema.');
    AgentsAdminService.checkCustomFields(v.custom_findings_fields as CreateAgentDto['customFindingsFields']);
    await this.assertCompatible([v.primary_model_id, ...v.fallback_model_ids], v);
    return this.ds.transaction(async (em) => {
      const [exists] = await em.query(`SELECT 1 FROM ai_agents WHERE slug = $1`, [dto.slug]);
      if (exists) throw Errors.conflict('AGENT_SLUG_TAKEN', 'Another agent already uses this slug.');
      const [a] = await em.query(
        `INSERT INTO ai_agents (slug, name, description, kind, status, is_baseline, priority, created_by, updated_by) VALUES ($1,$2,$3,'EVALUATOR','DRAFT',$4,$5,$6,$6) RETURNING id`,
        [dto.slug, dto.name, dto.description ?? null, dto.isBaseline ?? false, dto.priority ?? 50, user.id],
      );
      const hash = AgentsAdminService.hash(v, dto.criteria);
      const [ver] = await em.query(
        `INSERT INTO ai_agent_versions (agent_id, version_number, status, responsibilities, system_instructions, context_sources, output_schema_key, custom_findings_fields,
           primary_model_id, fallback_model_ids, model_params, timeout_ms, max_retries, config_hash, created_by)
         VALUES ($1, 1, 'DRAFT', $2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING id`,
        [a.id, v.responsibilities, v.system_instructions, v.context_sources, v.output_schema_key, JSON.stringify(v.custom_findings_fields), v.primary_model_id,
          v.fallback_model_ids, JSON.stringify(v.model_params), v.timeout_ms, v.max_retries, hash, user.id],
      );
      for (const c of dto.criteria) await em.query(`INSERT INTO ai_agent_evaluation_criteria (agent_version_id, criterion_code, role) VALUES ($1,$2,$3)`, [ver.id, c.code, c.role]);
      await this.audit.log(em, { actorId: user.id, action: 'AI_AGENT_CREATED', entityType: 'ai_agent', entityId: a.id, after: { slug: dto.slug, name: dto.name, version: 1 } });
      return { id: a.id, slug: dto.slug, status: 'DRAFT', draftVersion: 1 };
    }).then(async (r) => ({ ...r, agent: await this.detail(r.id) }));
  }

  private static checkCustomFields(fields?: { key: string; type: string; enumValues?: string[] }[]) {
    if (!fields) return;
    const keys = fields.map((f) => f.key);
    if (new Set(keys).size !== keys.length) throw Errors.validation('Custom field keys must be unique.', [{ field: 'customFindingsFields', issue: 'duplicate key' }]);
    for (const f of fields) {
      if (f.type === 'enum' && !f.enumValues?.length) throw Errors.validation(`Field ${f.key} needs enum values.`, [{ field: `customFindingsFields.${f.key}`, issue: 'enumValues required' }]);
      if (f.type !== 'enum' && f.enumValues) throw Errors.validation(`Only enum fields take values (${f.key}).`, [{ field: `customFindingsFields.${f.key}`, issue: 'enumValues not allowed' }]);
    }
  }

  async update(id: string, dto: UpdateAgentDto, user: AuthUser) {
    return this.ds.transaction(async (em) => {
      const a = await this.agent(id, em);
      if (a.status === 'ARCHIVED') throw Errors.conflict('AGENT_ARCHIVED', 'Archived agents cannot be changed.');
      if (dto.isBaseline !== undefined && a.kind === 'SYSTEM') throw Errors.rule('SYSTEM_AGENT_FIELD_LOCKED', 'System agents cannot be baseline evaluators.');
      const [before] = await em.query(`SELECT name, description, priority, is_baseline FROM ai_agents WHERE id = $1`, [id]);
      await em.query(
        `UPDATE ai_agents SET name = COALESCE($2, name), description = CASE WHEN $3::boolean THEN $4 ELSE description END, priority = COALESCE($5, priority),
                is_baseline = COALESCE($6, is_baseline), updated_by = $7, updated_at = now() WHERE id = $1`,
        [id, dto.name ?? null, dto.description !== undefined, dto.description ?? null, dto.priority ?? null, dto.isBaseline ?? null, user.id],
      );
      await this.audit.log(em, { actorId: user.id, action: 'AI_AGENT_UPDATED', entityType: 'ai_agent', entityId: id, before, after: dto });
    }).then(() => this.detail(id));
  }

  async createDraft(id: string, user: AuthUser) {
    return this.ds.transaction(async (em) => {
      const a = await this.agent(id, em);
      if (a.status === 'ARCHIVED') throw Errors.conflict('AGENT_ARCHIVED', 'Archived agents cannot get new versions.');
      const [draft] = await em.query(`SELECT version_number FROM ai_agent_versions WHERE agent_id = $1 AND status = 'DRAFT'`, [id]);
      if (draft) throw Errors.conflict('DRAFT_EXISTS', `Version ${draft.version_number} is already a draft. Edit or publish it first.`);
      if (!a.current_version_id) throw Errors.conflict('AGENT_NO_CURRENT_VERSION', 'This agent has no published version to copy.');
      const [{ n }] = await em.query(`SELECT max(version_number)::int + 1 AS n FROM ai_agent_versions WHERE agent_id = $1`, [id]);
      const [v] = await em.query(
        `INSERT INTO ai_agent_versions (agent_id, version_number, status, responsibilities, system_instructions, context_sources, output_schema_key, custom_findings_fields,
           primary_model_id, fallback_model_ids, model_params, timeout_ms, max_retries, config_hash, created_by)
         SELECT agent_id, $2, 'DRAFT', responsibilities, system_instructions, context_sources, output_schema_key, custom_findings_fields,
                primary_model_id, fallback_model_ids, model_params, timeout_ms, max_retries, config_hash, $3
         FROM ai_agent_versions WHERE id = $1 RETURNING id`,
        [a.current_version_id, n, user.id],
      );
      await em.query(`INSERT INTO ai_agent_evaluation_criteria (agent_version_id, criterion_code, role) SELECT $2, criterion_code, role FROM ai_agent_evaluation_criteria WHERE agent_version_id = $1`, [a.current_version_id, v.id]);
      await this.rehash(em, v.id);
      await this.audit.log(em, { actorId: user.id, action: 'AI_AGENT_DRAFT_CREATED', entityType: 'ai_agent', entityId: id, after: { version: n } });
      return v.id as string;
    }).then((vid) => this.versionView(vid));
  }

  private async rehash(em: EntityManager, versionId: string) {
    const [v] = await em.query(`SELECT * FROM ai_agent_versions WHERE id = $1`, [versionId]);
    const criteria = await em.query(`SELECT criterion_code AS code, role FROM ai_agent_evaluation_criteria WHERE agent_version_id = $1`, [versionId]);
    await em.query(`UPDATE ai_agent_versions SET config_hash = $2 WHERE id = $1`, [versionId, AgentsAdminService.hash(v, criteria)]);
  }

  private async loadDraft(em: EntityManager, id: string, n: number) {
    const a = await this.agent(id, em);
    if (a.status === 'ARCHIVED') throw Errors.conflict('AGENT_ARCHIVED', 'Archived agents cannot be changed.');
    const v = await this.versionRow(id, n, em);
    if (v.status !== 'DRAFT') throw Errors.conflict('AGENT_VERSION_IMMUTABLE', `Version ${n} is published and cannot change. Create a new draft instead.`);
    return { a, v };
  }

  async editDraft(id: string, n: number, dto: AgentVersionConfigDto, user: AuthUser) {
    return this.ds.transaction(async (em) => {
      const { a, v } = await this.loadDraft(em, id, n);
      if (a.kind === 'SYSTEM' && (dto.outputSchemaKey !== undefined || dto.criteria !== undefined || dto.customFindingsFields !== undefined || dto.contextSources !== undefined)) {
        throw Errors.rule('SYSTEM_AGENT_FIELD_LOCKED', 'System agents keep their output schema, criteria, custom fields and context. Only instructions, parameters, timeout and retries can change.');
      }
      if (dto.outputSchemaKey && OUTPUT_SCHEMAS[dto.outputSchemaKey] !== a.kind) throw Errors.rule('OUTPUT_SCHEMA_INVALID', `Schema ${dto.outputSchemaKey} does not fit a ${a.kind.toLowerCase()} agent.`);
      if (dto.criteria) await this.validateCriteria(dto.criteria, a.kind);
      if (dto.systemInstructions) AgentsAdminService.checkInstructions(dto.systemInstructions);
      AgentsAdminService.checkCustomFields(dto.customFindingsFields);
      const next: VersionRow = {
        ...v,
        responsibilities: dto.responsibilities ?? v.responsibilities,
        system_instructions: dto.systemInstructions ?? v.system_instructions,
        context_sources: dto.contextSources ? [...new Set([...ALWAYS_CONTEXT, ...dto.contextSources])] : v.context_sources,
        output_schema_key: dto.outputSchemaKey ?? v.output_schema_key,
        custom_findings_fields: dto.customFindingsFields ?? v.custom_findings_fields,
        model_params: dto.modelParams ? { ...v.model_params, ...dto.modelParams } : v.model_params,
        timeout_ms: dto.timeoutMs ?? v.timeout_ms,
        max_retries: dto.maxRetries ?? v.max_retries,
      };
      if (dto.modelParams) await this.assertCompatible([next.primary_model_id, ...next.fallback_model_ids], next);
      await em.query(
        `UPDATE ai_agent_versions SET responsibilities = $2, system_instructions = $3, context_sources = $4, output_schema_key = $5, custom_findings_fields = $6,
                model_params = $7, timeout_ms = $8, max_retries = $9 WHERE id = $1`,
        [v.id, next.responsibilities, next.system_instructions, next.context_sources, next.output_schema_key, JSON.stringify(next.custom_findings_fields),
          JSON.stringify(next.model_params), next.timeout_ms, next.max_retries],
      );
      if (dto.criteria) {
        await em.query(`DELETE FROM ai_agent_evaluation_criteria WHERE agent_version_id = $1`, [v.id]);
        for (const c of dto.criteria) await em.query(`INSERT INTO ai_agent_evaluation_criteria (agent_version_id, criterion_code, role) VALUES ($1,$2,$3)`, [v.id, c.code, c.role]);
      }
      await this.rehash(em, v.id);
      await this.audit.log(em, { actorId: user.id, action: 'AI_AGENT_DRAFT_EDITED', entityType: 'ai_agent', entityId: id, after: { version: n, fields: Object.keys(dto) } });
      return v.id;
    }).then((vid) => this.versionView(vid));
  }

  async assignModels(id: string, n: number, dto: ModelAssignmentDto, user: AuthUser) {
    let checks: Awaited<ReturnType<AgentsAdminService['compatibility']>> = [];
    const vid = await this.ds.transaction(async (em) => {
      const { v } = await this.loadDraft(em, id, n);
      const next = { ...v, primary_model_id: dto.primaryModelId, fallback_model_ids: dto.fallbackModelIds ?? [], model_params: dto.modelParams ? { ...v.model_params, ...dto.modelParams } : v.model_params };
      checks = await this.assertCompatible([next.primary_model_id, ...next.fallback_model_ids], next);
      await em.query(`UPDATE ai_agent_versions SET primary_model_id = $2, fallback_model_ids = $3, model_params = $4 WHERE id = $1`, [v.id, next.primary_model_id, next.fallback_model_ids, JSON.stringify(next.model_params)]);
      await this.rehash(em, v.id);
      await this.audit.log(em, { actorId: user.id, action: 'AI_AGENT_MODELS_ASSIGNED', entityType: 'ai_agent', entityId: id, before: { primary: v.primary_model_id, fallbacks: v.fallback_model_ids }, after: { version: n, primary: next.primary_model_id, fallbacks: next.fallback_model_ids } });
      return v.id;
    });
    return { version: await this.versionView(vid), compatibility: checks };
  }

  async test(id: string, dto: AgentTestDto, user: AuthUser) {
    if (!!dto.sampleIdeaId === !!dto.ideaText) throw Errors.validation('Give either a sample idea or idea text.', [{ field: 'sampleIdeaId', issue: 'exactly one of sampleIdeaId / ideaText' }]);
    const a = await this.agent(id);
    if (a.status === 'ARCHIVED') throw Errors.conflict('AGENT_ARCHIVED', 'Archived agents cannot be tested.');
    let v: VersionRow;
    if (dto.versionNumber) v = await this.versionRow(id, dto.versionNumber);
    else {
      const [d] = await this.ds.query(`SELECT * FROM ai_agent_versions WHERE agent_id = $1 AND status = 'DRAFT'`, [id]);
      v = d ?? (a.current_version_id ? (await this.ds.query(`SELECT * FROM ai_agent_versions WHERE id = $1`, [a.current_version_id]))[0] : null);
      if (!v) throw Errors.notFound('Agent version');
    }
    const res = await this.orchestrator.testAgent(v.id, { ideaId: dto.sampleIdeaId, ideaText: dto.ideaText }, user.id);
    // Tie the test to the exact configuration it ran on, so later draft edits need a new test before publishing.
    if (res.executionId) await this.ds.query(`UPDATE ai_agent_executions SET test_input = test_input || jsonb_build_object('configHash', $2::text) WHERE id = $1`, [res.executionId, v.config_hash]);
    await this.ds.transaction((em) => this.audit.log(em, { actorId: user.id, action: 'AI_AGENT_TESTED', entityType: 'ai_agent', entityId: id, after: { version: v.version_number, outcome: res.outcome } }));
    return res;
  }

  async publish(id: string, n: number, dto: PublishDto, user: AuthUser) {
    const result = await this.ds.transaction(async (em) => {
      const { a, v } = await this.loadDraft(em, id, n);
      await this.assertCompatible([v.primary_model_id, ...v.fallback_model_ids], v);
      const tested = await this.hasPassingTest(v.id, v.config_hash);
      if (!tested && !dto.overrideReason) throw Errors.rule('AGENT_NOT_TESTED', 'Run a successful test on this draft before publishing, or give an override reason.');
      if (a.current_version_id) await em.query(`UPDATE ai_agent_versions SET status = 'SUPERSEDED' WHERE id = $1 AND status = 'PUBLISHED'`, [a.current_version_id]);
      await em.query(`UPDATE ai_agent_versions SET status = 'PUBLISHED', change_note = $2, published_by = $3, published_at = now() WHERE id = $1`, [v.id, dto.changeNote, user.id]);
      // A brand-new agent becomes active on its first tested publish (agent-model-management §3.2).
      const activate = a.status === 'DRAFT' && tested;
      await em.query(`UPDATE ai_agents SET current_version_id = $2, status = CASE WHEN $3 THEN 'ACTIVE'::agent_status ELSE status END, updated_by = $4, updated_at = now() WHERE id = $1`, [id, v.id, activate, user.id]);
      await this.audit.log(em, {
        actorId: user.id, action: dto.overrideReason ? 'AI_AGENT_PUBLISHED_WITHOUT_TEST' : 'AI_AGENT_PUBLISHED', entityType: 'ai_agent', entityId: id,
        after: { version: n, changeNote: dto.changeNote, overrideReason: dto.overrideReason ?? null, activated: activate },
      });
      return { activated: activate, tested };
    });
    return { ...result, agent: await this.detail(id) };
  }

  async activate(id: string, user: AuthUser) {
    await this.ds.transaction(async (em) => {
      const a = await this.agent(id, em);
      if (a.status === 'ARCHIVED') throw Errors.conflict('AGENT_ARCHIVED', 'Archived agents cannot be activated.');
      if (a.status === 'ACTIVE') return;
      if (!a.current_version_id) throw Errors.rule('AGENT_NOT_PUBLISHED', 'Publish a version before activating this agent.');
      if (!(await this.hasPassingTest(a.current_version_id, null))) throw Errors.rule('AGENT_NOT_TESTED', 'The current version has no successful test. Test it first.');
      await em.query(`UPDATE ai_agents SET status = 'ACTIVE', updated_by = $2, updated_at = now() WHERE id = $1`, [id, user.id]);
      await this.audit.log(em, { actorId: user.id, action: 'AI_AGENT_ACTIVATED', entityType: 'ai_agent', entityId: id, before: { status: a.status }, after: { status: 'ACTIVE' } });
    });
    return this.detail(id);
  }

  private async lossWarnings(em: EntityManager, a: AgentRow) {
    const gaps = await coverageGaps(em, { excludeAgentId: a.id });
    const before = await coverageGaps(em);
    const newGaps = gaps.filter((g) => !before.some((b) => b.categoryCode === g.categoryCode && b.criterionCode === g.criterionCode));
    const coverage: { code: string }[] = await em.query(`SELECT code FROM evaluation_criteria WHERE coverage_agent_id = $1 AND is_active`, [a.id]);
    const warnings = newGaps.map((g) => ({ code: 'MANDATORY_CRITERION_UNCOVERED', message: `${g.categoryName}: no active agent will cover ${g.criterionCode} as a primary criterion.`, ...g }));
    for (const c of coverage) warnings.push({ code: 'COVERAGE_AGENT_LOST', message: `This agent fills missing ${c.code} assessments. Assign another coverage agent.`, categoryCode: '', categoryName: '', criterionCode: c.code });
    if (a.kind === 'SYSTEM') warnings.push({ code: 'SYSTEM_STEP_FALLBACK', message: 'Without this system agent the pipeline uses its labelled non-AI fallback for this step.', categoryCode: '', categoryName: '', criterionCode: '' });
    return warnings;
  }

  async deactivate(id: string, dto: { reason?: string }, user: AuthUser) {
    let warnings: Awaited<ReturnType<AgentsAdminService['lossWarnings']>> = [];
    await this.ds.transaction(async (em) => {
      const a = await this.agent(id, em);
      if (a.status === 'ARCHIVED') throw Errors.conflict('AGENT_ARCHIVED', 'Archived agents cannot be changed.');
      if (a.status !== 'ACTIVE') throw Errors.conflict('AGENT_NOT_ACTIVE', 'Only active agents can be deactivated.');
      warnings = await this.lossWarnings(em, a);
      await em.query(`UPDATE ai_agents SET status = 'INACTIVE', updated_by = $2, updated_at = now() WHERE id = $1`, [id, user.id]);
      await this.audit.log(em, { actorId: user.id, action: 'AI_AGENT_DEACTIVATED', entityType: 'ai_agent', entityId: id, before: { status: 'ACTIVE' }, after: { status: 'INACTIVE', reason: dto.reason ?? null, warnings: warnings.map((w) => w.code) } });
    });
    return { agent: await this.detail(id), warnings };
  }

  async archive(id: string, dto: { reason?: string }, user: AuthUser) {
    let warnings: Awaited<ReturnType<AgentsAdminService['lossWarnings']>> = [];
    await this.ds.transaction(async (em) => {
      const a = await this.agent(id, em);
      if (a.status === 'ARCHIVED') return;
      if (a.kind === 'SYSTEM') throw Errors.rule('SYSTEM_AGENT_FIELD_LOCKED', 'System agents can be deactivated but not archived.');
      warnings = a.status === 'ACTIVE' ? await this.lossWarnings(em, a) : [];
      await em.query(`UPDATE ai_agents SET status = 'ARCHIVED', archived_at = now(), updated_by = $2, updated_at = now() WHERE id = $1`, [id, user.id]);
      await em.query(`DELETE FROM ai_agent_versions WHERE agent_id = $1 AND status = 'DRAFT'`, [id]);
      await this.audit.log(em, { actorId: user.id, action: 'AI_AGENT_ARCHIVED', entityType: 'ai_agent', entityId: id, before: { status: a.status }, after: { status: 'ARCHIVED', reason: dto.reason ?? null } });
    });
    return { agent: await this.detail(id), warnings };
  }

  async remove(id: string, user: AuthUser) {
    await this.ds.transaction(async (em) => {
      const a = await this.agent(id, em);
      if (a.kind === 'SYSTEM') throw Errors.conflict('AGENT_IN_USE', 'System agents cannot be deleted.');
      const [used] = await em.query(
        `SELECT 1 FROM ai_evaluation_run_agents WHERE agent_id = $1 UNION ALL
         SELECT 1 FROM ai_agent_executions e JOIN ai_agent_versions v ON v.id = e.agent_version_id WHERE v.agent_id = $1 AND e.purpose = 'EVALUATION' LIMIT 1`,
        [id],
      );
      if (used) throw Errors.conflict('AGENT_IN_USE', 'This agent has evaluation history. Archive it instead.');
      const [coverage] = await em.query(`SELECT code FROM evaluation_criteria WHERE coverage_agent_id = $1 LIMIT 1`, [id]);
      if (coverage) throw Errors.conflict('AGENT_IN_USE', `This agent is the coverage agent for ${coverage.code}. Assign another one first.`);
      await em.query(`UPDATE ai_agents SET current_version_id = NULL WHERE id = $1`, [id]);
      // Usage logs keep their cost history; their execution link is set to NULL by the foreign key.
      await em.query(`DELETE FROM ai_agent_executions WHERE agent_version_id IN (SELECT id FROM ai_agent_versions WHERE agent_id = $1)`, [id]);
      // Published versions are immutable but may be deleted with an agent that never ran.
      rowsOf(await em.query(`DELETE FROM ai_agents WHERE id = $1 RETURNING id`, [id]));
      await this.audit.log(em, { actorId: user.id, action: 'AI_AGENT_DELETED', entityType: 'ai_agent', entityId: id, before: { slug: a.slug, name: a.name } });
    });
  }
}
