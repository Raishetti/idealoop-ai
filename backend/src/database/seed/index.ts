/* eslint-disable no-console */
/**
 * Seed and demo reset (sample-data-analysis.md §6).
 *
 *   npm run seed                    first-time seed of an empty database
 *   npm run demo:reset              drop everything, migrate and seed again
 *
 * The eight sample ideas from the problem statement are inserted verbatim and moved through the real
 * services as the fictional users, so every workflow rule applies. AI results come from running the real
 * pipeline now: with no model configured, the labelled heuristic fallback runs. Nothing AI-generated is
 * written by hand. Human content written here (reviews, comments, decisions, measurements) is fictional
 * and flagged as demo data.
 */
import 'reflect-metadata';
import { INestApplicationContext, Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DataSource } from 'typeorm';
import { AuthUser } from '../../common/auth';
import { dataSourceOptions } from '../data-source';
import { seedAiConfig } from './ai';
import { seedOrganisation, seedRbac, seedUsers } from './reference';

const SAMPLES: { ref: string; email: string; dept: string; title: string; description: string; expectedImpact: string }[] = [
  { ref: 'IDEA-001', email: 'asha.verma@northwind.demo', dept: 'QA', title: 'Automated QA Environment Booking Bot', description: 'A Slack bot that lets QA engineers reserve staging servers in 2-hour blocks and auto-releases them if idle, preventing accidental overwrites during regression runs.', expectedImpact: 'Saves ~5 hours/week of blocked testing across 4 squads.' },
  { ref: 'IDEA-002', email: 'rohan.mehta@northwind.demo', dept: 'DEV', title: 'Shared Staging Server Scheduler in Teams', description: 'Build a calendar booking tool inside Microsoft Teams so developers and testers can lock test environments before deploying branches and avoid clashing.', expectedImpact: 'Eliminates deployment collisions before release sign-off.' },
  { ref: 'IDEA-003', email: 'kiran.rao@northwind.demo', dept: 'DEVOPS', title: 'Smart Staging Lock & Auto-Teardown', description: 'Integrate CI/CD pipelines with a lightweight lock manager that blocks deployments to staging if active automated tests are running, and spins down idle containers at night.', expectedImpact: 'Cuts cloud staging costs by 25% and stops mid-test deployment failures.' },
  { ref: 'IDEA-004', email: 'neha.iyer@northwind.demo', dept: 'DBA', title: 'AI-Assisted Database Migration Reviewer', description: 'Scan SQL migration scripts in pull requests to flag missing indexes, table-locking ALTER statements, and rollback risks before DBA approval.', expectedImpact: 'Reduces production hotfixes and speeds up PR review turnaround by 40%.' },
  { ref: 'IDEA-005', email: 'vikram.singh@northwind.demo', dept: 'PMO', title: 'One-Click Client Holiday & Leave Sync', description: 'Parse outgoing OOO emails and calendar invites to flag mismatches between internal HRMS leave records and client billing sheets before month-end invoicing.', expectedImpact: 'Prevents invoice disputes and saves 12 hours/month for Finance.' },
  { ref: 'IDEA-006', email: 'meera.nair@northwind.demo', dept: 'ADMIN', title: 'Free Coffee Machine on 3rd Floor', description: "Install an espresso machine near the east wing pantry so people don't have to walk downstairs.", expectedImpact: 'Better employee mood.' },
  { ref: 'IDEA-007', email: 'neha.iyer@northwind.demo', dept: 'DBA', title: 'Automated PII Masking for Lower Environments', description: 'An automated data-sanitization pipeline that masks customer emails, phone numbers, and PAN/Aadhaar fields whenever production snapshots are cloned to QA.', expectedImpact: '100% compliance with data privacy audits and faster QA data refresh.' },
  { ref: 'IDEA-008', email: 'rohan.mehta@northwind.demo', dept: 'DEV', title: 'App Idea', description: 'We should use AI to write unit tests automatically for old code.', expectedImpact: 'Faster coding.' },
];

const DAY = 86_400_000;
const date = (offsetDays: number) => new Date(Date.now() + offsetDays * DAY).toISOString().slice(0, 10);

function fail(message: string): never {
  console.error(`\n✖ Seed failed: ${message}\n`);
  process.exit(1);
}

async function prepareDatabase(url: string, reset: boolean, password: string) {
  const ds = new DataSource(dataSourceOptions(url));
  await ds.initialize();
  if (reset) {
    console.log('• Dropping and recreating the schema');
    await ds.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  }
  await ds.query('CREATE EXTENSION IF NOT EXISTS vector').catch(() => undefined);
  const ran = await ds.runMigrations();
  console.log(`• Migrations: ${ran.length ? ran.map((m) => m.name).join(', ') : 'up to date'}`);
  const [{ n }] = await ds.query(`SELECT count(*)::int AS n FROM ideas`);
  if (n > 0) {
    await ds.destroy();
    fail('the database already contains ideas. Run "npm run demo:reset" to start over.');
  }
  await ds.transaction(async (em) => {
    await seedRbac(em);
    await seedOrganisation(em);
    await seedUsers(em, password);
    await seedAiConfig(em, process.env);
  });
  await ds.destroy();
  console.log('• Roles, departments, settings, 14 fictional users and the AI registry are in place');
}

class Scenario {
  private readonly ds: DataSource;
  private readonly users = new Map<string, AuthUser>();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private svc: Record<string, any> = {};

  constructor(private readonly app: INestApplicationContext) {
    this.ds = app.get(DataSource);
  }

  async init() {
    const { IdeasService } = await import('../../modules/ideas/ideas.service');
    const { IdeaAccessPolicy } = await import('../../modules/ideas/access-policy.service');
    const { ReviewsService } = await import('../../modules/reviews/reviews.service');
    const { DecisionsService } = await import('../../modules/reviews/decisions.service');
    const { CommentsService } = await import('../../modules/comments/comments.service');
    const { ImplementationService } = await import('../../modules/implementation/implementation.service');
    const { AiActionsService } = await import('../../modules/ai/ai-actions.service');
    const { SettingsService } = await import('../../core/settings.service');
    this.svc = {
      ideas: this.app.get(IdeasService), access: this.app.get(IdeaAccessPolicy), reviews: this.app.get(ReviewsService), decisions: this.app.get(DecisionsService),
      comments: this.app.get(CommentsService), impl: this.app.get(ImplementationService), ai: this.app.get(AiActionsService), settings: this.app.get(SettingsService),
    };
    const rows: { id: string; email: string }[] = await this.ds.query(`SELECT id, email::text AS email FROM users`);
    for (const r of rows) this.users.set(r.email.split('@')[0], (await this.svc.access.userContext(r.id))!);
  }

  u(handle: string): AuthUser {
    const user = this.users.get(handle);
    if (!user) fail(`unknown seed user ${handle}`);
    return user;
  }

  async create(sample: (typeof SAMPLES)[number]) {
    const owner = this.u(sample.email.split('@')[0]);
    const idea = await this.svc.ideas.create({ title: sample.title, description: sample.description, expectedImpact: sample.expectedImpact }, owner);
    // Keep the dataset's own identifiers; generated references start at IDEA-100 so they never collide.
    await this.ds.query(`UPDATE ideas SET reference_code = $2, source = 'SAMPLE_DATASET' WHERE id = $1`, [idea.id, sample.ref]);
    return idea.id as string;
  }

  /** Submits through the real pipeline and fails loudly if any step failed. */
  async submit(ideaId: string, ownerHandle: string, ref: string) {
    await this.svc.ideas.submit(ideaId, this.u(ownerHandle));
    const [job] = await this.ds.query(`SELECT status, error_code, error_message FROM ai_jobs WHERE idea_id = $1 ORDER BY created_at DESC LIMIT 1`, [ideaId]);
    if (!job) fail(`${ref}: no AI job was created`);
    if (job.status === 'FAILED') fail(`${ref}: AI pipeline failed (${job.error_code}: ${job.error_message})`);
    let [idea] = await this.ds.query(`SELECT status FROM ideas WHERE id = $1`, [ideaId]);
    if (idea.status === 'SUBMITTED') {
      // An uncertain classification waits for a committee member to confirm the specialists (BR-C02).
      const [run] = await this.ds.query(`SELECT id FROM ai_evaluation_runs WHERE idea_id = $1 AND status = 'AWAITING_SELECTION'`, [ideaId]);
      if (!run) fail(`${ref}: stuck in SUBMITTED with job status ${job.status}`);
      console.log(`  ${ref}: classification uncertain; Priya confirms the recommended specialists`);
      await this.svc.ai.startAwaiting(run.id, this.u('priya.menon'));
      [idea] = await this.ds.query(`SELECT status FROM ideas WHERE id = $1`, [ideaId]);
    }
    if (idea.status !== 'AI_EVALUATED') fail(`${ref}: expected AI_EVALUATED after the pipeline, found ${idea.status}`);
    const [ev] = await this.ds.query(`SELECT report_status, overall_score FROM idea_evaluations WHERE idea_id = $1 ORDER BY created_at DESC LIMIT 1`, [ideaId]);
    console.log(`  ${ref}: evaluated (${ev.report_status}${ev.overall_score !== null ? `, score ${Number(ev.overall_score).toFixed(0)}` : ''})`);
  }

  /** Sends to review with a named reviewer instead of the automatic pick, so the demo is predictable. */
  async toReview(ideaId: string, ownerHandle: string, reviewerHandle: string, dueInDays = 5) {
    await this.svc.settings.set('review.auto_assign', false, null);
    try {
      await this.svc.ideas.sendToReview(ideaId, this.u(ownerHandle));
    } finally {
      await this.svc.settings.set('review.auto_assign', true, null);
    }
    await this.svc.reviews.assign(ideaId, { reviewerIds: [this.u(reviewerHandle).id], stage: 'REVIEW', dueAt: new Date(Date.now() + dueInDays * DAY).toISOString() }, this.u('priya.menon'));
    const [r] = await this.ds.query(`SELECT id FROM idea_reviews WHERE idea_id = $1 AND reviewer_id = $2 AND status = 'ASSIGNED' ORDER BY created_at DESC LIMIT 1`, [ideaId, this.u(reviewerHandle).id]);
    await this.ds.query(`UPDATE idea_reviews SET is_demo_data = true WHERE id = $1`, [r.id]);
    return r.id as string;
  }

  async review(reviewId: string, reviewerHandle: string, dto: Record<string, unknown>) {
    return this.svc.reviews.submit(reviewId, dto, this.u(reviewerHandle));
  }

  async decide(ideaId: string, handle: string, dto: Record<string, unknown>) {
    await this.svc.decisions.decide(ideaId, dto, this.u(handle));
    await this.ds.query(`UPDATE idea_approvals SET is_demo_data = true WHERE idea_id = $1`, [ideaId]);
    await this.ds.query(`UPDATE idea_comments SET is_demo_data = true WHERE idea_id = $1 AND comment_type = 'DECISION_NOTE'`, [ideaId]);
  }

  async comment(ideaId: string, handle: string, dto: Record<string, unknown>) {
    const c = await this.svc.comments.create(ideaId, dto, this.u(handle));
    await this.ds.query(`UPDATE idea_comments SET is_demo_data = true WHERE id = $1`, [c.id]);
    return c.id as string;
  }

  /** Back-dates one idea's workflow timeline so dashboards show a realistic spread. AI operational logs keep their real times. */
  async backdate(ideaId: string, days: number) {
    const shift = `interval '${Math.round(days)} days'`;
    await this.ds.transaction(async (em) => {
      await em.query(`UPDATE ideas SET created_at = created_at - ${shift}, submitted_at = submitted_at - ${shift}, updated_at = updated_at - ${shift} WHERE id = $1`, [ideaId]);
      await em.query(`UPDATE idea_versions SET created_at = created_at - ${shift} WHERE idea_id = $1`, [ideaId]);
      await em.query(`UPDATE idea_status_history SET created_at = created_at - ${shift}, metadata = metadata || '{"seed": true}'::jsonb WHERE idea_id = $1`, [ideaId]);
      await em.query(`UPDATE idea_reviews SET assigned_at = assigned_at - ${shift}, submitted_at = submitted_at - ${shift}, created_at = created_at - ${shift}, due_at = CASE WHEN status = 'SUBMITTED' THEN due_at - ${shift} ELSE due_at END WHERE idea_id = $1`, [ideaId]);
      await em.query(`UPDATE idea_approvals SET decided_at = decided_at - ${shift} WHERE idea_id = $1`, [ideaId]);
      await em.query(`UPDATE idea_comments SET created_at = created_at - ${shift}, updated_at = updated_at - ${shift} WHERE idea_id = $1`, [ideaId]);
      await em.query(`UPDATE ai_jobs SET created_at = created_at - ${shift}, started_at = started_at - ${shift}, finished_at = finished_at - ${shift} WHERE idea_id = $1`, [ideaId]);
      await em.query(`UPDATE ai_evaluation_runs SET created_at = created_at - ${shift}, started_at = started_at - ${shift}, finished_at = finished_at - ${shift}, updated_at = updated_at - ${shift} WHERE idea_id = $1`, [ideaId]);
      await em.query(`UPDATE idea_evaluations SET created_at = created_at - ${shift} WHERE idea_id = $1`, [ideaId]);
      // Category assignments move with their evaluation, so seeded ideas do not show a false
      // "categories changed after this evaluation" banner (D-10).
      await em.query(`UPDATE idea_category_assignments SET created_at = created_at - ${shift}, deactivated_at = deactivated_at - ${shift} WHERE idea_id = $1`, [ideaId]);
      await em.query(`UPDATE idea_similarities SET created_at = created_at - ${shift}, updated_at = updated_at - ${shift}, resolved_at = resolved_at - ${shift} WHERE idea_a_id = $1 OR idea_b_id = $1`, [ideaId]);
      await em.query(`UPDATE idea_links SET created_at = created_at - ${shift} WHERE source_idea_id = $1`, [ideaId]);
      await em.query(`UPDATE idea_suggestions SET created_at = created_at - ${shift}, responded_at = responded_at - ${shift} WHERE idea_id = $1`, [ideaId]);
      await em.query(`UPDATE implementation_updates u SET created_at = u.created_at - ${shift} FROM implementation_projects p WHERE p.id = u.project_id AND p.idea_id = $1`, [ideaId]);
      await em.query(`UPDATE implementation_projects SET created_at = created_at - ${shift} WHERE idea_id = $1`, [ideaId]);
    });
  }

  async run() {
    const id: Record<string, string> = {};
    for (const s of SAMPLES) id[s.ref] = await this.create(s);
    console.log('• Sample ideas created (verbatim from the problem statement)');

    console.log('• Running the AI pipeline on every non-draft idea');
    const order: [string, string][] = [['IDEA-007', 'neha.iyer'], ['IDEA-003', 'kiran.rao'], ['IDEA-006', 'meera.nair'], ['IDEA-005', 'vikram.singh'], ['IDEA-008', 'rohan.mehta'], ['IDEA-001', 'asha.verma'], ['IDEA-002', 'rohan.mehta']];
    for (const [ref, owner] of order) await this.submit(id[ref], owner, ref);

    console.log('• Moving ideas through review, decision and implementation');
    // IDEA-007 → COMPLETED
    let r = await this.toReview(id['IDEA-007'], 'neha.iyer', 'dev.malhotra');
    await this.review(r, 'dev.malhotra', { recommendation: 'APPROVE', feedback: 'Masking at clone time closes a real compliance gap. Start with emails and phone numbers, then PAN and Aadhaar.', criterionRatings: [{ code: 'RISK_LEVEL', rating: 2, comment: 'Lower risk than today, where raw PII reaches QA.' }] });
    await this.decide(id['IDEA-007'], 'priya.menon', { decision: 'APPROVED', rationale: 'Removes unmasked customer data from QA snapshots, which the last privacy audit flagged. Approved with the DBA team as owner.', implementationOwnerId: this.u('rahul.joshi').id, voteSummary: { for: 3, against: 0, abstain: 0 } });
    const p7 = await this.svc.impl.create(id['IDEA-007'], {
      title: 'PII masking pipeline for QA snapshots', objective: 'Mask customer PII whenever production snapshots are cloned to QA.', startDate: date(-60), targetEndDate: date(-10),
      milestones: [{ title: 'Inventory PII columns', weight: 2 }, { title: 'Masking rules for email and phone', weight: 3 }, { title: 'PAN and Aadhaar masking', weight: 3 }, { title: 'Hook into the clone job', weight: 2 }],
      metrics: [
        { name: 'Unmasked PII fields in QA snapshots', metricType: 'COMPLIANCE', unit: 'fields per audit sample', direction: 'DECREASE', aggregation: 'LATEST', baselineValue: 38, plannedValue: 0, targetDate: date(-5), measurementMethod: 'Monthly audit sample of one QA snapshot' },
        { name: 'QA data refresh time', metricType: 'TIME_SAVED', unit: 'hours', direction: 'DECREASE', aggregation: 'LATEST', baselineValue: 16, plannedValue: 4, targetDate: date(-5), measurementMethod: 'Clone job duration from the scheduler' },
      ],
    }, this.u('farhan.ali'));
    for (const m of p7.milestones) await this.svc.impl.updateMilestone(m.id, { status: 'DONE' }, this.u('rahul.joshi'));
    await this.svc.impl.postUpdate(p7.id, { updateType: 'PROGRESS', body: 'Masking runs on every clone. Refresh time is down, but the PAN step still adds about three hours.', health: 'ON_TRACK' }, this.u('rahul.joshi'));
    const [m7a, m7b] = p7.metrics;
    await this.svc.impl.addMeasurement(m7a.id, { measuredOn: date(-20), actualValue: 6, notes: 'First audit after rollout (demo data).' }, this.u('rahul.joshi'));
    await this.svc.impl.addMeasurement(m7a.id, { measuredOn: date(-6), actualValue: 0, notes: 'Second audit (demo data).' }, this.u('rahul.joshi'));
    await this.svc.impl.addMeasurement(m7b.id, { measuredOn: date(-6), actualValue: 7, notes: 'Average of four refreshes (demo data).' }, this.u('rahul.joshi'));
    await this.svc.impl.complete(p7.id, this.u('rahul.joshi'));
    await this.markProjectDemo(p7.id);
    await this.backdate(id['IDEA-007'], 75);

    // IDEA-003 → IN_IMPLEMENTATION (3 of 5 milestones)
    r = await this.toReview(id['IDEA-003'], 'kiran.rao', 'dev.malhotra');
    await this.review(r, 'dev.malhotra', { recommendation: 'APPROVE', feedback: 'Blocking deploys during active test runs fixes the mid-test failures we see weekly, and night teardown is low risk.', criterionRatings: [{ code: 'FEASIBILITY', rating: 4 }] });
    await this.decide(id['IDEA-003'], 'priya.menon', { decision: 'APPROVED', rationale: 'Addresses deployment collisions and staging cost together. Approved; coordinate the lock signal with the booking ideas from QA and Dev.', conditions: 'Expose the lock state so booking tools can read it.', implementationOwnerId: this.u('kiran.rao').id, voteSummary: { for: 2, against: 0, abstain: 1 } });
    const p3 = await this.svc.impl.create(id['IDEA-003'], {
      title: 'Staging lock and night teardown', objective: 'Stop deployments during active test runs and cut idle staging cost.', startDate: date(-40), targetEndDate: date(30),
      milestones: [{ title: 'Lock manager service', weight: 3 }, { title: 'CI/CD pipeline integration', weight: 3 }, { title: 'Test-run detection', weight: 2 }, { title: 'Night teardown job', weight: 2 }, { title: 'Read API for booking tools', weight: 1 }],
      metrics: [{ name: 'Staging cloud cost', metricType: 'COST_SAVED', unit: '% of baseline monthly cost', direction: 'DECREASE', aggregation: 'LATEST', baselineValue: 100, plannedValue: 75, targetDate: date(60), measurementMethod: 'Monthly cloud bill for the staging account, as a share of the pre-project average' }],
    }, this.u('farhan.ali'));
    for (const m of p3.milestones.slice(0, 3)) await this.svc.impl.updateMilestone(m.id, { status: 'DONE' }, this.u('kiran.rao'));
    await this.svc.impl.updateMilestone(p3.milestones[3].id, { status: 'IN_PROGRESS' }, this.u('kiran.rao'));
    await this.svc.impl.postUpdate(p3.id, { updateType: 'PROGRESS', body: 'Locks are live in two pipelines. Teardown job is in testing on the shared cluster.', health: 'ON_TRACK' }, this.u('kiran.rao'));
    await this.svc.impl.addMeasurement(p3.metrics[0].id, { measuredOn: date(-20), actualValue: 92, notes: 'First month with locks only (demo data).' }, this.u('kiran.rao'));
    await this.svc.impl.addMeasurement(p3.metrics[0].id, { measuredOn: date(-3), actualValue: 86, notes: 'Partial teardown pilot (demo data).' }, this.u('kiran.rao'));
    await this.markProjectDemo(p3.id);
    await this.backdate(id['IDEA-003'], 50);

    // IDEA-006 → PARKED
    r = await this.toReview(id['IDEA-006'], 'meera.nair', 'sana.qureshi');
    await this.review(r, 'sana.qureshi', { recommendation: 'PARK', feedback: 'A fair request, but there is no facilities budget left this year. Worth revisiting with the next facilities budget.' });
    const nextApril = new Date(new Date().getFullYear() + (new Date().getMonth() >= 3 ? 1 : 0), 3, 1).toISOString().slice(0, 10);
    await this.decide(id['IDEA-006'], 'farhan.ali', { decision: 'PARKED', rationale: 'Low cost and good for morale, but not funded this cycle. Parked until the next facilities budget.', revisitOn: nextApril });
    await this.backdate(id['IDEA-006'], 30);

    // IDEA-005 → COMMITTEE_REVIEW
    r = await this.toReview(id['IDEA-005'], 'vikram.singh', 'sana.qureshi');
    await this.review(r, 'sana.qureshi', { recommendation: 'APPROVE', feedback: 'Month-end mismatches cause real invoice disputes. Approve on condition that employees consent to mailbox access, or that it reads only calendar data.', committeeNote: 'Legal should confirm the consent approach before build.' });
    const thread = await this.comment(id['IDEA-005'], 'priya.menon', { body: 'Can we start with calendar data only and leave mailbox parsing for a second phase?', visibility: 'REVIEWERS_ONLY', commentType: 'QUESTION' });
    await this.comment(id['IDEA-005'], 'lakshmi.das', { body: 'Calendar-only would avoid the consent issue entirely. HR would support that first phase.', parentId: thread, visibility: 'REVIEWERS_ONLY' });
    await this.backdate(id['IDEA-005'], 14);

    // IDEA-008 → NEEDS_REVISION with the clarification questions
    r = await this.toReview(id['IDEA-008'], 'rohan.mehta', 'arjun.patel');
    const [ev8] = await this.ds.query(`SELECT clarification_questions FROM idea_evaluations WHERE idea_id = $1 ORDER BY created_at DESC LIMIT 1`, [id['IDEA-008']]);
    const questions: string[] = (ev8?.clarification_questions ?? []).map((q: string | { question: string }) => (typeof q === 'string' ? q : q.question)).filter(Boolean).slice(0, 3);
    await this.review(r, 'arjun.patel', {
      recommendation: 'NEEDS_REVISION', feedback: 'Interesting direction, but there is not enough detail to judge it yet. Please answer the questions below.',
      revisionRequests: questions.length ? questions : ['Which codebase and languages are in scope?', 'How will generated tests be reviewed before they are merged?'],
    });
    await this.backdate(id['IDEA-008'], 10);

    // IDEA-001 → UNDER_REVIEW
    await this.toReview(id['IDEA-001'], 'asha.verma', 'arjun.patel', 3);
    await this.comment(id['IDEA-001'], 'arjun.patel', { body: 'How will the bot decide a server is idle? Could it release a server in the middle of a long regression run?', commentType: 'QUESTION' });
    await this.backdate(id['IDEA-001'], 4);

    // IDEA-002 → AI_EVALUATED with two accepted suggestions
    const sugg: { id: string }[] = await this.ds.query(`SELECT id FROM idea_suggestions WHERE idea_id = $1 AND status = 'PROPOSED' ORDER BY priority, created_at LIMIT 2`, [id['IDEA-002']]);
    for (const s of sugg) await this.svc.ai.respondToSuggestion(s.id, 'ACCEPTED', this.u('rohan.mehta'));
    if (sugg.length < 2) console.log(`  IDEA-002: only ${sugg.length} suggestion(s) were generated, so ${sugg.length} accepted`);
    await this.backdate(id['IDEA-002'], 2);

    console.log('• IDEA-004 stays a draft for the live demo (no AI results)');
    return id;
  }

  private async markProjectDemo(projectId: string) {
    await this.ds.query(`UPDATE impact_metrics SET is_demo_data = true WHERE project_id = $1`, [projectId]);
    await this.ds.query(`UPDATE impact_measurements x SET is_demo_data = true FROM impact_metrics m WHERE m.id = x.metric_id AND m.project_id = $1`, [projectId]);
    await this.ds.query(`UPDATE implementation_updates SET is_demo_data = true WHERE project_id = $1`, [projectId]);
  }
}

async function main() {
  const reset = process.argv.includes('--reset');
  const password = process.env.SEED_DEMO_PASSWORD;
  if (!password || password.length < 10) fail('set SEED_DEMO_PASSWORD (at least 10 characters). It is never stored in the repository.');
  if (!process.env.DATABASE_URL) fail('set DATABASE_URL.');
  if (process.env.NODE_ENV === 'production' && !process.env.ALLOW_PRODUCTION_SEED) fail('refusing to seed demo data with NODE_ENV=production.');
  process.env.AI_PIPELINE_INLINE = 'true';
  process.env.THROTTLE_DISABLED = 'true';

  await prepareDatabase(process.env.DATABASE_URL, reset, password);
  const { AppModule } = await import('../../app.module');
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn'] });
  try {
    const scenario = new Scenario(app);
    await scenario.init();
    await scenario.run();
    const ds = app.get(DataSource);
    const summary = await ds.query(`SELECT reference_code AS ref, status FROM ideas ORDER BY reference_code`);
    const [{ heur }] = await ds.query(`SELECT count(*)::int AS heur FROM idea_evaluations WHERE report_status = 'HEURISTIC'`);
    console.log('\n✔ Seed complete');
    for (const s of summary) console.log(`  ${s.ref}  ${s.status}`);
    if (heur) console.log(`\n  ${heur} evaluation(s) are labelled heuristic estimates because no AI model was reachable.`);
    console.log('\n  Sign in as any @northwind.demo user with SEED_DEMO_PASSWORD.');
  } catch (e) {
    new Logger('Seed').error((e as Error).stack);
    fail((e as Error).message);
  } finally {
    await app.close();
  }
}

void main();
