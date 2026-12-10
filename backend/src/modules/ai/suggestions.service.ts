import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { AllModelsFailedError, ModelGatewayService } from './models/model-gateway.service';
import { IdeaForPrompt, suggestionsPrompt } from './prompts';
import { AiRegistryService } from './registry.service';
import { SuggestionOutput, SuggestionOutputT } from './schemas';

/**
 * Improvement suggestions (min-have 3, ai-architecture §6). Each element becomes one row the employee
 * can accept or dismiss. Without a model, template suggestions are derived from the evaluation and
 * labelled TEMPLATE_FALLBACK. No baseline numbers are ever invented.
 */
/** Suggestions the model writes without naming a specialist come from the improvement synthesizer itself (AC-19.1). */
const SYNTHESIZER_SLUG = 'improvement-synthesizer';

@Injectable()
export class SuggestionsService {
  constructor(
    private readonly ds: DataSource,
    private readonly gateway: ModelGatewayService,
    private readonly registry: AiRegistryService,
  ) {}

  async generate(ideaId: string, version: number, jobId: string | null, idea: IdeaForPrompt) {
    const [ev] = await this.ds.query(
      `SELECT id, summary, weaknesses, risks, clarification_questions, recommendations, evaluation_run_id, method FROM idea_evaluations WHERE idea_id = $1 AND is_current`,
      [ideaId],
    );
    const scores = ev
      ? await this.ds.query(`SELECT criterion_code, rating::float, rationale FROM evaluation_criterion_scores WHERE evaluation_id = $1 AND is_covered ORDER BY rating`, [ev.id])
      : [];
    const agentRecs = ev?.evaluation_run_id
      ? await this.ds.query(
          `SELECT a.slug AS agent, r.recommendations, r.concerns FROM ai_agent_results r JOIN ai_evaluation_run_agents ra ON ra.id = r.run_agent_id JOIN ai_agents a ON a.id = ra.agent_id WHERE ra.run_id = $1`,
          [ev.evaluation_run_id],
        )
      : [];
    const related = (
      await this.ds.query(
        `SELECT o.reference_code, o.title FROM idea_similarities s JOIN ideas o ON o.id = CASE WHEN s.idea_a_id = $1 THEN s.idea_b_id ELSE s.idea_a_id END
         WHERE (s.idea_a_id = $1 OR s.idea_b_id = $1) AND s.status <> 'DISMISSED' LIMIT 5`,
        [ideaId],
      )
    ).map((r: { reference_code: string; title: string }) => `${r.reference_code} ${r.title}`).join('\n');

    let out: SuggestionOutputT | null = null;
    let method: 'LLM' | 'TEMPLATE_FALLBACK' = 'TEMPLATE_FALLBACK';
    let agentVersionId: string | null = null;
    let modelId: string | null = null;
    const agent = await this.registry.systemAgent('improvement-synthesizer');
    const agentSlugs = new Set(agentRecs.map((r: { agent: string }) => r.agent));
    if (agent) {
      const { chain } = await this.registry.availableChain(agent);
      if (chain.length) {
        try {
          const res = await this.gateway.call({
            purpose: 'SUGGESTIONS', chain,
            ...suggestionsPrompt(agent.instructions, idea, { summary: ev?.summary, weakestCriteria: scores.slice(0, 3), risks: ev?.risks, clarificationQuestions: ev?.clarification_questions }, agentRecs, related),
            schemaName: 'improvement_suggestions', schema: SuggestionOutput,
            semanticCheck: (o) => [...o.refinements, ...o.edgeCases, ...o.risks].flatMap((x) => (x.sourceAgents ?? []).filter((s) => !agentSlugs.has(s)).map((s) => `unknown source agent ${s}`)),
            temperature: agent.modelParams.temperature ?? 0.3, maxOutputTokens: agent.modelParams.maxOutputTokens ?? 2500, timeoutMs: agent.timeoutMs, maxRetries: agent.maxRetries, ideaId,
          });
          out = res.output;
          method = 'LLM';
          agentVersionId = agent.versionId;
          modelId = res.modelId;
        } catch (e) {
          if (!(e instanceof AllModelsFailedError)) throw e;
        }
      }
    }
    const rows = out ? this.fromModel(out) : this.template(idea, ev, scores, agentRecs);
    await this.ds.transaction(async (em) => {
      await em.query(`DELETE FROM idea_suggestions WHERE idea_id = $1 AND idea_version_number = $2 AND status = 'PROPOSED'`, [ideaId, version]);
      for (const r of rows) {
        await em.query(
          `INSERT INTO idea_suggestions (idea_id, ai_job_id, idea_version_number, category, title, body, details, priority, source_agent_slugs, method, agent_version_id, model_id)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
          [ideaId, jobId, version, r.category, r.title.slice(0, 120), r.body.slice(0, 1500), r.details ? JSON.stringify(r.details) : null, r.priority, r.sourceAgents?.length ? r.sourceAgents : method === 'LLM' ? [SYNTHESIZER_SLUG] : [], method, agentVersionId, modelId],
        );
      }
    });
    return { method, count: rows.length };
  }

  private fromModel(o: SuggestionOutputT): SuggestionRow[] {
    const rows: SuggestionRow[] = [];
    if (o.improvedProblemStatement.trim()) rows.push({ category: 'PROBLEM_STATEMENT', title: 'Sharper problem statement', body: o.improvedProblemStatement, priority: 'HIGH', details: { proposed: o.improvedProblemStatement } });
    rows.push({
      category: 'MVP_SCOPE', title: `MVP in about ${o.mvpScope.suggestedTimeboxWeeks} weeks`, priority: 'HIGH',
      body: `In scope: ${o.mvpScope.inScope.join('; ')}.${o.mvpScope.outOfScope.length ? ` Out of scope: ${o.mvpScope.outOfScope.join('; ')}.` : ''} First pilot: ${o.mvpScope.firstPilotGroup}.`,
      details: o.mvpScope,
    });
    for (const e of o.edgeCases) rows.push({ category: 'EDGE_CASE', title: e.case, body: e.handling, priority: 'MEDIUM', sourceAgents: e.sourceAgents });
    for (const r of o.risks) rows.push({ category: 'RISK', title: r.risk, body: r.mitigation, priority: r.severity === 'HIGH' ? 'HIGH' : r.severity === 'MEDIUM' ? 'MEDIUM' : 'LOW', sourceAgents: r.sourceAgents, details: { severity: r.severity } });
    for (const m of o.successMetrics) rows.push({ category: 'SUCCESS_METRIC', title: m.name, body: `Target: ${m.target}. Measure: ${m.measurementMethod}. Baseline: ${m.baselineHint}`, priority: 'MEDIUM', details: m });
    for (const r of o.refinements) rows.push({ category: 'REFINEMENT', title: r.title, body: r.detail, priority: r.priority, sourceAgents: r.sourceAgents });
    for (const q of o.clarificationQuestions) rows.push({ category: 'CLARIFICATION_QUESTION', title: q, body: 'Answering this in the idea will make the evaluation more reliable.', priority: 'HIGH' });
    return rows;
  }

  private template(idea: IdeaForPrompt, ev: { recommendations?: { title: string; detail: string; priority: string; sourceAgents?: string[] }[]; clarification_questions?: string[]; risks?: { risk: string; mitigation: string; severity: string; sourceAgents?: string[] }[] } | undefined, scores: { criterion_code: string; rationale: string }[], agentRecs: { agent: string; recommendations: { title: string; detail: string; priority: string }[] }[]): SuggestionRow[] {
    const rows: SuggestionRow[] = [];
    for (const q of ev?.clarification_questions ?? []) rows.push({ category: 'CLARIFICATION_QUESTION', title: q, body: 'Answering this in the idea will make the evaluation more reliable.', priority: 'HIGH' });
    for (const r of agentRecs.flatMap((a) => a.recommendations.map((x) => ({ ...x, agent: a.agent }))).slice(0, 5)) {
      rows.push({ category: 'REFINEMENT', title: r.title, body: r.detail, priority: (r.priority as SuggestionRow['priority']) ?? 'MEDIUM', sourceAgents: [r.agent] });
    }
    for (const r of (ev?.risks ?? []).slice(0, 3)) rows.push({ category: 'RISK', title: r.risk, body: r.mitigation, priority: r.severity === 'HIGH' ? 'HIGH' : 'MEDIUM', sourceAgents: r.sourceAgents });
    const weakest = scores[0];
    if (weakest) rows.push({ category: 'REFINEMENT', title: `Strengthen ${weakest.criterion_code.toLowerCase().replace('_', ' ')}`, body: 'This is the weakest-rated area. Add detail or narrow the scope to address it.', priority: 'MEDIUM' });
    rows.push({
      category: 'SUCCESS_METRIC', title: 'Define how success will be measured', priority: 'MEDIUM',
      body: 'Pick one measurable outcome, record its current value before you start, and set a relative target (for example, a percentage reduction).',
      details: { name: 'Primary outcome', unit: 'to be defined', baselineHint: 'Measure the current value before the pilot starts', target: 'Relative improvement vs baseline', measurementMethod: 'Agree the data source with the implementation owner' },
    });
    rows.push({ category: 'MVP_SCOPE', title: 'Start with a small pilot', body: `Pilot "${idea.title}" with one team first, then decide on a wider rollout based on the measured result.`, priority: 'MEDIUM' });
    return rows;
  }
}

interface SuggestionRow {
  category: 'PROBLEM_STATEMENT' | 'MVP_SCOPE' | 'EDGE_CASE' | 'RISK' | 'SUCCESS_METRIC' | 'REFINEMENT' | 'CLARIFICATION_QUESTION';
  title: string;
  body: string;
  priority: 'HIGH' | 'MEDIUM' | 'LOW';
  details?: unknown;
  sourceAgents?: string[];
}
