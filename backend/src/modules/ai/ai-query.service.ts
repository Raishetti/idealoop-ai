import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { AuthUser, hasPermission } from '../../common/auth';
import { Errors } from '../../common/errors';
import { SettingsService } from '../../core/settings.service';
import { IdeaAccessPolicy } from '../ideas/access-policy.service';

/**
 * Read models for AI results. Serialisation depends on the caller (BR-E08, user-roles §4):
 * employees never receive model ids, attempts, tokens or costs; `ai:execution_details` adds models and attempts;
 * admins (`admin:ai_models`) also see tokens and estimated cost.
 */
@Injectable()
export class AiQueryService {
  constructor(
    private readonly ds: DataSource,
    private readonly access: IdeaAccessPolicy,
    private readonly settings: SettingsService,
  ) {}

  async aiStatus(ideaId: string, user: AuthUser) {
    await this.access.assertVisible(user, ideaId);
    const [job] = await this.ds.query(
      `SELECT id, status, steps, idea_version_number AS "versionNumber", created_at AS "createdAt", started_at AS "startedAt", finished_at AS "finishedAt" FROM ai_jobs WHERE idea_id = $1 ORDER BY created_at DESC LIMIT 1`,
      [ideaId],
    );
    const [run] = await this.ds.query(`SELECT id FROM ai_evaluation_runs WHERE idea_id = $1 ORDER BY created_at DESC LIMIT 1`, [ideaId]);
    return { job: job ?? null, run: run ? await this.run(run.id, user, false) : null };
  }

  private async evaluationView(ev: Record<string, any>, user: AuthUser) {
    const details = hasPermission(user, 'ai:execution_details');
    const scores = await this.ds.query(
      `SELECT s.criterion_code AS code, c.name, s.is_covered AS "isCovered", s.rating::float, s.score::float, s.weight::float, s.rationale, s.evidence, s.assumptions,
              s.contributor_count AS "contributorCount", s.spread::float, s.has_conflict AS "hasConflict", s.specialist_covered AS "specialistCovered", c.higher_is_better AS "higherIsBetter"
       FROM evaluation_criterion_scores s JOIN evaluation_criteria c ON c.code = s.criterion_code WHERE s.evaluation_id = $1 ORDER BY c.display_order`,
      [ev.id],
    );
    const themes = ev.aligned_theme_ids?.length ? await this.ds.query(`SELECT name FROM strategic_themes WHERE id = ANY($1)`, [ev.aligned_theme_ids]) : [];
    const categories = await this.ds.query(
      `SELECT c.code, c.name, a.is_primary AS primary, a.confidence::float, a.source, a.rationale, a.method FROM idea_category_assignments a JOIN idea_categories c ON c.id = a.category_id
       WHERE a.idea_id = $1 AND a.is_active ORDER BY a.is_primary DESC, a.confidence DESC NULLS LAST`,
      [ev.idea_id],
    );
    const [changed] = ev.evaluation_run_id
      ? await this.ds.query(`SELECT EXISTS (SELECT 1 FROM idea_category_assignments WHERE idea_id = $1 AND is_active AND created_at > $2) AS changed`, [ev.idea_id, ev.created_at])
      : [{ changed: false }];
    const agents = ev.evaluation_run_id ? await this.agentSummaries(ev.evaluation_run_id, user) : [];
    const advisoryVisible = details || hasPermission(user, 'decisions:make');
    const calc = (ev.calculation as { contributors: { agentSlug: string; agentName: string; rating: number; authority: number; role: string; ungrounded: boolean }[] }[]) ?? [];
    return {
      id: ev.id,
      ideaVersionNumber: ev.idea_version_number,
      overallScore: ev.overall_score === null ? null : Number(ev.overall_score),
      scoreRange: ev.overall_score === null ? null : { low: Number(ev.score_low), high: Number(ev.score_high) },
      confidence: ev.confidence,
      reportStatus: ev.report_status,
      reducedScope: ev.reduced_scope,
      clarityStatus: ev.clarity_status,
      informationCompleteness: ev.information_completeness === null ? null : Number(ev.information_completeness),
      clarificationQuestions: ev.clarification_questions,
      summary: ev.summary,
      criteria: scores.map((s: Record<string, unknown>) => ({ ...s, alignedThemes: s.code === 'STRATEGIC_ALIGNMENT' ? themes.map((t: { name: string }) => t.name) : undefined })),
      strengths: ev.strengths,
      weaknesses: ev.weaknesses,
      risks: ev.risks,
      recommendations: ev.recommendations,
      effortEstimate: ev.effort_estimate,
      weightsSnapshot: ev.weights_snapshot,
      completeness: { agentCompletion: Number(ev.agent_completion), criterionCoverage: Number(ev.criterion_coverage), missing: ev.missing },
      conflicts: ev.conflicts,
      advisorySummary: advisoryVisible ? ev.advisory_summary : undefined,
      categories,
      categoriesChangedSinceEvaluation: !!changed?.changed,
      agents,
      calculation: calc,
      provenance: { method: ev.method, evaluationRunId: ev.evaluation_run_id, aggregationSequence: ev.aggregation_sequence, createdAt: ev.created_at, ...(details ? { synthesisModelId: ev.synthesis_model_id } : {}) },
    };
  }

  /** Active category assignments; visibility and database errors propagate (D-09). Empty before classification. */
  async activeCategories(ideaId: string, user: AuthUser) {
    await this.access.assertVisible(user, ideaId);
    return this.ds.query(
      `SELECT c.code, c.name, a.is_primary AS primary, a.confidence::float, a.source, a.rationale, a.method FROM idea_category_assignments a JOIN idea_categories c ON c.id = a.category_id
       WHERE a.idea_id = $1 AND a.is_active ORDER BY a.is_primary DESC, a.confidence DESC NULLS LAST`,
      [ideaId],
    );
  }

  async currentEvaluation(ideaId: string, user: AuthUser) {
    await this.access.assertVisible(user, ideaId);
    const [ev] = await this.ds.query(`SELECT * FROM idea_evaluations WHERE idea_id = $1 AND is_current`, [ideaId]);
    if (!ev) throw Errors.notFound('Evaluation');
    return this.evaluationView(ev, user);
  }

  async evaluationHistory(ideaId: string, user: AuthUser) {
    await this.access.assertVisible(user, ideaId);
    return this.ds.query(
      `SELECT id, idea_version_number AS "ideaVersionNumber", overall_score::float AS "overallScore", score_low::float AS "scoreLow", score_high::float AS "scoreHigh",
              report_status AS "reportStatus", confidence, method, evaluation_run_id AS "evaluationRunId", aggregation_sequence AS "aggregationSequence", is_current AS "isCurrent", created_at AS "createdAt",
              (SELECT json_object_agg(criterion_code, score) FROM evaluation_criterion_scores s WHERE s.evaluation_id = e.id) AS "criterionScores"
       FROM idea_evaluations e WHERE idea_id = $1 ORDER BY created_at DESC`,
      [ideaId],
    );
  }

  async agentSummaries(runId: string, user: AuthUser) {
    const details = hasPermission(user, 'ai:execution_details');
    const cost = hasPermission(user, 'admin:ai_models');
    const rows = await this.ds.query(
      `SELECT ra.id AS "runAgentId", a.slug AS "agentSlug", a.name, v.version_number AS "agentVersion", ra.status, ra.selection_reasons AS reasons, ra.is_mandatory AS "isMandatory",
              ra.used_fallback AS "usedFallback", ra.attempt_count AS attempts, ra.started_at AS "startedAt", ra.finished_at AS "finishedAt", ra.last_error_code AS "lastErrorCode",
              m.display_name AS model, r.summary, r.strengths, r.concerns, r.risks, r.recommendations, r.clarification_questions AS "clarificationQuestions",
              r.criterion_assessments AS "criterionAssessments", r.information_sufficiency AS "informationSufficiency", r.advisory_recommendation AS "advisoryRecommendation",
              r.effort_estimate AS "effortEstimate", r.custom_findings AS "customFindings",
              (SELECT json_object_agg(c.criterion_code, c.role) FROM ai_agent_evaluation_criteria c WHERE c.agent_version_id = ra.agent_version_id) AS "criteriaRoles",
              (SELECT json_build_object('inputTokens', COALESCE(sum(u.input_tokens),0), 'outputTokens', COALESCE(sum(u.output_tokens),0), 'estimatedCost', sum(u.estimated_cost))
                 FROM ai_model_usage_logs u JOIN ai_agent_executions x ON x.id = u.agent_execution_id WHERE x.run_agent_id = ra.id) AS usage
       FROM ai_evaluation_run_agents ra JOIN ai_agents a ON a.id = ra.agent_id JOIN ai_agent_versions v ON v.id = ra.agent_version_id
       LEFT JOIN ai_models m ON m.id = ra.final_model_id LEFT JOIN ai_agent_results r ON r.run_agent_id = ra.id
       WHERE ra.run_id = $1 ORDER BY ra.execution_order`,
      [runId],
    );
    const advisoryVisible = details || hasPermission(user, 'decisions:make');
    return rows.map((r: Record<string, unknown>) => {
      const { model, usedFallback, attempts, startedAt, finishedAt, usage, lastErrorCode, advisoryRecommendation, agentVersion, ...rest } = r;
      const latencyMs = startedAt && finishedAt ? new Date(finishedAt as string).getTime() - new Date(startedAt as string).getTime() : null;
      return {
        ...rest,
        failureReason: r.status === 'FAILED' ? 'The specialist could not complete its evaluation.' : null,
        ...(advisoryVisible ? { advisoryRecommendation } : {}),
        // Technical fields only with ai:execution_details (api-design §evaluations, D-06).
        ...(details ? { agentVersion, latencyMs, model, usedFallback, attempts, startedAt, finishedAt, lastErrorCode } : {}),
        ...(cost ? { usage } : {}),
      };
    });
  }

  async run(runId: string, user: AuthUser, assertVisible = true) {
    const [run] = await this.ds.query(`SELECT * FROM ai_evaluation_runs WHERE id = $1`, [runId]);
    if (!run) throw Errors.notFound('Evaluation run');
    if (assertVisible) await this.access.assertVisible(user, run.idea_id);
    const details = hasPermission(user, 'ai:execution_details');
    const agents = await this.agentSummaries(runId, user);
    const excludedSlugs = (run.excluded_agents as { slug: string; reason: string }[]).map((e) => e.slug);
    const names = excludedSlugs.length ? await this.ds.query(`SELECT slug, name FROM ai_agents WHERE slug = ANY($1)`, [excludedSlugs]) : [];
    return {
      id: run.id, ideaId: run.idea_id, ideaVersionNumber: run.idea_version_number, trigger: run.trigger, mode: run.mode, modeUpgradedReason: run.mode_upgraded_reason,
      status: run.status, classificationStatus: run.classification_status, autostartAt: run.autostart_at, rerunReasonCode: run.rerun_reason_code, overrideReason: run.override_reason,
      coverageGapsAcknowledged: run.coverage_gaps_acknowledged, createdAt: run.created_at, startedAt: run.started_at, finishedAt: run.finished_at,
      excluded: (run.excluded_agents as { slug: string; reason: string }[]).map((e) => ({ ...e, name: names.find((n: { slug: string }) => n.slug === e.slug)?.name ?? e.slug })),
      agents: agents.map((a: Record<string, unknown>) => ({ runAgentId: a.runAgentId, agentSlug: a.agentSlug, name: a.name, status: a.status, reasons: a.reasons, isMandatory: a.isMandatory, ...(details ? { agentVersion: a.agentVersion, latencyMs: a.latencyMs, model: a.model, usedFallback: a.usedFallback, attempts: a.attempts } : {}) })),
      ...(details ? { estimate: run.estimate } : {}),
    };
  }

  async runs(ideaId: string, user: AuthUser) {
    await this.access.assertVisible(user, ideaId);
    return this.ds.query(
      `SELECT r.id, r.trigger, r.mode, r.status, r.rerun_reason_code AS "rerunReasonCode", r.override_reason AS "overrideReason", r.created_at AS "createdAt", r.finished_at AS "finishedAt",
              (SELECT report_status FROM idea_evaluations e WHERE e.evaluation_run_id = r.id ORDER BY aggregation_sequence DESC LIMIT 1) AS "reportStatus",
              CASE WHEN u.id IS NULL THEN NULL ELSE json_build_object('id', u.id, 'fullName', u.full_name) END AS "requestedBy"
       FROM ai_evaluation_runs r LEFT JOIN users u ON u.id = r.requested_by WHERE r.idea_id = $1 ORDER BY r.created_at DESC`,
      [ideaId],
    );
  }

  async agentDetail(runId: string, runAgentId: string, user: AuthUser) {
    const [run] = await this.ds.query(`SELECT idea_id FROM ai_evaluation_runs WHERE id = $1`, [runId]);
    if (!run) throw Errors.notFound('Evaluation run');
    await this.access.assertVisible(user, run.idea_id);
    const agent = (await this.agentSummaries(runId, user)).find((a: { runAgentId: string }) => a.runAgentId === runAgentId);
    if (!agent) throw Errors.notFound('Agent entry');
    if (!hasPermission(user, 'ai:execution_details')) return agent;
    const attempts = await this.ds.query(
      `SELECT x.attempt_number AS "attemptNumber", m.display_name AS model, x.outcome, x.error_code AS "errorCode", x.validation_errors AS "validationErrors", x.repair_attempted AS "repairAttempted",
              x.latency_ms AS "latencyMs", x.started_at AS "startedAt", x.finished_at AS "finishedAt", ${hasPermission(user, 'admin:ai_models') ? 'x.raw_output AS "rawOutput",' : ''} x.triggered_by AS "triggeredBy"
       FROM ai_agent_executions x LEFT JOIN ai_models m ON m.id = x.model_id WHERE x.run_agent_id = $1 ORDER BY x.attempt_number`,
      [runAgentId],
    );
    return { ...agent, attemptLog: attempts };
  }

  async consolidatedForRun(runId: string, user: AuthUser, sequence?: number) {
    const [run] = await this.ds.query(`SELECT idea_id FROM ai_evaluation_runs WHERE id = $1`, [runId]);
    if (!run) throw Errors.notFound('Evaluation run');
    await this.access.assertVisible(user, run.idea_id);
    const [ev] = await this.ds.query(
      `SELECT * FROM idea_evaluations WHERE evaluation_run_id = $1 ${sequence ? 'AND aggregation_sequence = $2' : ''} ORDER BY aggregation_sequence DESC LIMIT 1`,
      sequence ? [runId, sequence] : [runId],
    );
    if (!ev) throw Errors.notFound('Evaluation');
    return this.evaluationView(ev, user);
  }

  // ───────────── similarities and suggestions ─────────────
  async similarities(ideaId: string, user: AuthUser) {
    await this.access.assertVisible(user, ideaId);
    const rows = await this.ds.query(
      `SELECT s.*, o.id AS other_id, o.reference_code AS other_ref, o.title AS other_title, o.status AS other_status, d.name AS other_dept, s.idea_a_id = $1 AS this_is_a
       FROM idea_similarities s JOIN ideas o ON o.id = CASE WHEN s.idea_a_id = $1 THEN s.idea_b_id ELSE s.idea_a_id END JOIN departments d ON d.id = o.department_id
       WHERE (s.idea_a_id = $1 OR s.idea_b_id = $1) ORDER BY s.status = 'OPEN' DESC, s.cosine_similarity DESC`,
      [ideaId],
    );
    const showTitle = await this.settings.get('ideas.restricted_preview_show_title');
    const out = [];
    for (const r of rows) {
      const visible = await this.access.canSee(user, r.other_id);
      const base = { id: r.id, similarity: Number(r.cosine_similarity), relationship: r.relationship, status: r.status, lowerConfidence: r.method !== 'LLM' };
      if (!visible) {
        // Restricted preview (api-design §1.2): no description, submitter or overlap explanation.
        out.push({ ...base, restricted: true, otherIdea: { id: r.other_id, referenceCode: r.other_ref, title: showTitle ? r.other_title : null, status: r.other_status, department: r.other_dept } });
        continue;
      }
      out.push({
        ...base, restricted: false, verdict: r.verdict,
        otherIdea: { id: r.other_id, referenceCode: r.other_ref, title: r.other_title, status: r.other_status, department: r.other_dept },
        overlapSummary: r.overlap_summary, sharedConcepts: r.shared_concepts,
        differences: (r.differences as { aspect: string; ideaA: string; ideaB: string }[]).map((d) => ({ aspect: d.aspect, thisIdea: r.this_is_a ? d.ideaA : d.ideaB, otherIdea: r.this_is_a ? d.ideaB : d.ideaA })),
        recommendedAction: r.recommended_action, recommendationRationale: r.recommendation_rationale, provenance: { method: r.method, createdAt: r.created_at },
      });
    }
    return out;
  }

  async compare(a: string, b: string, user: AuthUser) {
    await this.access.assertVisible(user, a);
    await this.access.assertVisible(user, b);
    const ideas = await this.ds.query(
      `SELECT i.id, i.reference_code AS "referenceCode", i.title, i.description, i.problem_statement AS "problemStatement", i.proposed_solution AS "proposedSolution",
              i.expected_impact AS "expectedImpact", i.target_users AS "targetUsers", i.status, d.name AS department, u.full_name AS submitter,
              (SELECT json_build_object('overallScore', overall_score::float, 'reportStatus', report_status, 'confidence', confidence, 'summary', summary) FROM idea_evaluations e WHERE e.idea_id = i.id AND e.is_current) AS evaluation
       FROM ideas i JOIN departments d ON d.id = i.department_id JOIN users u ON u.id = i.submitter_id WHERE i.id = ANY($1)`,
      [[a, b]],
    );
    const sims = (await this.similarities(a, user)).find((s: { otherIdea: { id: string } }) => s.otherIdea.id === b) ?? null;
    return { a: ideas.find((i: { id: string }) => i.id === a), b: ideas.find((i: { id: string }) => i.id === b), similarity: sims };
  }

  async suggestions(ideaId: string, user: AuthUser) {
    const [idea] = await this.ds.query(`SELECT submitter_id, current_version FROM ideas WHERE id = $1`, [ideaId]);
    if (!idea) throw Errors.notFound('Idea');
    await this.access.assertVisible(user, ideaId);
    const allowed = idea.submitter_id === user.id || hasPermission(user, 'reviews:perform') || hasPermission(user, 'decisions:make') || hasPermission(user, 'ideas:read_all');
    if (!allowed) throw Errors.forbidden();
    return this.ds.query(
      `SELECT id, category, title, body, details, priority, status, source_agent_slugs AS "sourceAgents", method, idea_version_number AS "ideaVersionNumber",
              applied_in_version AS "appliedInVersion", responded_at AS "respondedAt", created_at AS "createdAt"
       FROM idea_suggestions WHERE idea_id = $1 AND (idea_version_number = $2 OR status IN ('ACCEPTED','APPLIED'))
       ORDER BY CASE priority WHEN 'HIGH' THEN 0 WHEN 'MEDIUM' THEN 1 ELSE 2 END, created_at`,
      [ideaId, idea.current_version],
    );
  }
}
