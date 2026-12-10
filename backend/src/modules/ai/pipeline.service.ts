import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OnEvent } from '@nestjs/event-emitter';
import { Cron, CronExpression } from '@nestjs/schedule';
import { DataSource } from 'typeorm';
import { NotificationsService } from '../../core/notifications.service';
import { rowsOf } from '../../core/sql';
import { IDEA_SUBMITTED, IdeaSubmittedEvent } from '../ideas/ideas.service';
import { IdeaTransitionService } from '../ideas/transitions.service';
import { ClassificationService } from './classification.service';
import { DuplicatesService } from './duplicates.service';
import { EvaluationOrchestrator } from './orchestrator.service';
import { AiRegistryService } from './registry.service';
import { SuggestionsService } from './suggestions.service';

type StepName = 'EMBEDDING' | 'DUPLICATES' | 'CLASSIFICATION' | 'EVALUATION' | 'SUGGESTIONS' | 'FINALISE';
interface Step { name: StepName; status: 'RUNNING' | 'SUCCEEDED' | 'FAILED' | 'WAITING' | 'SKIPPED'; method?: string; latencyMs?: number; error?: string }

/**
 * Full AI pipeline per submission (ai-architecture §3), tracked in ai_jobs so the UI can poll progress and
 * so jobs survive restarts (ADR-006). AI judgement never changes status except SUBMITTED → AI_EVALUATED (BR-G01).
 */
@Injectable()
export class AiPipelineService implements OnApplicationBootstrap {
  private readonly logger = new Logger('AiPipeline');

  constructor(
    private readonly ds: DataSource,
    private readonly config: ConfigService,
    private readonly orchestrator: EvaluationOrchestrator,
    private readonly classification: ClassificationService,
    private readonly duplicates: DuplicatesService,
    private readonly suggestions: SuggestionsService,
    private readonly registry: AiRegistryService,
    private readonly transitions: IdeaTransitionService,
    private readonly notifications: NotificationsService,
  ) {}

  @OnEvent(IDEA_SUBMITTED, { promisify: true })
  async onSubmitted(e: IdeaSubmittedEvent) {
    const [job] = await this.ds.query(
      `SELECT id FROM ai_jobs WHERE idea_id = $1 AND idea_version_number = $2 AND status = 'PENDING' ORDER BY created_at DESC LIMIT 1`,
      [e.ideaId, e.versionNumber],
    );
    if (!job) return;
    if (this.config.get('AI_PIPELINE_INLINE')) await this.run(job.id, e.trigger);
    else setImmediate(() => this.run(job.id, e.trigger).catch((err) => this.logger.error(err.stack)));
  }

  private async setStep(jobId: string, step: Step) {
    await this.ds.query(
      `UPDATE ai_jobs SET steps = (SELECT COALESCE(jsonb_agg(s) FILTER (WHERE s->>'name' <> $2), '[]'::jsonb) FROM jsonb_array_elements(steps) s) || $3::jsonb WHERE id = $1`,
      [jobId, step.name, JSON.stringify([step])],
    );
  }

  private async timed<T>(jobId: string, name: StepName, fn: () => Promise<{ method?: string; value: T; status?: Step['status'] }>): Promise<T | undefined> {
    const t = Date.now();
    await this.setStep(jobId, { name, status: 'RUNNING' });
    try {
      const r = await fn();
      await this.setStep(jobId, { name, status: r.status ?? 'SUCCEEDED', method: r.method, latencyMs: Date.now() - t });
      return r.value;
    } catch (err) {
      this.logger.error(`Step ${name} failed for job ${jobId}: ${(err as Error).stack}`);
      await this.setStep(jobId, { name, status: 'FAILED', latencyMs: Date.now() - t, error: 'Step failed; a fallback was used where available.' });
      return undefined;
    }
  }

  async run(jobId: string, trigger: 'SUBMISSION' | 'RESUBMISSION' = 'SUBMISSION') {
    const [job] = rowsOf(
      await this.ds.query(`UPDATE ai_jobs SET status = 'RUNNING', started_at = now(), attempts = attempts + 1 WHERE id = $1 AND status IN ('PENDING','RUNNING') RETURNING *`, [jobId]),
    );
    if (!job) return;
    const idea = await this.orchestrator.ideaContext(job.idea_id, job.idea_version_number);

    const vec = await this.timed(jobId, 'EMBEDDING', async () => {
      const v = await this.duplicates.embedIdea(job.idea_id, job.idea_version_number);
      return { value: v, method: v ? 'EMBEDDING' : 'LEXICAL_FALLBACK', status: v ? 'SUCCEEDED' : 'SKIPPED' };
    });
    await this.timed(jobId, 'DUPLICATES', async () => {
      const r = await this.duplicates.detect(job.idea_id, job.idea_version_number, idea, vec ?? null);
      return { value: r, method: r.method };
    });

    const waiting = await this.timed(jobId, 'EVALUATION', async () => {
      const runnable = await this.registry.anyEvaluatorRunnable();
      if (!runnable) {
        const cls = await this.classification.classify(idea, { llmAllowed: false });
        await this.ds.transaction((em) => this.classification.persist(em, idea.id, idea.versionNumber, cls, null));
        await this.orchestrator.persistHeuristic(job.idea_id, job.idea_version_number, jobId, null);
        return { value: false, method: 'HEURISTIC_FALLBACK' };
      }
      const { runId, awaiting } = await this.orchestrator.plan({ ideaId: job.idea_id, versionNumber: job.idea_version_number, trigger, mode: 'AUTOMATIC', jobId, requestedBy: null });
      if (awaiting) {
        await this.notifyAwaiting(job.idea_id, idea.referenceCode);
        return { value: true, method: 'MULTI_AGENT', status: 'WAITING' };
      }
      await this.orchestrator.start(runId, null);
      return { value: false, method: 'MULTI_AGENT' };
    });
    if (waiting === undefined) {
      // Evaluation crashed unexpectedly: never leave the idea stuck (NFR-03).
      await this.orchestrator.persistHeuristic(job.idea_id, job.idea_version_number, jobId, null).catch((e) => this.logger.error(e.stack));
    }
    if (waiting) return; // finalised when the HYBRID run is started (by a user or auto-start)
    await this.finalise(jobId);
  }

  private async notifyAwaiting(ideaId: string, ref: string) {
    const committee = await this.notifications.usersWithRole(this.ds.manager, 'COMMITTEE');
    await this.notifications.notify(this.ds.manager, {
      userIds: committee, type: 'AGENT_SELECTION_REQUIRED', title: `Confirm the specialists for ${ref}`,
      body: 'Classification was uncertain. Review the recommended specialists, or the plan starts automatically in 24 hours.',
      entityType: 'idea', entityId: ideaId, linkPath: `/ideas/${ideaId}?tab=evaluation&select=1`,
    });
  }

  /** Suggestions, the SUBMITTED → AI_EVALUATED transition (T2) and notifications. */
  async finalise(jobId: string) {
    const [job] = await this.ds.query(`SELECT * FROM ai_jobs WHERE id = $1`, [jobId]);
    const idea = await this.orchestrator.ideaContext(job.idea_id, job.idea_version_number);
    await this.timed(jobId, 'SUGGESTIONS', async () => {
      const r = await this.suggestions.generate(job.idea_id, job.idea_version_number, jobId, idea);
      return { value: r, method: r.method };
    });
    await this.timed(jobId, 'FINALISE', async () => {
      const [ev] = await this.ds.query(`SELECT report_status FROM idea_evaluations WHERE idea_id = $1 AND is_current`, [job.idea_id]);
      await this.ds.transaction(async (em) => {
        const [cur] = await em.query(`SELECT status, submitter_id, reference_code, title FROM ideas WHERE id = $1`, [job.idea_id]);
        if (cur.status === 'SUBMITTED') await this.transitions.apply(em, { ideaId: job.idea_id, to: 'AI_EVALUATED', actor: 'SYSTEM', userId: null, metadata: { jobId } });
        const partial = ev && ev.report_status !== 'COMPLETE';
        await this.notifications.notify(em, {
          userIds: [cur.submitter_id], type: partial ? 'EVALUATION_PARTIAL' : 'AI_EVALUATION_READY',
          title: partial ? `Evaluation of ${cur.reference_code} is ready but incomplete` : `Evaluation ready: ${cur.reference_code} ${cur.title}`,
          body: partial ? `Report status: ${ev.report_status.toLowerCase()}.` : undefined,
          entityType: 'idea', entityId: job.idea_id, linkPath: `/ideas/${job.idea_id}?tab=evaluation`,
        });
      });
      return { value: true };
    });
    const [steps] = await this.ds.query(`SELECT bool_or(s->>'status' = 'FAILED') AS failed FROM ai_jobs j, jsonb_array_elements(j.steps) s WHERE j.id = $1`, [jobId]);
    await this.ds.query(`UPDATE ai_jobs SET status = $2, finished_at = now() WHERE id = $1`, [jobId, steps?.failed ? 'PARTIAL' : 'SUCCEEDED']);
  }

  /** Called when a waiting HYBRID/MANUAL run is started: execute and resume the pipeline. */
  async startAwaitingRun(runId: string, userId: string | null) {
    const [run] = await this.ds.query(`SELECT ai_job_id FROM ai_evaluation_runs WHERE id = $1`, [runId]);
    await this.orchestrator.start(runId, userId);
    if (run?.ai_job_id) {
      await this.setStep(run.ai_job_id, { name: 'EVALUATION', status: 'SUCCEEDED', method: 'MULTI_AGENT' });
      await this.finalise(run.ai_job_id);
    }
  }

  /** HYBRID auto-start after `selection.hybrid_autostart_hours` (BR-C02). */
  @Cron(CronExpression.EVERY_MINUTE)
  async autostartDueRuns() {
    if (this.config.get('NODE_ENV') === 'test') return;
    const due = await this.ds.query(`SELECT id FROM ai_evaluation_runs WHERE status = 'AWAITING_SELECTION' AND autostart_at <= now()`);
    for (const r of due) await this.startAwaitingRun(r.id, null).catch((e) => this.logger.error(e.stack));
  }

  /** Boot-time recovery of interrupted jobs (ADR-006). */
  async onApplicationBootstrap() {
    if (this.config.get('NODE_ENV') === 'test') return;
    const stuck = await this.ds.query(
      `SELECT j.id FROM ai_jobs j WHERE j.status IN ('PENDING','RUNNING') AND j.created_at < now() - interval '1 minute'
       AND NOT EXISTS (SELECT 1 FROM ai_evaluation_runs r WHERE r.ai_job_id = j.id AND r.status = 'AWAITING_SELECTION')`,
    );
    for (const j of stuck) {
      await this.ds.query(`UPDATE ai_evaluation_runs SET status = 'CANCELLED', error_code = 'INTERRUPTED' WHERE ai_job_id = $1 AND status IN ('PLANNED','RUNNING','AGGREGATING')`, [j.id]);
      setImmediate(() => this.run(j.id).catch((e) => this.logger.error(e.stack)));
    }
    if (stuck.length) this.logger.log(`Re-queued ${stuck.length} interrupted AI job(s)`);
  }
}
