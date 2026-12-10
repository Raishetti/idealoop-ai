import { Injectable, Logger } from '@nestjs/common';
import pLimit from 'p-limit';
import { DataSource, EntityManager } from 'typeorm';
import { Errors } from '../../common/errors';
import { SettingsService } from '../../core/settings.service';
import { rowsOf } from '../../core/sql';
import { ClassificationResult, ClassificationService, IdeaForClassification } from './classification.service';
import { AgentResultInput, AggregationOutput, CriterionDef, PlannedAgent, aggregate } from './engine/aggregation';
import { heuristicEvaluation } from './engine/heuristic';
import { SelAgent, SelectionReason, selectAgents } from './engine/selection';
import { informationCompleteness, isGrounded } from './engine/text';
import { AllModelsFailedError, AttemptRecord, ModelGatewayService } from './models/model-gateway.service';
import { agentEvaluationPrompt, synthesisPrompt } from './prompts';
import { AgentVersionRow, AiRegistryService, CriterionRow } from './registry.service';
import { AgentEvaluation, AgentEvaluationBody, EvaluationSynthesis, EvaluationSynthesisOut } from './schemas';

export type RunMode = 'AUTOMATIC' | 'HYBRID' | 'MANUAL';
export type RunTrigger = 'SUBMISSION' | 'RESUBMISSION' | 'MANUAL_RERUN' | 'CATEGORY_CHANGE';

export interface PlanRequest {
  ideaId: string;
  versionNumber: number;
  trigger: RunTrigger;
  mode: RunMode;
  jobId?: string | null;
  requestedBy?: string | null;
  forceReclassify?: boolean;
  /** HYBRID/MANUAL adjustments by an authorised user */
  addAgents?: string[];
  removeAgents?: string[];
  manualAgents?: string[];
  acknowledgeCoverageGaps?: boolean;
  overrideReason?: string;
  rerunReasonCode?: string;
  startImmediately?: boolean;
}

export interface PlanPreview {
  mode: RunMode;
  modeUpgradedReason: string | null;
  classification: ClassificationResult;
  agents: { slug: string; name: string; reasons: SelectionReason[]; isMandatory: boolean; versionNumber: number; modelChain: string[] }[];
  excluded: { slug: string; reason: string }[];
  suggestedExtras: { slug: string; name: string }[];
  limitExceeded: boolean;
  uncoveredCriteria: string[];
  reducedScope: boolean;
  estimate: { llmCalls: number; estimatedCost: number | null; currency: string | null };
}

interface IdeaContext extends IdeaForClassification {
  submitterId: string;
  departmentDescription: string | null;
}

const SEVERITY_ORDER = { HIGH: 0, MEDIUM: 1, LOW: 2 } as const;

@Injectable()
export class EvaluationOrchestrator {
  private readonly logger = new Logger('Orchestrator');

  constructor(
    private readonly ds: DataSource,
    private readonly registry: AiRegistryService,
    private readonly gateway: ModelGatewayService,
    private readonly classification: ClassificationService,
    private readonly settings: SettingsService,
  ) {}

  // ───────────────────────── context ─────────────────────────
  async ideaContext(ideaId: string, versionNumber: number): Promise<IdeaContext> {
    const [r] = await this.ds.query(
      `SELECT i.id, i.reference_code, v.title, v.description, v.problem_statement, v.proposed_solution, v.expected_impact, v.target_users,
              i.estimated_effort, i.department_id, i.submitter_id, i.suggested_category_ids, d.code AS dept_code, d.name AS dept_name, d.description AS dept_desc
       FROM ideas i JOIN idea_versions v ON v.idea_id = i.id AND v.version_number = $2 JOIN departments d ON d.id = i.department_id WHERE i.id = $1`,
      [ideaId, versionNumber],
    );
    if (!r) throw Errors.notFound('Idea version');
    return {
      id: r.id, referenceCode: r.reference_code, versionNumber, title: r.title, description: r.description, problemStatement: r.problem_statement,
      proposedSolution: r.proposed_solution, expectedImpact: r.expected_impact, targetUsers: r.target_users, estimatedEffort: r.estimated_effort,
      department: r.dept_name, departmentId: r.department_id, departmentCode: r.dept_code, departmentDescription: r.dept_desc,
      categoryHints: r.suggested_category_ids ?? [], submitterId: r.submitter_id,
    };
  }

  private async eligibleEvaluators(): Promise<{ versions: Map<string, AgentVersionRow>; sel: Map<string, SelAgent>; chains: Map<string, string[]> }> {
    const versions = new Map<string, AgentVersionRow>();
    const sel = new Map<string, SelAgent>();
    const chains = new Map<string, string[]>();
    for (const v of await this.registry.evaluators()) {
      const { chain, reasons } = await this.registry.availableChain(v);
      versions.set(v.slug, v);
      chains.set(v.slug, chain);
      sel.set(v.slug, { slug: v.slug, name: v.name, priority: v.priority, isBaseline: v.isBaseline, criteria: v.criteria, eligible: chain.length > 0, ineligibleReason: chain.length ? undefined : `no available model (${reasons.join('; ') || 'none configured'})` });
    }
    return { versions, sel, chains };
  }

  // ───────────────────────── planning ─────────────────────────
  async preview(req: PlanRequest, classification?: ClassificationResult): Promise<PlanPreview> {
    const idea = await this.ideaContext(req.ideaId, req.versionNumber);
    const cls = classification ?? (await this.classification.classify(idea, { forceReclassify: req.forceReclassify, llmAllowed: true }));
    const cats = await this.registry.categories();
    const criteria = await this.registry.criteria();
    const { versions, sel, chains } = await this.eligibleEvaluators();

    let mode = req.mode;
    let modeUpgradedReason: string | null = null;
    const chosenCats = cats.filter((c) => cls.categories.some((x) => x.code === c.code));
    if (mode === 'AUTOMATIC' && cls.status === 'UNCERTAIN') {
      mode = 'HYBRID';
      modeUpgradedReason = 'Classification uncertain';
    } else if (mode === 'AUTOMATIC' && chosenCats.some((c) => c.selectionMode === 'HYBRID')) {
      mode = 'HYBRID';
      modeUpgradedReason = `Category ${chosenCats.find((c) => c.selectionMode === 'HYBRID')!.name} requires confirmation`;
    }
    const maxAgents = mode === 'AUTOMATIC' ? await this.settings.get('selection.max_agents') : await this.settings.get('selection.max_agents_manual');
    const out = selectAgents({
      categories: cls.categories.map((c) => ({ code: c.code, confidence: c.confidence, agents: cats.find((x) => x.code === c.code)?.agents ?? [] })),
      agents: sel,
      criteria: criteria.map((c) => ({ code: c.code, coverageAgent: c.coverageAgentSlug })),
      maxAgents,
    });
    let plan = out.plan.map((p) => ({ ...p }));
    const excluded = [...out.excluded];

    // HYBRID / MANUAL adjustments (BR-C04, BR-C08).
    if (req.mode === 'MANUAL' && req.manualAgents) {
      const keep = new Map(plan.map((p) => [p.slug, p]));
      plan = req.manualAgents.map((slug) => keep.get(slug) ?? { slug, reasons: [{ type: 'MANUAL', addedBy: req.requestedBy ?? undefined }], isMandatory: false, isProtected: false, score: 0 });
      for (const p of out.plan) if (!req.manualAgents.includes(p.slug)) excluded.push({ slug: p.slug, reason: 'removed by user' });
    }
    for (const slug of req.addAgents ?? []) {
      if (!plan.find((p) => p.slug === slug)) {
        plan.push({ slug, reasons: [{ type: 'MANUAL', addedBy: req.requestedBy ?? undefined }], isMandatory: false, isProtected: false, score: 0 });
        const i = excluded.findIndex((e) => e.slug === slug);
        if (i >= 0) excluded.splice(i, 1);
      }
    }
    for (const slug of req.removeAgents ?? []) {
      const i = plan.findIndex((p) => p.slug === slug);
      if (i >= 0) {
        plan.splice(i, 1);
        excluded.push({ slug, reason: 'removed by user' });
      }
    }
    for (const p of plan) {
      const a = sel.get(p.slug);
      if (!a) throw Errors.validation(`Unknown or inactive agent ${p.slug}.`);
      if (!a.eligible) throw Errors.rule('AGENT_NOT_AVAILABLE', `${a.name} has no available model.`);
    }
    if (!plan.length) throw Errors.rule('NO_AGENTS', 'Choose at least one specialist.');
    if (plan.length > maxAgents && (req.addAgents?.length || req.manualAgents)) {
      throw Errors.rule('AGENT_LIMIT', `At most ${maxAgents} specialists can run in ${mode.toLowerCase()} mode.`);
    }
    const removedProtected = out.plan.filter((p) => p.isProtected && !plan.find((x) => x.slug === p.slug));
    const uncovered = criteria.filter((k) => !plan.some((p) => sel.get(p.slug)?.criteria[k.code] === 'PRIMARY')).map((k) => k.code);
    const reducedScope = removedProtected.length > 0 || (uncovered.length > 0 && req.mode !== 'AUTOMATIC');
    if (reducedScope && req.mode !== 'AUTOMATIC' && !req.acknowledgeCoverageGaps) {
      throw Errors.rule('COVERAGE_GAPS_NOT_ACKNOWLEDGED', `This removes required coverage (${[...new Set([...removedProtected.map((p) => p.slug), ...uncovered])].join(', ')}). Acknowledge the gaps and give a reason to continue.`, uncovered.map((c) => ({ field: 'criteria', issue: c })));
    }

    // Estimate (plan preview shows cost; MC: pricing may be missing → null).
    const models = await this.gateway.loadModels([...new Set(plan.map((p) => chains.get(p.slug)![0]))]);
    let cost = 0;
    let priced = true;
    let currency: string | null = null;
    for (const p of plan) {
      const m = models.get(chains.get(p.slug)![0]);
      if (!m?.pricing) {
        priced = false;
        continue;
      }
      currency = m.pricing.currency;
      cost += (6300 * m.pricing.inputPerMillion + 1500 * 0.6 * m.pricing.outputPerMillion) / 1e6;
    }
    return {
      mode,
      modeUpgradedReason,
      classification: cls,
      agents: plan.map((p) => ({ slug: p.slug, name: versions.get(p.slug)!.name, reasons: p.reasons, isMandatory: p.isMandatory, versionNumber: versions.get(p.slug)!.versionNumber, modelChain: chains.get(p.slug)! })),
      excluded,
      suggestedExtras: out.suggestedExtras.filter((s) => sel.get(s)?.eligible && !plan.find((p) => p.slug === s)).map((s) => ({ slug: s, name: versions.get(s)!.name })),
      limitExceeded: out.limitExceeded,
      uncoveredCriteria: uncovered,
      reducedScope,
      estimate: { llmCalls: plan.length + 1, estimatedCost: priced ? Math.round(cost * 10000) / 10000 : null, currency },
    };
  }

  /** Creates the run and its pinned plan. Returns whether it waits for selection (HYBRID/MANUAL). */
  async plan(req: PlanRequest, classification?: ClassificationResult): Promise<{ runId: string; awaiting: boolean; preview: PlanPreview }> {
    const preview = await this.preview(req, classification);
    const { versions } = await this.eligibleEvaluators();
    const hybridHours = await this.settings.get('selection.hybrid_autostart_hours');
    const awaiting = preview.mode !== 'AUTOMATIC' && !req.startImmediately;
    const runId = await this.ds.transaction(async (em) => {
      const [active] = await em.query(`SELECT id FROM ai_evaluation_runs WHERE idea_id = $1 AND status IN ('PLANNED','AWAITING_SELECTION','RUNNING','AGGREGATING')`, [req.ideaId]);
      if (active) throw Errors.conflict('EVALUATION_RUN_ACTIVE', 'An evaluation is already in progress for this idea.');
      const [run] = await em.query(
        `INSERT INTO ai_evaluation_runs (idea_id, idea_version_number, ai_job_id, trigger, mode, mode_upgraded_reason, status, classification_status, excluded_agents,
            coverage_gaps_acknowledged, rerun_reason_code, override_reason, estimate, requested_by, autostart_at)
         VALUES ($1,$2,$3,$4,$5::selection_mode,$6,$7::evaluation_run_status,$8,$9,$10,$11,$12,$13,$14,
                 CASE WHEN $7::evaluation_run_status = 'AWAITING_SELECTION' AND $5::selection_mode = 'HYBRID' THEN now() + ($15::text || ' hours')::interval END) RETURNING id`,
        [req.ideaId, req.versionNumber, req.jobId ?? null, req.trigger, preview.mode, preview.modeUpgradedReason, awaiting ? 'AWAITING_SELECTION' : 'PLANNED',
          preview.classification.status, JSON.stringify(preview.excluded), !!req.acknowledgeCoverageGaps && preview.reducedScope, req.rerunReasonCode ?? null,
          req.overrideReason ?? null, JSON.stringify({ ...preview.estimate, limitExceeded: preview.limitExceeded, reducedScope: preview.reducedScope }), req.requestedBy ?? null, String(hybridHours)],
      );
      for (const [i, a] of preview.agents.entries()) {
        await em.query(
          `INSERT INTO ai_evaluation_run_agents (run_id, agent_id, agent_version_id, selection_reasons, is_mandatory, planned_model_chain, execution_order)
           VALUES ($1,$2,$3,$4,$5,$6,$7)`,
          [run.id, versions.get(a.slug)!.agentId, versions.get(a.slug)!.versionId, JSON.stringify(a.reasons), a.isMandatory, a.modelChain, i + 1],
        );
      }
      await this.classification.persist(em, req.ideaId, req.versionNumber, preview.classification, run.id);
      return run.id as string;
    });
    return { runId, awaiting, preview };
  }

  /** Adjust a run that waits for selection, then optionally start it (HYBRID/MANUAL, US-45). */
  async adjustAwaitingRun(runId: string, req: Pick<PlanRequest, 'addAgents' | 'removeAgents' | 'manualAgents' | 'acknowledgeCoverageGaps' | 'overrideReason' | 'requestedBy'>) {
    const [run] = await this.ds.query(`SELECT * FROM ai_evaluation_runs WHERE id = $1`, [runId]);
    if (!run) throw Errors.notFound('Evaluation run');
    if (run.status !== 'AWAITING_SELECTION') throw Errors.conflict('RUN_NOT_AWAITING', 'Only runs waiting for selection can be changed.');
    const current: string[] = (await this.ds.query(`SELECT a.slug FROM ai_evaluation_run_agents ra JOIN ai_agents a ON a.id = ra.agent_id WHERE ra.run_id = $1`, [runId])).map((r: { slug: string }) => r.slug);
    const cls: ClassificationResult = { status: run.classification_status, method: 'MANUAL', categories: await this.activeCategories(run.idea_id), agentVersionId: null, modelId: null };
    const preview = await this.preview({ ideaId: run.idea_id, versionNumber: run.idea_version_number, trigger: run.trigger, mode: req.manualAgents ? 'MANUAL' : 'HYBRID', ...req, addAgents: [...new Set([...(req.addAgents ?? []), ...(req.manualAgents ? [] : current)])] }, cls);
    const { versions } = await this.eligibleEvaluators();
    await this.ds.transaction(async (em) => {
      await em.query(`DELETE FROM ai_evaluation_run_agents WHERE run_id = $1`, [runId]);
      for (const [i, a] of preview.agents.entries()) {
        await em.query(
          `INSERT INTO ai_evaluation_run_agents (run_id, agent_id, agent_version_id, selection_reasons, is_mandatory, planned_model_chain, execution_order) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
          [runId, versions.get(a.slug)!.agentId, versions.get(a.slug)!.versionId, JSON.stringify(a.reasons), a.isMandatory, a.modelChain, i + 1],
        );
      }
      await em.query(
        `UPDATE ai_evaluation_runs SET excluded_agents = $2, coverage_gaps_acknowledged = $3, override_reason = COALESCE($4, override_reason), updated_at = now() WHERE id = $1`,
        [runId, JSON.stringify(preview.excluded), !!req.acknowledgeCoverageGaps && preview.reducedScope, req.overrideReason ?? null],
      );
    });
    return preview;
  }

  async activeCategories(ideaId: string) {
    return this.ds.query(
      `SELECT c.id AS "categoryId", c.code, c.name, COALESCE(a.confidence, 1)::float AS confidence, COALESCE(a.signal_score, 0)::float AS "signalScore", a.llm_confidence AS "llmConfidence", a.rationale, a.is_primary AS "isPrimary"
       FROM idea_category_assignments a JOIN idea_categories c ON c.id = a.category_id WHERE a.idea_id = $1 AND a.is_active ORDER BY a.is_primary DESC`,
      [ideaId],
    );
  }

  // ───────────────────────── execution ─────────────────────────
  async start(runId: string, startedBy: string | null): Promise<void> {
    const res = await this.ds.query(
      `UPDATE ai_evaluation_runs SET status = 'RUNNING', started_by = COALESCE($2, started_by), started_at = now(), updated_at = now()
       WHERE id = $1 AND status IN ('PLANNED','AWAITING_SELECTION') RETURNING id`,
      [runId, startedBy],
    );
    if (!rowsOf(res).length) throw Errors.conflict('RUN_NOT_STARTABLE', 'This evaluation run cannot be started.');
    await this.execute(runId);
  }

  private async execute(runId: string) {
    const [run] = await this.ds.query(`SELECT * FROM ai_evaluation_runs WHERE id = $1`, [runId]);
    const entries = await this.ds.query(`SELECT * FROM ai_evaluation_run_agents WHERE run_id = $1 AND status = 'PENDING' ORDER BY execution_order`, [runId]);
    const idea = await this.ideaContext(run.idea_id, run.idea_version_number);
    const criteria = await this.registry.criteria();
    const limit = pLimit(await this.settings.get('orchestrator.concurrency'));
    const deadline = Date.now() + (await this.settings.get('orchestrator.run_timeout_ms'));
    await Promise.all(entries.map((e: RunAgentRow) => limit(() => this.executeAgent(e, idea, criteria, deadline, null))));
    await this.finishRun(runId);
  }

  private async contextFor(v: AgentVersionRow, idea: IdeaContext) {
    const ctx: { themes?: string; similarIdeas?: string; categories?: string; department?: string } = {};
    if (v.contextSources.includes('STRATEGIC_THEMES')) {
      const t = await this.ds.query(`SELECT name, description FROM strategic_themes WHERE is_active ORDER BY display_order`);
      ctx.themes = t.map((x: { name: string; description: string }) => `- ${x.name}: ${x.description}`).join('\n');
    }
    if (v.contextSources.includes('CATEGORY_CONTEXT')) {
      const c = await this.activeCategories(idea.id);
      ctx.categories = c.map((x: { name: string; rationale: string }) => `- ${x.name}: ${x.rationale}`).join('\n');
    }
    if (v.contextSources.includes('DEPARTMENT_PROFILE')) ctx.department = `${idea.department}${idea.departmentDescription ? ': ' + idea.departmentDescription : ''}`;
    if (v.contextSources.includes('SIMILAR_IDEAS')) {
      // Visibility-safe: overlap detail only for ideas the submitter could see; restricted level otherwise (§5.2).
      const rows = await this.ds.query(
        `SELECT o.reference_code, o.title, s.overlap_summary, (o.submitter_id = $2) AS visible
         FROM idea_similarities s JOIN ideas o ON o.id = CASE WHEN s.idea_a_id = $1 THEN s.idea_b_id ELSE s.idea_a_id END
         WHERE (s.idea_a_id = $1 OR s.idea_b_id = $1) AND s.status <> 'DISMISSED' LIMIT 5`,
        [idea.id, idea.submitterId],
      );
      if (rows.length) ctx.similarIdeas = rows.map((r: { reference_code: string; title: string; overlap_summary: string; visible: boolean }) => (r.visible ? `- ${r.reference_code} ${r.title}: ${r.overlap_summary}` : `- ${r.reference_code} ${r.title}`)).join('\n');
    }
    return ctx;
  }

  private semanticChecks(v: AgentVersionRow) {
    const codes = Object.keys(v.criteria).sort();
    return (o: AgentEvaluation): string[] => {
      const p: string[] = [];
      const got = o.criterionAssessments.map((a) => a.code).sort();
      if (JSON.stringify(got) !== JSON.stringify(codes)) p.push(`criterionAssessments must cover exactly: ${codes.join(', ')}`);
      if (o.effortEstimate && o.effortEstimate.personWeeksMin > o.effortEstimate.personWeeksMax) p.push('effortEstimate.personWeeksMin must be ≤ personWeeksMax');
      if ((o.advisoryRecommendation === 'NEEDS_MORE_INFO' || o.informationSufficiency === 'INSUFFICIENT') && !o.clarificationQuestions.length) p.push('add at least one clarification question');
      for (const f of v.customFields) {
        const val = o.customFindings?.[f.key];
        if (f.required && val === undefined) p.push(`customFindings.${f.key} is required`);
        if (val !== undefined && f.options && !f.options.includes(String(val))) p.push(`customFindings.${f.key} must be one of ${f.options.join(', ')}`);
      }
      return p;
    };
  }

  async executeAgent(e: RunAgentRow, idea: IdeaContext, criteria: CriterionRow[], deadline: number | null, triggeredBy: string | null): Promise<boolean> {
    const v = await this.registry.versionById(e.agent_version_id);
    await this.ds.query(`UPDATE ai_evaluation_run_agents SET status = 'RUNNING', started_at = COALESCE(started_at, now()) WHERE id = $1`, [e.id]);
    const [{ n: priorAttempts }] = await this.ds.query(`SELECT COALESCE(max(attempt_number), 0)::int AS n FROM ai_agent_executions WHERE run_agent_id = $1`, [e.id]);
    // Retries use the same pinned version; the chain is re-resolved to currently enabled models (§5.5).
    const chain = triggeredBy ? (await this.registry.availableChain(v)).chain : e.planned_model_chain;
    const rubric = criteria.filter((c) => v.criteria[c.code]).map((c) => ({ code: c.code, name: c.name, description: c.description, rubric: c.rubric, role: v.criteria[c.code] }));
    const prompt = agentEvaluationPrompt({ agentName: v.name, responsibilities: v.responsibilities, instructions: v.instructions, criteria: rubric, idea, context: await this.contextFor(v, idea), customFields: v.customFields });
    let attemptOffset = priorAttempts;
    const onAttempt = async (a: AttemptRecord) => {
      const [row] = await this.ds.query(
        `INSERT INTO ai_agent_executions (purpose, run_agent_id, agent_version_id, model_id, attempt_number, triggered_by, outcome, validation_errors, repair_attempted, error_code, error_message, raw_output, latency_ms, started_at, finished_at)
         VALUES ('EVALUATION',$1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING id`,
        [e.id, v.versionId, a.modelId, ++attemptOffset, triggeredBy, a.outcome, a.validationErrors ? JSON.stringify(a.validationErrors) : null, a.repairAttempted, a.errorCode ?? null, a.errorMessage ?? null, a.rawOutput ? JSON.stringify(a.rawOutput) : null, a.latencyMs, a.startedAt, a.finishedAt],
      );
      a.attemptNumber = attemptOffset;
      return row.id as string;
    };
    try {
      const res = await this.gateway.call({
        purpose: 'AGENT_EVALUATION', chain, ...prompt, schemaName: 'agent_evaluation', schema: AgentEvaluationBody, semanticCheck: this.semanticChecks(v),
        temperature: v.modelParams.temperature ?? 0.2, maxOutputTokens: v.modelParams.maxOutputTokens ?? 1500, timeoutMs: v.timeoutMs, maxRetries: v.maxRetries,
        ideaId: idea.id, onAttempt, deadline: deadline ?? undefined,
      });
      const source = [idea.title, idea.description, idea.problemStatement, idea.proposedSolution, idea.expectedImpact, idea.targetUsers].filter(Boolean).join('\n');
      const assessments = res.output.criterionAssessments.map((a) => {
        const grounded = a.evidence.filter((q) => isGrounded(q, source));
        return { ...a, evidence: grounded, ungrounded: grounded.length === 0 };
      });
      const last = res.attempts[res.attempts.length - 1];
      const [exec] = await this.ds.query(`SELECT id FROM ai_agent_executions WHERE run_agent_id = $1 AND attempt_number = $2`, [e.id, last.attemptNumber]);
      await this.ds.transaction(async (em) => {
        await em.query(`DELETE FROM ai_agent_results WHERE run_agent_id = $1`, [e.id]);
        await em.query(
          `INSERT INTO ai_agent_results (run_agent_id, execution_id, criterion_assessments, information_sufficiency, summary, strengths, concerns, risks, recommendations, clarification_questions, effort_estimate, advisory_recommendation, custom_findings)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
          [e.id, exec.id, JSON.stringify(assessments), res.output.informationSufficiency, res.output.summary, JSON.stringify(res.output.strengths), JSON.stringify(res.output.concerns),
            JSON.stringify(res.output.risks), JSON.stringify(res.output.recommendations), JSON.stringify(res.output.clarificationQuestions),
            res.output.effortEstimate ? JSON.stringify(res.output.effortEstimate) : null, res.output.advisoryRecommendation,
            JSON.stringify({ ...(res.output.customFindings ?? {}), ...(res.output.alignedThemes ? { alignedThemes: res.output.alignedThemes } : {}) })],
        );
        await em.query(
          `UPDATE ai_evaluation_run_agents SET status = 'SUCCEEDED', final_model_id = $2, used_fallback = $3, attempt_count = $4, finished_at = now(), last_error_code = NULL WHERE id = $1`,
          [e.id, res.modelId, res.modelId !== e.planned_model_chain[0], attemptOffset],
        );
      });
      return true;
    } catch (err) {
      const code = err instanceof AllModelsFailedError ? (err.attempts[err.attempts.length - 1]?.outcome ?? 'MODEL_UNAVAILABLE') : 'INTERNAL_ERROR';
      if (!(err instanceof AllModelsFailedError)) this.logger.error(`Agent ${v.slug} crashed: ${(err as Error).stack}`);
      await this.ds.query(`UPDATE ai_evaluation_run_agents SET status = 'FAILED', attempt_count = $2, finished_at = now(), last_error_code = $3 WHERE id = $1`, [e.id, attemptOffset, code]);
      return false;
    }
  }

  // ───────────────────────── agent test (admin) ─────────────────────────
  /**
   * Runs one evaluator version once through the real prompt, gateway, validation and grounding path
   * (agent-model-management §4). Executions are stored with purpose TEST and excluded from evaluation analytics.
   */
  async testAgent(versionId: string, input: { ideaId?: string; ideaText?: string }, userId: string) {
    const v = await this.registry.versionById(versionId);
    if (!v) throw Errors.notFound('Agent version');
    if (v.kind !== 'EVALUATOR') throw Errors.rule('AGENT_TEST_UNSUPPORTED', 'Only evaluator agents can be tested here. System agents are checked by the pipeline tests.');
    let idea: IdeaContext;
    let ctx = {};
    if (input.ideaId) {
      const [r] = await this.ds.query(`SELECT current_version FROM ideas WHERE id = $1 AND current_version > 0`, [input.ideaId]);
      if (!r) throw Errors.notFound('Sample idea');
      idea = await this.ideaContext(input.ideaId, r.current_version);
      ctx = await this.contextFor(v, idea);
    } else {
      const text = (input.ideaText ?? '').trim();
      const [first, ...rest] = text.split('\n');
      idea = {
        id: '00000000-0000-0000-0000-000000000000', referenceCode: 'TEST', versionNumber: 0, title: first.slice(0, 150), description: rest.join('\n').trim() || first,
        problemStatement: null, proposedSolution: null, expectedImpact: null, targetUsers: null, estimatedEffort: null,
        department: 'Not specified (ad-hoc test)', departmentId: '', departmentCode: '', departmentDescription: null, categoryHints: [], submitterId: '',
      } as unknown as IdeaContext;
    }
    const { chain, reasons } = await this.registry.availableChain(v);
    if (!chain.length) throw Errors.rule('NO_AVAILABLE_MODEL', `No model in this version's chain can run now (${reasons.join('; ') || 'none configured'}).`);
    const criteria = await this.registry.criteria();
    const rubric = criteria.filter((c) => v.criteria[c.code]).map((c) => ({ code: c.code, name: c.name, description: c.description, rubric: c.rubric, role: v.criteria[c.code] }));
    const prompt = agentEvaluationPrompt({ agentName: v.name, responsibilities: v.responsibilities, instructions: v.instructions, criteria: rubric, idea, context: ctx, customFields: v.customFields });
    const testInput = input.ideaId ? { sampleIdeaId: input.ideaId, referenceCode: idea.referenceCode } : { ideaText: input.ideaText };
    const execIds: string[] = [];
    const onAttempt = async (a: AttemptRecord) => {
      const [row] = await this.ds.query(
        `INSERT INTO ai_agent_executions (purpose, agent_version_id, model_id, attempt_number, triggered_by, outcome, validation_errors, repair_attempted, error_code, error_message, raw_output, test_input, latency_ms, started_at, finished_at)
         VALUES ('TEST',$1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING id`,
        [v.versionId, a.modelId, a.attemptNumber, userId, a.outcome, a.validationErrors ? JSON.stringify(a.validationErrors) : null, a.repairAttempted, a.errorCode ?? null,
          a.errorMessage ?? null, a.rawOutput ? JSON.stringify(a.rawOutput) : null, JSON.stringify(testInput), a.latencyMs, a.startedAt, a.finishedAt],
      );
      execIds.push(row.id);
      return row.id as string;
    };
    const summarise = async (modelId: string) => {
      const [u] = await this.ds.query(
        `SELECT COALESCE(sum(input_tokens),0)::int AS "inputTokens", COALESCE(sum(output_tokens),0)::int AS "outputTokens", sum(estimated_cost)::float AS "estimatedCost"
         FROM ai_model_usage_logs WHERE agent_execution_id = ANY($1)`,
        [execIds],
      );
      const [m] = await this.ds.query(`SELECT id, display_name AS "displayName" FROM ai_models WHERE id = $1`, [modelId]);
      return { usage: u, model: m ?? null };
    };
    try {
      const res = await this.gateway.call({
        purpose: 'AGENT_TEST', chain, ...prompt, schemaName: 'agent_evaluation', schema: AgentEvaluationBody, semanticCheck: this.semanticChecks(v),
        temperature: v.modelParams.temperature ?? 0.2, maxOutputTokens: v.modelParams.maxOutputTokens ?? 1500, timeoutMs: Math.min(v.timeoutMs, 60_000), maxRetries: Math.min(v.maxRetries, 1),
        ideaId: input.ideaId ?? null, onAttempt,
      });
      const last = res.attempts[res.attempts.length - 1];
      return { executionId: execIds[execIds.length - 1], outcome: 'SUCCEEDED', versionNumber: v.versionNumber, latencyMs: last.latencyMs, ...(await summarise(res.modelId)), usedFallback: res.usedFallback, validated: res.output, validationErrors: [], rawOutput: last.rawOutput ?? null };
    } catch (err) {
      if (!(err instanceof AllModelsFailedError)) throw err;
      const last = err.attempts[err.attempts.length - 1];
      return { executionId: execIds[execIds.length - 1] ?? null, outcome: last?.outcome ?? 'MODEL_UNAVAILABLE', versionNumber: v.versionNumber, latencyMs: last?.latencyMs ?? null, ...(await summarise(last?.modelId ?? chain[0])), usedFallback: false, validated: null, validationErrors: last?.validationErrors ?? (last?.errorMessage ? [last.errorMessage] : []), rawOutput: last?.rawOutput ?? null };
    }
  }

  // ───────────────────────── aggregation and report ─────────────────────────
  private async finishRun(runId: string) {
    await this.ds.query(`UPDATE ai_evaluation_runs SET status = 'AGGREGATING', updated_at = now() WHERE id = $1`, [runId]);
    const [run] = await this.ds.query(`SELECT * FROM ai_evaluation_runs WHERE id = $1`, [runId]);
    const [{ succeeded }] = await this.ds.query(`SELECT count(*) FILTER (WHERE status = 'SUCCEEDED')::int AS succeeded FROM ai_evaluation_run_agents WHERE run_id = $1`, [runId]);
    if (succeeded === 0) {
      await this.persistHeuristic(run.idea_id, run.idea_version_number, run.ai_job_id, runId);
      await this.ds.query(`UPDATE ai_evaluation_runs SET status = 'FAILED', finished_at = now(), updated_at = now(), error_code = 'ALL_AGENTS_FAILED' WHERE id = $1`, [runId]);
      return;
    }
    const report = await this.aggregateRun(runId);
    await this.ds.query(`UPDATE ai_evaluation_runs SET status = $2, finished_at = now(), updated_at = now() WHERE id = $1`, [runId, report.reportStatus === 'COMPLETE' ? 'COMPLETED' : 'PARTIAL']);
  }

  /** Aggregates the run's successful results into a new consolidated report (new row per aggregation, BR-X07). */
  async aggregateRun(runId: string): Promise<AggregationOutput> {
    const [run] = await this.ds.query(`SELECT * FROM ai_evaluation_runs WHERE id = $1`, [runId]);
    const idea = await this.ideaContext(run.idea_id, run.idea_version_number);
    const criteria = await this.registry.criteria();
    const entries: (RunAgentRow & { slug: string; name: string; result: AgentResultRow | null })[] = await this.ds.query(
      `SELECT ra.*, a.slug, a.name, to_jsonb(r.*) AS result FROM ai_evaluation_run_agents ra JOIN ai_agents a ON a.id = ra.agent_id
       LEFT JOIN ai_agent_results r ON r.run_agent_id = ra.id WHERE ra.run_id = $1 ORDER BY ra.execution_order`,
      [runId],
    );
    const roles = new Map<string, Record<string, 'PRIMARY' | 'SUPPORTING'>>();
    for (const e of entries) roles.set(e.slug, (await this.registry.versionById(e.agent_version_id)).criteria);
    const results: AgentResultInput[] = entries.filter((e) => e.status === 'SUCCEEDED' && e.result).map((e) => ({
      agentSlug: e.slug, agentName: e.name, criteriaRoles: roles.get(e.slug)!, assessments: e.result!.criterion_assessments,
      informationSufficiency: e.result!.information_sufficiency, advisoryRecommendation: e.result!.advisory_recommendation,
      risks: e.result!.risks, effortEstimate: e.result!.effort_estimate ?? undefined,
    }));
    const planned: PlannedAgent[] = entries.map((e) => ({ agentSlug: e.slug, agentName: e.name, isMandatory: e.is_mandatory, succeeded: e.status === 'SUCCEEDED' }));
    const cats = await this.registry.categories();
    const active = await this.activeCategories(run.idea_id);
    const mandatoryCriteria = [...new Set(cats.filter((c) => active.some((a: { code: string }) => a.code === c.code)).flatMap((c) => c.mandatoryCriteria))];
    const info = informationCompleteness(idea);
    const defs: CriterionDef[] = criteria.map((c) => ({ code: c.code, name: c.name, weight: c.weight, higherIsBetter: c.higherIsBetter }));
    const agg = aggregate(defs, planned, results, {
      supportingAuthority: await this.settings.get('aggregation.supporting_authority'),
      ungroundedFactor: await this.settings.get('aggregation.ungrounded_factor'),
      conflictSpread: 2,
      informationCompleteness: info.score,
      mandatoryCriteria,
      reducedScope: run.coverage_gaps_acknowledged,
    });
    const synthesis = await this.synthesize(idea, entries, agg);
    const questions = [...new Set(entries.flatMap((e) => (e.result?.clarification_questions ?? []) as string[]))].slice(0, 5);
    const insufficientMajority = results.filter((r) => r.informationSufficiency === 'INSUFFICIENT').length > results.length / 2;
    const clarity = info.score < 0.4 || insufficientMajority ? 'NEEDS_CLARIFICATION' : 'CLEAR';
    const themes = new Set(entries.flatMap((e) => ((e.result?.custom_findings as { alignedThemes?: string[] } | null)?.alignedThemes ?? [])));
    const themeIds = themes.size ? (await this.ds.query(`SELECT id FROM strategic_themes WHERE name = ANY($1)`, [[...themes]])).map((t: { id: string }) => t.id) : [];
    await this.ds.transaction(async (em) => {
      const [{ seq }] = await em.query(`SELECT COALESCE(max(aggregation_sequence), 0)::int + 1 AS seq FROM idea_evaluations WHERE evaluation_run_id = $1`, [runId]);
      await this.insertEvaluation(em, {
        ideaId: run.idea_id, version: run.idea_version_number, jobId: run.ai_job_id, runId, seq, agg, criteria, method: 'MULTI_AGENT',
        summary: synthesis.out.overallAssessment, strengths: synthesis.out.strengths.map((s) => s.text), weaknesses: synthesis.out.weaknesses.map((s) => s.text),
        recommendations: synthesis.out.recommendations, conflictExplanations: synthesis.out.conflictExplanations, clarity, completeness: info.score, questions,
        themeIds, synthesisVersionId: synthesis.versionId, synthesisModelId: synthesis.modelId, reducedScope: run.coverage_gaps_acknowledged,
      });
    });
    return agg;
  }

  private async synthesize(idea: IdeaContext, entries: { slug: string; name: string; status: string; result: AgentResultRow | null }[], agg: AggregationOutput) {
    const findings = entries.filter((e) => e.result).map((e) => ({
      agent: e.slug, summary: e.result!.summary, strengths: e.result!.strengths, concerns: e.result!.concerns, recommendations: e.result!.recommendations, advisory: e.result!.advisory_recommendation,
    }));
    const template = (): EvaluationSynthesisOut => {
      const covered = agg.criteria.filter((c) => c.isCovered && c.effectiveScore !== null).sort((a, b) => b.effectiveScore! - a.effectiveScore!);
      const best = covered.slice(0, 2).map((c) => c.name.toLowerCase());
      const worst = covered.slice(-2).map((c) => c.name.toLowerCase());
      const dedupe = (items: { text: string; agent: string }[]) => {
        const m = new Map<string, { text: string; sourceAgents: string[] }>();
        for (const it of items) {
          const k = it.text.toLowerCase().slice(0, 50);
          const prev = m.get(k);
          if (prev) prev.sourceAgents.push(it.agent);
          else m.set(k, { text: it.text, sourceAgents: [it.agent] });
        }
        return [...m.values()].slice(0, 6);
      };
      return {
        overallAssessment: `${findings.length} specialist${findings.length === 1 ? '' : 's'} evaluated this idea. Strongest on ${best.join(' and ') || 'n/a'}; weakest on ${worst.join(' and ') || 'n/a'}.${agg.conflicts.length ? ` Specialists disagree on ${agg.conflicts.length} point(s).` : ''}`.slice(0, 600),
        strengths: dedupe(findings.flatMap((f) => (f.strengths as string[]).map((t) => ({ text: t, agent: f.agent })))),
        weaknesses: dedupe(findings.flatMap((f) => (f.concerns as string[]).map((t) => ({ text: t, agent: f.agent })))),
        recommendations: findings.flatMap((f) => (f.recommendations as { title: string; detail: string; priority: 'HIGH' | 'MEDIUM' | 'LOW' }[]).map((r) => ({ ...r, sourceAgents: [f.agent] })))
          .sort((a, b) => SEVERITY_ORDER[a.priority] - SEVERITY_ORDER[b.priority]).slice(0, 6),
        conflictExplanations: agg.conflicts.filter((c) => c.criterionCode).map((c) => ({ criterionCode: c.criterionCode, explanation: c.detail })),
      };
    };
    const agent = await this.registry.systemAgent('synthesis-agent');
    if (agent) {
      const { chain } = await this.registry.availableChain(agent);
      if (chain.length) {
        try {
          const aggView = { overallScore: agg.overallScore, range: [agg.scoreLow, agg.scoreHigh], reportStatus: agg.reportStatus, criteria: agg.criteria.map((c) => ({ code: c.code, rating: c.rating, conflict: c.hasConflict })), conflicts: agg.conflicts, risks: agg.risks };
          const res = await this.gateway.call({
            purpose: 'SYNTHESIS', chain, ...synthesisPrompt(agent.instructions, idea, findings, aggView), schemaName: 'evaluation_synthesis', schema: EvaluationSynthesis,
            temperature: agent.modelParams.temperature ?? 0.2, maxOutputTokens: agent.modelParams.maxOutputTokens ?? 1500, timeoutMs: agent.timeoutMs, maxRetries: agent.maxRetries, ideaId: idea.id,
          });
          return { out: res.output, versionId: agent.versionId, modelId: res.modelId };
        } catch (e) {
          if (!(e instanceof AllModelsFailedError)) throw e;
        }
      }
    }
    return { out: template(), versionId: null, modelId: null };
  }

  private async insertEvaluation(em: EntityManager, p: {
    ideaId: string; version: number; jobId: string | null; runId: string | null; seq: number; agg: AggregationOutput; criteria: CriterionRow[];
    method: 'MULTI_AGENT' | 'HEURISTIC_FALLBACK'; summary: string; strengths: string[]; weaknesses: string[];
    recommendations: { title: string; detail: string; priority: string; sourceAgents: string[] }[]; conflictExplanations: { criterionCode?: string; explanation: string }[];
    clarity: 'CLEAR' | 'NEEDS_CLARIFICATION'; completeness: number; questions: string[]; themeIds: string[]; synthesisVersionId: string | null; synthesisModelId: string | null;
    reducedScope: boolean;
  }) {
    const a = p.agg;
    const conflicts = a.conflicts.map((c) => ({ ...c, explanation: p.conflictExplanations.find((x) => x.criterionCode && x.criterionCode === c.criterionCode)?.explanation ?? null }));
    await em.query(`UPDATE idea_evaluations SET is_current = false WHERE idea_id = $1 AND is_current`, [p.ideaId]);
    const [ev] = await em.query(
      `INSERT INTO idea_evaluations (idea_id, idea_version_number, ai_job_id, evaluation_run_id, aggregation_sequence, report_status, overall_score, score_low, score_high,
          agent_completion, criterion_coverage, missing, conflicts, calculation, effort_estimate, advisory_summary, reduced_scope, recommendations, confidence, clarity_status,
          information_completeness, clarification_questions, summary, strengths, weaknesses, risks, aligned_theme_ids, weights_snapshot, method, synthesis_agent_version_id, synthesis_model_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28,$29,$30,$31) RETURNING id`,
      [p.ideaId, p.version, p.jobId, p.runId, p.seq, a.reportStatus, a.overallScore, a.scoreLow, a.scoreHigh, a.agentCompletion, a.criterionCoverage, JSON.stringify(a.missing),
        JSON.stringify(conflicts), JSON.stringify(a.criteria.map((c) => ({ criterion: c.code, name: c.name, contributors: c.contributors, rating: c.rating, score: c.score, effectiveScore: c.effectiveScore, weight: c.weight, points: c.points, rule: c.rule, isCovered: c.isCovered }))),
        a.effortEstimate ? JSON.stringify(a.effortEstimate) : null, JSON.stringify(a.advisorySummary), p.reducedScope,
        JSON.stringify(p.recommendations), a.confidence, p.clarity, p.completeness, JSON.stringify(p.questions), p.summary.slice(0, 600), JSON.stringify(p.strengths), JSON.stringify(p.weaknesses),
        JSON.stringify(a.risks), p.themeIds, JSON.stringify(Object.fromEntries(p.criteria.map((c) => [c.code, c.weight]))), p.method, p.synthesisVersionId, p.synthesisModelId],
    );
    for (const c of a.criteria) {
      await em.query(
        `INSERT INTO evaluation_criterion_scores (evaluation_id, criterion_code, is_covered, rating, score, weight, rationale, evidence, assumptions, contributor_count, spread, has_conflict, specialist_covered)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
        [ev.id, c.code, c.isCovered, c.rating, c.score, c.weight, c.rationale.slice(0, 800), JSON.stringify(c.evidence), JSON.stringify(c.assumptions), c.contributors.length, c.spread, c.hasConflict, c.specialistCovered],
      );
    }
    await em.query(`UPDATE ideas SET latest_overall_score = $2, needs_clarification = $3 WHERE id = $1`, [p.ideaId, a.overallScore, p.clarity === 'NEEDS_CLARIFICATION']);
    return ev.id as string;
  }

  /** Deterministic fallback report (labelled HEURISTIC, LOW confidence) when no specialist could run. */
  async persistHeuristic(ideaId: string, version: number, jobId: string | null, runId: string | null) {
    const idea = await this.ideaContext(ideaId, version);
    const criteria = await this.registry.criteria();
    const h = heuristicEvaluation(idea);
    const defs: CriterionDef[] = criteria.map((c) => ({ code: c.code, name: c.name, weight: c.weight, higherIsBetter: c.higherIsBetter }));
    const agg = aggregate(defs, [{ agentSlug: 'heuristic', agentName: 'Rule-based estimate', isMandatory: true, succeeded: true }], [h.result], {
      supportingAuthority: 0.5, ungroundedFactor: 1, conflictSpread: 2, informationCompleteness: h.completeness, mandatoryCriteria: [], reducedScope: false,
    });
    agg.reportStatus = 'HEURISTIC';
    agg.confidence = 'LOW';
    agg.agentCompletion = 0;
    const themeIds = h.themes.length ? (await this.ds.query(`SELECT id FROM strategic_themes WHERE name = ANY($1)`, [h.themes])).map((t: { id: string }) => t.id) : [];
    await this.ds.transaction(async (em) => {
      const seq = runId ? (await em.query(`SELECT COALESCE(max(aggregation_sequence), 0)::int + 1 AS seq FROM idea_evaluations WHERE evaluation_run_id = $1`, [runId]))[0].seq : 1;
      await this.insertEvaluation(em, {
        ideaId, version, jobId, runId, seq, agg, criteria, method: 'HEURISTIC_FALLBACK',
        summary: 'AI specialists were unavailable, so this is a rule-based estimate from cues in the text. Treat it as a rough indication only; a specialist evaluation can be requested later.',
        strengths: [], weaknesses: h.questions.length ? ['Some key information is missing (see the questions).'] : [], recommendations: [], conflictExplanations: [],
        clarity: h.completeness < 0.4 ? 'NEEDS_CLARIFICATION' : 'CLEAR', completeness: h.completeness, questions: h.questions, themeIds, synthesisVersionId: null, synthesisModelId: null, reducedScope: false,
      });
    });
  }

  // ───────────────────────── manual retry (BR-X07) ─────────────────────────
  async retryAgent(runAgentId: string, userId: string) {
    const [e] = await this.ds.query(`SELECT ra.*, r.idea_id, r.idea_version_number, r.status AS run_status FROM ai_evaluation_run_agents ra JOIN ai_evaluation_runs r ON r.id = ra.run_id WHERE ra.id = $1`, [runAgentId]);
    if (!e) throw Errors.notFound('Agent entry');
    if (e.status !== 'FAILED') throw Errors.conflict('AGENT_NOT_FAILED', 'Only failed specialists can be retried.');
    if (!['PARTIAL', 'FAILED'].includes(e.run_status)) throw Errors.conflict('RUN_NOT_RETRYABLE', 'This run cannot be retried now.');
    await this.ds.query(`UPDATE ai_evaluation_runs SET status = 'RUNNING', updated_at = now() WHERE id = $1`, [e.run_id]);
    await this.ds.query(`UPDATE ai_evaluation_run_agents SET status = 'PENDING' WHERE id = $1`, [runAgentId]);
    const idea = await this.ideaContext(e.idea_id, e.idea_version_number);
    const ok = await this.executeAgent(e, idea, await this.registry.criteria(), null, userId);
    await this.finishRun(e.run_id);
    return { succeeded: ok };
  }
}

export interface RunAgentRow {
  id: string;
  run_id: string;
  agent_id: string;
  agent_version_id: string;
  planned_model_chain: string[];
  is_mandatory: boolean;
  status: string;
}

interface AgentResultRow {
  criterion_assessments: AgentResultInput['assessments'];
  information_sufficiency: AgentResultInput['informationSufficiency'];
  advisory_recommendation: AgentResultInput['advisoryRecommendation'];
  risks: AgentResultInput['risks'];
  effort_estimate: AgentResultInput['effortEstimate'] | null;
  summary: string;
  strengths: string[];
  concerns: string[];
  recommendations: unknown[];
  clarification_questions: string[];
  custom_findings: Record<string, unknown> | null;
}
