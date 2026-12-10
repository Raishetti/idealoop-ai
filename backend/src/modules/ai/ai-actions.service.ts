import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { AuthUser, hasPermission } from '../../common/auth';
import { rowsOf } from '../../core/sql';
import { Errors } from '../../common/errors';
import { IdeasService } from '../ideas/ideas.service';
import { AuditService } from '../../core/audit.service';
import { SettingsService } from '../../core/settings.service';
import { IdeaAccessPolicy } from '../ideas/access-policy.service';
import { PRE_DECISION_STATUSES } from '../ideas/workflow';
import { EvaluationOrchestrator, RunMode } from './orchestrator.service';
import { AiPipelineService } from './pipeline.service';

export interface StartRunInput {
  mode: RunMode;
  reasonCode: string;
  reason: string;
  addAgents?: string[];
  removeAgents?: string[];
  manualAgents?: string[];
  acknowledgeCoverageGaps?: boolean;
  startImmediately?: boolean;
  forceReclassify?: boolean;
}

/** Commands on AI results (re-run, retry, category correction, suggestion responses), with BR-R/BR-C rules. */
@Injectable()
export class AiActionsService {
  constructor(
    private readonly ds: DataSource,
    private readonly access: IdeaAccessPolicy,
    private readonly orchestrator: EvaluationOrchestrator,
    private readonly pipeline: AiPipelineService,
    private readonly settings: SettingsService,
    private readonly audit: AuditService,
    private readonly ideas: IdeasService,
  ) {}

  private async preDecisionIdea(ideaId: string) {
    const [idea] = await this.ds.query(`SELECT id, status, current_version, submitter_id FROM ideas WHERE id = $1`, [ideaId]);
    if (!idea) throw Errors.notFound('Idea');
    if (!PRE_DECISION_STATUSES.includes(idea.status)) throw Errors.conflict('EVALUATION_LOCKED', 'Evaluations are locked after the decision (or before the first evaluation).');
    return idea;
  }

  /** Re-run limit for reviewers (BR-R03). Committee and admins are unlimited but audited. */
  private async assertRerunQuota(ideaId: string, user: AuthUser) {
    if (hasPermission(user, 'ideas:read_all')) return;
    const max = await this.settings.get('rerun.max_per_reviewer_per_idea_per_day');
    const [{ n }] = await this.ds.query(
      `SELECT count(*)::int AS n FROM ai_evaluation_runs WHERE idea_id = $1 AND requested_by = $2 AND trigger = 'MANUAL_RERUN' AND created_at > now() - interval '1 day'`,
      [ideaId, user.id],
    );
    if (n >= max) throw Errors.rateLimited(`You can re-run this idea's evaluation ${max} times a day. Try again tomorrow or ask the committee.`);
  }

  async preview(ideaId: string, input: Partial<StartRunInput>, user: AuthUser) {
    await this.access.assertVisible(user, ideaId);
    await this.access.assertAiPower(user, ideaId, 'ai:evaluate');
    const idea = await this.preDecisionIdea(ideaId);
    const categories = await this.orchestrator.activeCategories(ideaId);
    const cls = categories.length && !input.forceReclassify ? { status: 'CONFIDENT' as const, method: 'MANUAL' as const, categories, agentVersionId: null, modelId: null } : undefined;
    return this.orchestrator.preview({ ideaId, versionNumber: idea.current_version, trigger: 'MANUAL_RERUN', mode: input.mode ?? 'AUTOMATIC', requestedBy: user.id, ...input }, cls);
  }

  async startRun(ideaId: string, input: StartRunInput, user: AuthUser) {
    await this.access.assertVisible(user, ideaId);
    await this.access.assertAiPower(user, ideaId, 'ai:evaluate');
    const idea = await this.preDecisionIdea(ideaId);
    if (input.reason.trim().length < (input.reasonCode === 'OTHER' ? 40 : 20)) {
      throw Errors.validation(`Explain the reason in at least ${input.reasonCode === 'OTHER' ? 40 : 20} characters.`, [{ field: 'reason', issue: 'too short' }]);
    }
    await this.assertRerunQuota(ideaId, user);
    const categories = await this.orchestrator.activeCategories(ideaId);
    const cls = categories.length && !input.forceReclassify ? { status: 'CONFIDENT' as const, method: 'MANUAL' as const, categories, agentVersionId: null, modelId: null } : undefined;
    const { runId, awaiting } = await this.orchestrator.plan(
      {
        ideaId, versionNumber: idea.current_version, trigger: 'MANUAL_RERUN', mode: input.mode, requestedBy: user.id, rerunReasonCode: input.reasonCode, overrideReason: input.reason,
        addAgents: input.addAgents, removeAgents: input.removeAgents, manualAgents: input.manualAgents, acknowledgeCoverageGaps: input.acknowledgeCoverageGaps,
        startImmediately: input.startImmediately ?? input.mode !== 'AUTOMATIC', forceReclassify: input.forceReclassify,
      },
      cls,
    );
    await this.audit.log(this.ds.manager, { actorId: user.id, action: 'ai.rerun_requested', entityType: 'idea', entityId: ideaId, after: { runId, mode: input.mode, reasonCode: input.reasonCode } });
    if (!awaiting) await this.orchestrator.start(runId, user.id);
    return { runId, status: awaiting ? 'AWAITING_SELECTION' : 'STARTED' };
  }

  async adjustSelection(runId: string, input: { addAgents?: string[]; removeAgents?: string[]; acknowledgeCoverageGaps?: boolean; reason?: string }, user: AuthUser) {
    const [run] = await this.ds.query(`SELECT idea_id FROM ai_evaluation_runs WHERE id = $1`, [runId]);
    if (!run) throw Errors.notFound('Evaluation run');
    await this.access.assertVisible(user, run.idea_id);
    await this.access.assertAiPower(user, run.idea_id, 'ai:evaluate');
    return this.orchestrator.adjustAwaitingRun(runId, { addAgents: input.addAgents, removeAgents: input.removeAgents, acknowledgeCoverageGaps: input.acknowledgeCoverageGaps, overrideReason: input.reason, requestedBy: user.id });
  }

  async startAwaiting(runId: string, user: AuthUser) {
    const [run] = await this.ds.query(`SELECT idea_id, status FROM ai_evaluation_runs WHERE id = $1`, [runId]);
    if (!run) throw Errors.notFound('Evaluation run');
    await this.access.assertVisible(user, run.idea_id);
    await this.access.assertAiPower(user, run.idea_id, 'ai:evaluate');
    if (run.status !== 'AWAITING_SELECTION') throw Errors.conflict('RUN_NOT_AWAITING', 'This run is not waiting for selection.');
    await this.pipeline.startAwaitingRun(runId, user.id);
    return { runId, status: 'STARTED' };
  }

  async cancel(runId: string, user: AuthUser) {
    const [run] = await this.ds.query(`SELECT idea_id FROM ai_evaluation_runs WHERE id = $1`, [runId]);
    if (!run) throw Errors.notFound('Evaluation run');
    await this.access.assertAiPower(user, run.idea_id, 'ai:evaluate');
    const res = await this.ds.query(`UPDATE ai_evaluation_runs SET status = 'CANCELLED', finished_at = now(), updated_at = now() WHERE id = $1 AND status IN ('PLANNED','AWAITING_SELECTION') RETURNING id`, [runId]);
    if (!(Array.isArray(res[0]) ? res[0] : res).length) throw Errors.conflict('RUN_NOT_CANCELLABLE', 'Only runs that have not started can be cancelled.');
    return { runId, status: 'CANCELLED' };
  }

  async retryAgent(runId: string, runAgentId: string, user: AuthUser) {
    const [run] = await this.ds.query(`SELECT idea_id FROM ai_evaluation_runs WHERE id = $1`, [runId]);
    if (!run) throw Errors.notFound('Evaluation run');
    await this.access.assertVisible(user, run.idea_id);
    await this.access.assertAiPower(user, run.idea_id, 'ai:evaluate');
    await this.preDecisionIdea(run.idea_id);
    const [entry] = await this.ds.query(`SELECT id FROM ai_evaluation_run_agents WHERE id = $1 AND run_id = $2`, [runAgentId, runId]);
    if (!entry) throw Errors.notFound('Agent entry');
    const r = await this.orchestrator.retryAgent(runAgentId, user.id);
    await this.audit.log(this.ds.manager, { actorId: user.id, action: 'ai.agent_retried', entityType: 'evaluation_run', entityId: runId, after: { runAgentId, ...r } });
    return r;
  }

  /** Manual category correction (BR-C03, MA-03). Keeps history; optional immediate re-run. */
  async setCategories(ideaId: string, input: { categories: { categoryId: string; isPrimary: boolean }[]; reason: string; rerunEvaluation: boolean }, user: AuthUser) {
    await this.access.assertVisible(user, ideaId);
    await this.access.assertAiPower(user, ideaId, 'ai:classify');
    const idea = await this.preDecisionIdea(ideaId);
    const max = await this.settings.get('classification.max_categories');
    if (!input.categories.length || input.categories.length > max) throw Errors.validation(`Choose between 1 and ${max} categories.`);
    if (input.categories.filter((c) => c.isPrimary).length !== 1) throw Errors.validation('Mark exactly one category as primary.');
    const ids = input.categories.map((c) => c.categoryId);
    const valid = await this.ds.query(`SELECT id FROM idea_categories WHERE id = ANY($1) AND is_active`, [ids]);
    if (valid.length !== new Set(ids).size) throw Errors.validation('Unknown or inactive category.');
    await this.ds.transaction(async (em) => {
      const before = await em.query(`SELECT category_id, source, is_primary FROM idea_category_assignments WHERE idea_id = $1 AND is_active`, [ideaId]);
      await em.query(`UPDATE idea_category_assignments SET is_active = false, deactivated_at = now(), deactivated_by = $2 WHERE idea_id = $1 AND is_active`, [ideaId, user.id]);
      for (const c of input.categories) {
        await em.query(
          `INSERT INTO idea_category_assignments (idea_id, category_id, idea_version_number, source, is_primary, rationale, assigned_by) VALUES ($1,$2,$3,'MANUAL',$4,$5,$6)`,
          [ideaId, c.categoryId, idea.current_version, c.isPrimary, input.reason, user.id],
        );
      }
      await this.audit.log(em, { actorId: user.id, action: 'idea.categories_corrected', entityType: 'idea', entityId: ideaId, before, after: input });
    });
    if (input.rerunEvaluation) {
      const { runId } = await this.orchestrator.plan({ ideaId, versionNumber: idea.current_version, trigger: 'CATEGORY_CHANGE', mode: 'AUTOMATIC', requestedBy: user.id, startImmediately: true }, {
        status: 'MANUAL', method: 'MANUAL', categories: await this.orchestrator.activeCategories(ideaId), agentVersionId: null, modelId: null,
      });
      await this.orchestrator.start(runId, user.id);
      return { rerun: true, runId };
    }
    return { rerun: false };
  }

  async respondToSuggestion(suggestionId: string, status: 'ACCEPTED' | 'DISMISSED', user: AuthUser) {
    const [s] = await this.ds.query(`SELECT s.id, s.status, i.submitter_id FROM idea_suggestions s JOIN ideas i ON i.id = s.idea_id WHERE s.id = $1`, [suggestionId]);
    if (!s || s.submitter_id !== user.id) throw Errors.notFound('Suggestion');
    if (s.status === 'APPLIED') throw Errors.conflict('SUGGESTION_APPLIED', 'This suggestion was already applied.');
    await this.ds.query(`UPDATE idea_suggestions SET status = $2, responded_by = $3, responded_at = now() WHERE id = $1`, [suggestionId, status, user.id]);
    return { id: suggestionId, status };
  }

  /** Proposes field values from accepted suggestions; the owner confirms with a normal PATCH + submit (BR-I02). */
  async applySuggestions(ideaId: string, user: AuthUser) {
    const [idea] = await this.ds.query(`SELECT * FROM ideas WHERE id = $1`, [ideaId]);
    if (!idea || idea.submitter_id !== user.id) throw Errors.notFound('Idea');
    if (!['AI_EVALUATED', 'NEEDS_REVISION'].includes(idea.status)) throw Errors.conflict('IDEA_NOT_EDITABLE', 'Suggestions can be applied after evaluation or when changes are requested.');
    const accepted = await this.ds.query(`SELECT id, category, title, body, details FROM idea_suggestions WHERE idea_id = $1 AND status = 'ACCEPTED'`, [ideaId]);
    if (!accepted.length) throw Errors.rule('NO_ACCEPTED_SUGGESTIONS', 'Accept at least one suggestion first.');
    const proposed: Record<string, string> = {};
    const problem = accepted.find((a: { category: string }) => a.category === 'PROBLEM_STATEMENT');
    if (problem) proposed.problemStatement = (problem.details?.proposed ?? problem.body).slice(0, 2000);
    const solutionParts = accepted.filter((a: { category: string }) => ['MVP_SCOPE', 'REFINEMENT', 'EDGE_CASE', 'RISK'].includes(a.category))
      .map((a: { category: string; title: string; body: string }) => `${a.category === 'MVP_SCOPE' ? 'MVP' : a.category === 'RISK' ? 'Risk mitigation' : a.category === 'EDGE_CASE' ? 'Edge case' : 'Refinement'} — ${a.title}: ${a.body}`);
    if (solutionParts.length) proposed.proposedSolution = [idea.proposed_solution, ...solutionParts].filter(Boolean).join('\n').slice(0, 3000);
    const metrics = accepted.filter((a: { category: string }) => a.category === 'SUCCESS_METRIC').map((a: { title: string; body: string }) => `${a.title} (${a.body})`);
    if (metrics.length) proposed.expectedImpact = [idea.expected_impact, `Success measures: ${metrics.join('; ')}`].filter(Boolean).join('\n').slice(0, 1000);
    if (idea.status === 'NEEDS_REVISION' && idea.revision_count >= (await this.settings.get('workflow.max_revisions'))) {
      throw Errors.rule('REVISION_LIMIT_REACHED', 'The revision limit is reached; the committee will decide.');
    }
    const ids = accepted.map((a: { id: string }) => a.id);
    // BR-I02: applying writes the accepted changes, marks the suggestions applied in the new version and resubmits.
    await this.ds.transaction(async (em) => {
      const res = await em.query(
        `UPDATE ideas SET problem_statement = COALESCE($3, problem_statement), proposed_solution = COALESCE($4, proposed_solution),
                expected_impact = COALESCE($5, expected_impact), row_version = row_version + 1, updated_at = now()
         WHERE id = $1 AND row_version = $2 RETURNING id`,
        [ideaId, idea.row_version, proposed.problemStatement ?? null, proposed.proposedSolution ?? null, proposed.expectedImpact ?? null],
      );
      if (!rowsOf(res).length) throw Errors.conflict('CONCURRENT_MODIFICATION', 'This idea changed meanwhile. Reload and try again.');
      await em.query(`UPDATE idea_suggestions SET status = 'APPLIED', applied_in_version = $2, responded_at = COALESCE(responded_at, now()) WHERE id = ANY($1)`, [ids, idea.current_version + 1]);
      await this.audit.log(em, { actorId: user.id, action: 'SUGGESTIONS_APPLIED', entityType: 'idea', entityId: ideaId, after: { suggestionIds: ids, fields: Object.keys(proposed) } });
    });
    const submitted = await this.ideas.submit(ideaId, user, `Applied ${ids.length} AI suggestion${ids.length === 1 ? '' : 's'}`);
    return { applied: ids.length, fields: Object.keys(proposed), ...submitted };
  }

  async dismissSimilarity(similarityId: string, reason: string, user: AuthUser) {
    const [s] = await this.ds.query(`SELECT s.*, a.submitter_id AS a_owner, b.submitter_id AS b_owner FROM idea_similarities s JOIN ideas a ON a.id = s.idea_a_id JOIN ideas b ON b.id = s.idea_b_id WHERE s.id = $1`, [similarityId]);
    if (!s) throw Errors.notFound('Similarity');
    const owner = [s.a_owner, s.b_owner].includes(user.id);
    if (!owner && !hasPermission(user, 'reviews:perform') && !hasPermission(user, 'ideas:merge')) throw Errors.forbidden();
    if (!(await this.access.canSee(user, s.idea_a_id)) || !(await this.access.canSee(user, s.idea_b_id))) throw Errors.notFound('Similarity');
    await this.ds.transaction(async (em) => {
      await em.query(`UPDATE idea_similarities SET status = 'DISMISSED', resolved_by = $2, resolved_at = now(), resolution_note = $3, updated_at = now() WHERE id = $1`, [similarityId, user.id, reason]);
      await this.audit.log(em, { actorId: user.id, action: 'similarity.dismissed', entityType: 'similarity', entityId: similarityId, after: { reason } });
    });
    return { id: similarityId, status: 'DISMISSED' };
  }
}
