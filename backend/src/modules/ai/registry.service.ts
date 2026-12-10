import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { ModelGatewayService, ModelRow } from './models/model-gateway.service';

export interface AgentVersionRow {
  agentId: string;
  slug: string;
  name: string;
  kind: 'EVALUATOR' | 'SYSTEM';
  priority: number;
  isBaseline: boolean;
  versionId: string;
  versionNumber: number;
  responsibilities: string;
  instructions: string;
  contextSources: string[];
  outputSchemaKey: string;
  customFields: { key: string; label: string; type: string; options?: string[]; required?: boolean }[];
  primaryModelId: string;
  fallbackModelIds: string[];
  modelParams: { temperature?: number; maxOutputTokens?: number };
  timeoutMs: number;
  maxRetries: number;
  criteria: Record<string, 'PRIMARY' | 'SUPPORTING'>;
}

export interface CriterionRow {
  code: string;
  name: string;
  description: string;
  rubric: Record<string, string>;
  weight: number;
  higherIsBetter: boolean;
  coverageAgentSlug: string | null;
  displayOrder: number;
}

export interface CategoryRow {
  id: string;
  code: string;
  name: string;
  description: string;
  keywords: string[];
  departmentPriors: Record<string, number>;
  defaultForDepartmentIds: string[];
  selectionMode: 'AUTOMATIC' | 'HYBRID';
  mandatoryCriteria: string[];
  agents: { slug: string; role: 'MANDATORY' | 'DEFAULT' | 'OPTIONAL' }[];
}

const VERSION_SELECT = `
  SELECT a.id AS "agentId", a.slug, a.name, a.kind, a.priority, a.is_baseline AS "isBaseline",
         v.id AS "versionId", v.version_number AS "versionNumber", v.responsibilities, v.system_instructions AS instructions,
         v.context_sources AS "contextSources", v.output_schema_key AS "outputSchemaKey", v.custom_findings_fields AS "customFields",
         v.primary_model_id AS "primaryModelId", v.fallback_model_ids AS "fallbackModelIds", v.model_params AS "modelParams",
         v.timeout_ms AS "timeoutMs", v.max_retries AS "maxRetries",
         COALESCE((SELECT json_object_agg(c.criterion_code, c.role) FROM ai_agent_evaluation_criteria c WHERE c.agent_version_id = v.id), '{}') AS criteria
  FROM ai_agents a JOIN ai_agent_versions v ON v.id = %VERSION%`;

/** Read side of the agent / model / category registry used by the orchestration engine. */
@Injectable()
export class AiRegistryService {
  constructor(
    private readonly ds: DataSource,
    private readonly gateway: ModelGatewayService,
  ) {}

  async criteria(): Promise<CriterionRow[]> {
    return this.ds.query(
      `SELECT c.code, c.name, c.description, c.rubric, c.weight::float AS weight, c.higher_is_better AS "higherIsBetter",
              a.slug AS "coverageAgentSlug", c.display_order AS "displayOrder"
       FROM evaluation_criteria c LEFT JOIN ai_agents a ON a.id = c.coverage_agent_id WHERE c.is_active ORDER BY c.display_order`,
    );
  }

  /** Active evaluators with their current published version. */
  async evaluators(): Promise<AgentVersionRow[]> {
    return this.ds.query(`${VERSION_SELECT.replace('%VERSION%', 'a.current_version_id')} WHERE a.kind = 'EVALUATOR' AND a.status = 'ACTIVE'`);
  }

  async versionById(versionId: string): Promise<AgentVersionRow> {
    const [row] = await this.ds.query(`${VERSION_SELECT.replace('%VERSION%', '$1')} WHERE v.agent_id = a.id`, [versionId]);
    return row;
  }

  async systemAgent(slug: string): Promise<AgentVersionRow | null> {
    const [row] = await this.ds.query(
      `${VERSION_SELECT.replace('%VERSION%', 'a.current_version_id')} WHERE a.slug = $1 AND a.status = 'ACTIVE'`,
      [slug],
    );
    return row ?? null;
  }

  async categories(): Promise<CategoryRow[]> {
    return this.ds.query(
      `SELECT c.id, c.code, c.name, c.description, c.keywords, c.department_priors AS "departmentPriors",
              c.default_for_department_ids AS "defaultForDepartmentIds", c.selection_mode AS "selectionMode", c.mandatory_criteria AS "mandatoryCriteria",
              COALESCE((SELECT json_agg(json_build_object('slug', a.slug, 'role', m.role)) FROM ai_agent_categories m JOIN ai_agents a ON a.id = m.agent_id WHERE m.category_id = c.id), '[]') AS agents
       FROM idea_categories c WHERE c.is_active ORDER BY c.display_order`,
    );
  }

  /** Model chain with only currently available models (MC-03). */
  async availableChain(v: Pick<AgentVersionRow, 'primaryModelId' | 'fallbackModelIds'>): Promise<{ chain: string[]; reasons: string[] }> {
    const ids = [v.primaryModelId, ...v.fallbackModelIds];
    const models = await this.gateway.loadModels(ids);
    const chain: string[] = [];
    const reasons: string[] = [];
    for (const id of ids) {
      const m = models.get(id);
      if (!m) continue;
      const a = await this.gateway.isAvailable(m);
      if (a.ok) chain.push(id);
      else reasons.push(`${m.display_name}: ${a.reason}`);
    }
    return { chain, reasons };
  }

  /** True when at least one evaluator could run now (otherwise the pipeline goes straight to the heuristic). */
  async anyEvaluatorRunnable(): Promise<boolean> {
    for (const v of await this.evaluators()) if ((await this.availableChain(v)).chain.length) return true;
    return false;
  }

  /** Model compatibility for an intended use (agent-model-management §5, MC-01). */
  static compatibility(m: Pick<ModelRow, 'capabilities' | 'status'>, use: { needsTemperature?: number; maxOutputTokens: number; minContext: number }): string[] {
    const problems: string[] = [];
    const c = m.capabilities ?? {};
    if (!c.structuredOutput) problems.push('structured output not supported');
    if (use.needsTemperature !== undefined) {
      if (c.supportsTemperature === false) problems.push('temperature not supported');
      const [lo, hi] = c.temperatureRange ?? [0, 1];
      if (use.needsTemperature < lo || use.needsTemperature > hi) problems.push(`temperature must be within ${lo}–${hi}`);
    }
    if ((c.maxOutputTokens ?? 0) < use.maxOutputTokens) problems.push(`max output ${c.maxOutputTokens ?? 0} < required ${use.maxOutputTokens}`);
    if ((c.maxContextTokens ?? 0) < use.minContext) problems.push(`context ${c.maxContextTokens ?? 0} < required ${use.minContext}`);
    return problems;
  }
}
