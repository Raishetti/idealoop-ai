import { createHash } from 'crypto';
import { EntityManager } from 'typeorm';
import { AgentEvaluationBody } from '../../modules/ai/schemas';
import config from './ai-config.json';

/** Rubric anchors 1–5 (evaluation-criteria §2). */
const CRITERIA: Record<string, { name: string; description: string; rubric: Record<string, string> }> = {
  BUSINESS_IMPACT: {
    name: 'Business impact', description: 'How much value the idea creates if it works: who benefits, how much, how measurably.',
    rubric: { '1': 'Benefit vague or limited to the comfort of a few people', '2': 'Small benefit for one team, not quantified', '3': 'Measurable benefit for one team or process', '4': 'Quantified benefit for several teams or a key business process', '5': 'Quantified, significant benefit across teams, or materially reduces regulatory or financial risk' },
  },
  FEASIBILITY: {
    name: 'Feasibility', description: 'Whether it can be done here: technology maturity, dependencies, access and approvals. Not size (cost/effort) or intricacy (complexity).',
    rubric: { '1': 'Unclear mechanism, unproven technology or blocked by major dependencies', '2': 'Plausible but depends on approvals, data or technology we lack', '3': 'Achievable with known technology but notable unknowns', '4': 'Clear mechanism, mature technology, minor dependencies', '5': 'Clear mechanism using available tools, few dependencies' },
  },
  COST_EFFORT: {
    name: 'Cost / effort', description: 'How long and how expensive (5 = cheapest and fastest).',
    rubric: { '1': 'Multi-quarter effort, significant spend or new infrastructure', '2': 'One to two quarters for a team, or notable spend', '3': 'Several weeks for a small team, moderate spend', '4': 'Two to four weeks for one or two people, low spend', '5': 'Days to a couple of weeks, negligible spend, reuses existing systems' },
  },
  STRATEGIC_ALIGNMENT: {
    name: 'Strategic alignment', description: 'How directly it advances the active strategic themes (name them).',
    rubric: { '1': 'No link to any active theme', '2': 'Weak or incidental link to one theme', '3': 'Indirectly supports one theme', '4': 'Directly advances one theme', '5': 'Directly advances two or more themes' },
  },
  TECHNICAL_COMPLEXITY: {
    name: 'Technical complexity', description: 'How intricate the solution is (5 = most complex; inverted in the score).',
    rubric: { '1': 'Configuration, purchase or a small script', '2': 'A small tool or bot using well-known APIs', '3': 'A new service or integration with known patterns', '4': 'Several integrations or demanding reliability/performance needs', '5': 'Novel algorithms, many integrations or hard non-functional requirements' },
  },
  RISK_LEVEL: {
    name: 'Risk level', description: 'Risk of implementing the idea (5 = highest; inverted in the score). Not the risk the idea removes.',
    rubric: { '1': 'Negligible and easily reversible', '2': 'Minor risks, easily mitigated', '3': 'Moderate risks with known mitigations', '4': 'Significant security, compliance, data or operational risk needing controls', '5': 'Serious risk of breach, regulatory issue or major outage' },
  },
};

const CAPABILITIES = { structuredOutput: 'TOOL_USE', supportsSystemPrompt: true, supportsTemperature: true, temperatureRange: [0, 1], maxContextTokens: 200000, maxOutputTokens: 8192 };
const hash = (o: unknown) => createHash('sha256').update(JSON.stringify(o)).digest('hex');

interface AgentCfg {
  slug: string; name: string; kind: 'EVALUATOR' | 'SYSTEM'; baseline: boolean; priority: number; tier: string;
  criteria: Record<string, 'PRIMARY' | 'SUPPORTING'>; context: string[]; responsibilities: string; instructions: string;
  outputSchema: string; customFindings: unknown[]; temperature?: number; timeoutMs?: number; maxRetries?: number;
}

/**
 * Bootstraps the AI registry from environment variables (model-configuration-requirements §1). Model
 * identifiers come only from env; nothing is hard-coded. Re-running is idempotent.
 */
export async function seedAiConfig(em: EntityManager, env: NodeJS.ProcessEnv) {
  const upsertProvider = async (key: string, name: string, adapter: string, envVar: string | null, baseUrl: string | null, rpm: number | null) => {
    const [p] = await em.query(
      `INSERT INTO ai_providers (key, display_name, adapter_type, base_url, credential_source, credential_env_var, rate_limit_rpm)
       VALUES ($1,$2,$3,$4,'ENV',$5,$6) ON CONFLICT (key) DO UPDATE SET display_name = EXCLUDED.display_name RETURNING id`,
      [key, name, adapter, baseUrl, envVar, rpm],
    );
    return p.id as string;
  };
  const upsertModel = async (providerId: string, key: string, name: string, tier: string, caps = CAPABILITIES) => {
    const [m] = await em.query(
      `INSERT INTO ai_models (provider_id, model_key, display_name, tier, capabilities) VALUES ($1,$2,$3,$4,$5)
       ON CONFLICT (provider_id, model_key) DO UPDATE SET tier = EXCLUDED.tier RETURNING id`,
      [providerId, key, name, tier, JSON.stringify(caps)],
    );
    return m.id as string;
  };

  const fakeProvider = await upsertProvider('fake', 'Fake (tests only)', 'FAKE', null, null, null);
  const fakeModel = await upsertModel(fakeProvider, 'fake-model', 'Fake model', 'FAKE');
  let reasoning = fakeModel;
  let economical = fakeModel;
  const fallbacks: string[] = [];
  const provider = env.LLM_PROVIDER ?? 'none';
  if ((provider === 'anthropic' || provider === 'openai-compatible' || provider === 'gemini' || provider === 'grok' || provider === 'openrouter') && env.LLM_MODEL) {
    const isAnthropic = provider === 'anthropic';
    const isGemini = provider === 'gemini';
    const isGrok = provider === 'grok';
    const isOpenRouter = provider === 'openrouter';
    const pid = isAnthropic
      ? await upsertProvider('anthropic-main', 'Anthropic', 'ANTHROPIC', env.LLM_API_KEY_ENV ?? 'ANTHROPIC_API_KEY', env.LLM_BASE_URL ?? null, 50)
      : isGemini
        ? await upsertProvider('gemini-main', 'Google Gemini', 'GEMINI', env.LLM_API_KEY_ENV ?? 'GEMINI_API_KEY', env.LLM_BASE_URL ?? null, 15)
        : isGrok
          ? await upsertProvider('grok-main', 'Grok (xAI)', 'GROK', env.LLM_API_KEY_ENV ?? 'GROK_API_KEY', env.LLM_BASE_URL ?? 'https://api.x.ai/v1', 30)
          : isOpenRouter
            ? await upsertProvider('openrouter-main', 'OpenRouter', 'OPENROUTER', env.LLM_API_KEY_ENV ?? 'OPENROUTER_API_KEY', env.LLM_BASE_URL ?? 'https://openrouter.ai/api/v1', 20)
            : await upsertProvider('openai-compatible-main', 'OpenAI-compatible', 'OPENAI_COMPATIBLE', env.LLM_API_KEY_ENV ?? 'LLM_API_KEY', env.LLM_BASE_URL ?? null, 50);
    const caps = isAnthropic
      ? CAPABILITIES
      : isGemini
        ? { ...CAPABILITIES, structuredOutput: 'JSON_SCHEMA', maxContextTokens: 1000000 }
        : { ...CAPABILITIES, structuredOutput: 'JSON_PROMPT' };
    reasoning = await upsertModel(pid, env.LLM_MODEL, `Reasoning model (${env.LLM_MODEL})`, 'REASONING', caps);
    economical = env.LLM_ECONOMICAL_MODEL && env.LLM_ECONOMICAL_MODEL !== env.LLM_MODEL ? await upsertModel(pid, env.LLM_ECONOMICAL_MODEL, `Economical model (${env.LLM_ECONOMICAL_MODEL})`, 'ECONOMICAL', caps) : reasoning;
  } else if (provider === 'fake') {
    reasoning = economical = fakeModel;
  }
  if (env.LLM_FALLBACK_PROVIDER === 'openai-compatible' && env.LLM_FALLBACK_MODEL) {
    const pid = await upsertProvider('openai-compatible-fallback', 'Fallback provider (OpenAI-compatible)', 'OPENAI_COMPATIBLE', env.LLM_FALLBACK_API_KEY_ENV ?? 'LLM_FALLBACK_API_KEY', env.LLM_FALLBACK_BASE_URL ?? null, 30);
    fallbacks.push(await upsertModel(pid, env.LLM_FALLBACK_MODEL, `Fallback model (${env.LLM_FALLBACK_MODEL})`, 'REASONING', { ...CAPABILITIES, structuredOutput: 'JSON_SCHEMA' }));
  }

  // Criteria (coverage agents set after agents exist).
  for (const [i, c] of config.criteria.entries()) {
    const d = CRITERIA[c.code];
    await em.query(
      `INSERT INTO evaluation_criteria (code, name, description, rubric, weight, higher_is_better, display_order) VALUES ($1,$2,$3,$4,$5,$6,$7)
       ON CONFLICT (code) DO NOTHING`,
      [c.code, d.name, d.description, JSON.stringify(d.rubric), c.weight, c.higherIsBetter, i + 1],
    );
  }

  // Agents with a published v1 and a recorded schema self-test (AG-04).
  const agentIds: Record<string, string> = {};
  for (const a of config.agents as unknown as AgentCfg[]) {
    const primary = a.tier === 'ECONOMICAL' ? economical : reasoning;
    const chain = [...new Set([a.tier === 'ECONOMICAL' ? reasoning : economical, ...fallbacks])].filter((m) => m !== primary).slice(0, 3);
    const [existing] = await em.query(`SELECT id FROM ai_agents WHERE slug = $1`, [a.slug]);
    if (existing) {
      agentIds[a.slug] = existing.id;
      if (primary !== fakeModel) {
        await em.query(
          `UPDATE ai_agent_versions SET primary_model_id = $2, fallback_model_ids = $3 WHERE agent_id = $1 AND primary_model_id = $4`,
          [existing.id, primary, chain, fakeModel],
        );
      }
      continue;
    }
    const [agent] = await em.query(
      `INSERT INTO ai_agents (slug, name, description, kind, status, is_baseline, priority) VALUES ($1,$2,$3,$4,'ACTIVE',$5,$6) RETURNING id`,
      [a.slug, a.name, a.responsibilities, a.kind, a.baseline, a.priority],
    );
    agentIds[a.slug] = agent.id;
    const isSystem = a.kind === 'SYSTEM';
    const params = { temperature: a.temperature ?? 0.2, maxOutputTokens: isSystem ? (a.slug === 'improvement-synthesizer' ? 3000 : a.slug === 'duplicate-adjudicator' ? 2500 : a.slug === 'category-classifier' ? 1500 : 2500) : 2500 };
    const contextSources = isSystem ? [] : a.context;
    const cfgForHash = { responsibilities: a.responsibilities, instructions: a.instructions, contextSources, schema: a.outputSchema, custom: a.customFindings, primary, chain, params };
    const [v] = await em.query(
      `INSERT INTO ai_agent_versions (agent_id, version_number, status, responsibilities, system_instructions, context_sources, output_schema_key, custom_findings_fields,
          primary_model_id, fallback_model_ids, model_params, timeout_ms, max_retries, change_note, config_hash, published_at)
       VALUES ($1, 1, 'PUBLISHED', $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 'Initial version (seed)', $12, now()) RETURNING id`,
      [agent.id, a.responsibilities, a.instructions, contextSources, a.outputSchema, JSON.stringify(a.customFindings ?? []), primary, chain, JSON.stringify(params),
        a.timeoutMs ?? 30000, a.maxRetries ?? 2, hash(cfgForHash)],
    );
    for (const [code, role] of Object.entries(a.criteria)) {
      await em.query(`INSERT INTO ai_agent_evaluation_criteria (agent_version_id, criterion_code, role) VALUES ($1,$2,$3)`, [v.id, code, role]);
    }
    await em.query(`UPDATE ai_agents SET current_version_id = $2 WHERE id = $1`, [agent.id, v.id]);
    if (!isSystem) {
      // Schema self-test: a deterministic sample output for this version's criteria must pass the output contract.
      const sample = {
        criterionAssessments: Object.keys(a.criteria).map((code) => ({ code, rating: 3, rationale: 'Schema self-test sample assessment text.', evidence: [], assumptions: [] })),
        informationSufficiency: 'SUFFICIENT', summary: 'Schema self-test sample.', strengths: [], concerns: [], risks: [], recommendations: [],
        advisoryRecommendation: 'PROCEED', clarificationQuestions: [],
      };
      const ok = AgentEvaluationBody.safeParse(sample).success;
      await em.query(
        `INSERT INTO ai_agent_executions (purpose, agent_version_id, model_id, attempt_number, outcome, test_input, raw_output, latency_ms, finished_at)
         VALUES ('TEST', $1, $2, 1, $3, $4, $5, 0, now())`,
        [v.id, fakeModel, ok ? 'SUCCEEDED' : 'INVALID_OUTPUT', JSON.stringify({ seed: true, note: 'Output-schema self-test at seed time (no model call)' }), JSON.stringify(sample)],
      );
    }
  }
  for (const c of config.criteria) {
    await em.query(`UPDATE evaluation_criteria SET coverage_agent_id = $2 WHERE code = $1 AND coverage_agent_id IS NULL`, [c.code, agentIds[c.coverageAgent]]);
  }

  // Categories and mappings (category-mapping.md).
  for (const [i, c] of config.categories.entries()) {
    const deptIds = (await em.query(`SELECT id FROM departments WHERE code = ANY($1)`, [c.defaultFor])).map((d: { id: string }) => d.id);
    const [cat] = await em.query(
      `INSERT INTO idea_categories (code, name, description, keywords, department_priors, default_for_department_ids, selection_mode, mandatory_criteria, display_order)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name RETURNING id`,
      [c.code, c.name, c.description, c.keywords, JSON.stringify(c.departmentPriors), deptIds, c.selectionMode, c.mandatoryCriteria, i + 1],
    );
    for (const [slug, role] of Object.entries(c.agents)) {
      await em.query(`INSERT INTO ai_agent_categories (category_id, agent_id, role) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING`, [cat.id, agentIds[slug], role]);
    }
  }
  return { reasoning, economical, fakeModel, provider };
}
