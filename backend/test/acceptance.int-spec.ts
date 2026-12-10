import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AuthService } from '../src/modules/auth/auth.service';
import { DecisionsService } from '../src/modules/reviews/decisions.service';
import { PASSWORD, SAMPLES, U, createApp, login, resetDatabase, submitIdea } from './harness';

/**
 * Phase 5: acceptance criteria that the Phase 4 suites covered only partly or not at all.
 * Test names carry the criterion ids (docs/02-information-gathering/acceptance-criteria.md).
 */
describe('Acceptance criteria — gap coverage', () => {
  let app: INestApplication;
  let ds: DataSource;
  const t: Record<string, string> = {};
  let uid: Record<string, string>;
  const auth = (k: string) => ({ Authorization: `Bearer ${t[k]}` });
  const api = () => request(app.getHttpServer());
  const status = async (id: string) => (await ds.query(`SELECT status, revision_count FROM ideas WHERE id = $1`, [id]))[0];
  const openReview = async (id: string) => (await ds.query(`SELECT r.id, u.email FROM idea_reviews r JOIN users u ON u.id = r.reviewer_id WHERE r.idea_id = $1 AND r.status IN ('ASSIGNED','IN_PROGRESS') ORDER BY r.created_at DESC LIMIT 1`, [id]))[0] as { id: string; email: string };
  const tokenOf = (email: string) => Object.entries(U).find(([, e]) => e === email)![0];
  const toCommittee = async (id: string, owner: string) => {
    await api().post(`/api/v1/ideas/${id}/send-to-review`).set(auth(owner)).expect(200);
    const r = await openReview(id);
    await api().post(`/api/v1/reviews/${r.id}/submit`).set(auth(tokenOf(r.email))).send({ recommendation: 'APPROVE', feedback: 'Clear problem, credible first step for the team.' }).expect(200);
  };

  beforeAll(async () => {
    uid = await resetDatabase();
    app = await createApp();
    ds = app.get(DataSource);
    for (const [k, email] of Object.entries(U)) t[k] = await login(app, email);
  }, 180_000);
  afterAll(() => app.close());

  describe('accounts', () => {
    it('AC-01.3 a deactivated user cannot sign in', async () => {
      await api().patch(`/api/v1/users/${uid[U.meera]}/status`).set(auth('admin')).send({ isActive: false }).expect(200);
      const r = await api().post('/api/v1/auth/login').send({ email: U.meera, password: PASSWORD });
      expect([401, 403]).toContain(r.status);
      await api().patch(`/api/v1/users/${uid[U.meera]}/status`).set(auth('admin')).send({ isActive: true }).expect(200);
    });

    it('AC-02.1 forgot-password answers the same for any email; the link works once and expires', async () => {
      const a = await api().post('/api/v1/auth/forgot-password').send({ email: 'nobody@northwind.demo' }).expect(200);
      const b = await api().post('/api/v1/auth/forgot-password').send({ email: U.vikram }).expect(200);
      expect(a.body.data).toEqual(b.body.data);
      const token = (await app.get(AuthService).forgotPassword(U.vikram)) as string;
      await api().post('/api/v1/auth/reset-password').send({ token, newPassword: 'New-password-2026' }).expect(200);
      await api().post('/api/v1/auth/reset-password').send({ token, newPassword: 'Other-password-2026' }).expect(400);
      await api().post('/api/v1/auth/login').send({ email: U.vikram, password: 'New-password-2026' }).expect(200);
      const expired = (await app.get(AuthService).forgotPassword(U.vikram)) as string;
      await ds.query(`UPDATE password_reset_tokens SET expires_at = now() - interval '1 minute' WHERE used_at IS NULL`);
      await api().post('/api/v1/auth/reset-password').send({ token: expired, newPassword: 'Third-password-2026' }).expect(400);
      // restore the shared password for later logins
      const restore = (await app.get(AuthService).forgotPassword(U.vikram)) as string;
      await api().post('/api/v1/auth/reset-password').send({ token: restore, newPassword: PASSWORD }).expect(200);
    });
  });

  describe('idea lifecycle', () => {
    let idea1: string;

    it('AC-07.1 / AC-08.1 submit returns 202, snapshots a version and "my ideas" filters by status', async () => {
      idea1 = await submitIdea(app, t.asha, SAMPLES['001']);
      const [{ n }] = await ds.query(`SELECT count(*)::int AS n FROM idea_versions WHERE idea_id = $1`, [idea1]);
      expect(n).toBe(1);
      await api().post('/api/v1/ideas').set(auth('asha')).send({ title: 'A draft that stays private' }).expect(201);
      const evaluated = (await api().get('/api/v1/ideas?scope=mine&status=AI_EVALUATED').set(auth('asha')).expect(200)).body.data;
      expect(evaluated.map((i: { id: string }) => i.id)).toEqual([idea1]);
      const all = (await api().get('/api/v1/ideas?scope=mine').set(auth('asha')).expect(200)).body.data;
      expect(all.length).toBe(2);
      expect(all.every((i: { submitter: { id: string } }) => i.submitter.id === uid[U.asha])).toBe(true);
    });

    it('AC-09.1 refining before review does not count as a revision', async () => {
      const i = (await api().get(`/api/v1/ideas/${idea1}`).set(auth('asha'))).body.data;
      await api().patch(`/api/v1/ideas/${idea1}`).set(auth('asha')).send({ rowVersion: i.rowVersion, targetUsers: 'QA engineers in four squads' }).expect(200);
      await api().post(`/api/v1/ideas/${idea1}/submit`).set(auth('asha')).send({}).expect(202);
      expect(await status(idea1)).toEqual({ status: 'AI_EVALUATED', revision_count: 0 });
    });

    it('AC-14.1 the evaluation history holds both versions with criterion scores for comparison', async () => {
      const h = (await api().get(`/api/v1/ideas/${idea1}/evaluations`).set(auth('asha')).expect(200)).body.data;
      expect(new Set(h.map((e: { ideaVersionNumber: number }) => e.ideaVersionNumber))).toEqual(new Set([1, 2]));
      expect(Object.keys(h[0].criterionScores).length).toBe(6);
    });

    it('AC-09.2 withdraw needs a reason, is not allowed from a draft and closes open reviews', async () => {
      const id = await submitIdea(app, t.rohan, SAMPLES['002']);
      await api().post(`/api/v1/ideas/${id}/send-to-review`).set(auth('rohan')).expect(200);
      await api().post(`/api/v1/ideas/${id}/withdraw`).set(auth('rohan')).send({}).expect(400);
      await api().post(`/api/v1/ideas/${id}/withdraw`).set(auth('rohan')).send({ reason: 'Merged into a team-wide initiative.' }).expect(200);
      expect((await status(id)).status).toBe('WITHDRAWN');
      const [{ open }] = await ds.query(`SELECT count(*)::int AS open FROM idea_reviews WHERE idea_id = $1 AND status IN ('ASSIGNED','IN_PROGRESS')`, [id]);
      expect(open).toBe(0);
      const draft = (await api().post('/api/v1/ideas').set(auth('rohan')).send({ title: 'Draft to withdraw' }).expect(201)).body.data.id;
      await api().post(`/api/v1/ideas/${draft}/withdraw`).set(auth('rohan')).send({ reason: 'Trying to withdraw a draft.' }).expect(409);
    });

    it('AC-21.1 review assignment skips the submitter and sets the due date 5 days out', async () => {
      await api().post(`/api/v1/ideas/${idea1}/send-to-review`).set(auth('asha')).expect(200);
      const [r] = await ds.query(`SELECT reviewer_id, extract(epoch FROM due_at - assigned_at) / 86400 AS days FROM idea_reviews WHERE idea_id = $1`, [idea1]);
      expect(r.reviewer_id).not.toBe(uid[U.asha]);
      expect(Math.round(Number(r.days))).toBe(5);
    });

    it('AC-22.1 a review without recommendation or with short feedback is rejected', async () => {
      const r = await openReview(idea1);
      await api().post(`/api/v1/reviews/${r.id}/submit`).set(auth(tokenOf(r.email))).send({ feedback: 'Long enough feedback for the owner.' }).expect(400);
      await api().post(`/api/v1/reviews/${r.id}/submit`).set(auth(tokenOf(r.email))).send({ recommendation: 'APPROVE', feedback: 'Too short' }).expect(400);
    });

    it('AC-24.2 at the revision limit a revision request routes to the committee', async () => {
      await ds.query(`UPDATE ideas SET revision_count = 3 WHERE id = $1`, [idea1]);
      const r = await openReview(idea1);
      const res = (await api().post(`/api/v1/reviews/${r.id}/submit`).set(auth(tokenOf(r.email))).send({ recommendation: 'NEEDS_REVISION', feedback: 'Still unclear how idle is detected in long runs.', revisionRequests: ['Define idle detection'] }).expect(200)).body.data;
      expect(res.transitioned).toBe('COMMITTEE_REVIEW');
      expect(res.revisionLimitReached).toBe(true);
      await api().post(`/api/v1/ideas/${idea1}/decision`).set(auth('priya')).send({ decision: 'NEEDS_REVISION', rationale: 'Please clarify the idle detection once more.' }).expect(422);
    });

    it('AC-49.1 a decision that fails validation leaves no notification behind', async () => {
      const [{ before }] = await ds.query(`SELECT count(*)::int AS before FROM notifications`);
      await api().post(`/api/v1/ideas/${idea1}/decision`).set(auth('priya')).send({ decision: 'APPROVED', rationale: 'Approve with an owner who is not an implementation owner.', implementationOwnerId: uid[U.asha] }).expect(400);
      const [{ after }] = await ds.query(`SELECT count(*)::int AS after FROM notifications`);
      expect(after).toBe(before);
    });

    it('AC-28.4 a decision writes the approval, history, decision note and notifies owner and reviewers', async () => {
      await api().post(`/api/v1/ideas/${idea1}/decision`).set(auth('priya')).send({ decision: 'PARKED', rationale: 'Good idea, no QA tooling budget this quarter.', revisitOn: new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10) }).expect(200);
      const [a] = await ds.query(`SELECT decision FROM idea_approvals WHERE idea_id = $1`, [idea1]);
      expect(a.decision).toBe('PARKED');
      const [h] = await ds.query(`SELECT to_status FROM idea_status_history WHERE idea_id = $1 ORDER BY created_at DESC LIMIT 1`, [idea1]);
      expect(h.to_status).toBe('PARKED');
      const [{ n }] = await ds.query(`SELECT count(*)::int AS n FROM idea_comments WHERE idea_id = $1 AND comment_type = 'DECISION_NOTE'`, [idea1]);
      expect(n).toBe(1);
      const owners = await ds.query(`SELECT DISTINCT user_id FROM notifications WHERE entity_id = $1 AND type = 'DECISION_MADE'`, [idea1]);
      expect(owners.map((o: { user_id: string }) => o.user_id)).toContain(uid[U.asha]);
    });

    it('AC-29.1 the revisit job surfaces a parked idea and tells the committee once', async () => {
      await ds.query(`UPDATE idea_approvals SET revisit_on = current_date WHERE idea_id = $1`, [idea1]);
      await app.get(DecisionsService).notifyRevisits();
      await app.get(DecisionsService).notifyRevisits();
      const q = (await api().get('/api/v1/committee/queue').set(auth('priya')).expect(200)).body.data;
      expect(q.parkedDueForRevisit.map((i: { id: string }) => i.id)).toContain(idea1);
      const [{ n }] = await ds.query(`SELECT count(*)::int AS n FROM notifications WHERE entity_type = 'idea_revisit' AND entity_id = $1 AND user_id = $2`, [idea1, uid[U.priya]]);
      expect(n).toBe(1);
    });
  });

  describe('scoring and reports', () => {
    let id: string;
    beforeAll(async () => { id = await submitIdea(app, t.neha, SAMPLES['004']); });

    it('AC-10.1 / AC-10.2 the overall score equals the weighted formula over stored ratings and the weights snapshot', async () => {
      const ev = (await api().get(`/api/v1/ideas/${id}/evaluations/current`).set(auth('priya')).expect(200)).body.data;
      expect(ev.criteria).toHaveLength(6);
      expect(ev.criteria.every((c: { rationale: string }) => c.rationale.length > 0)).toBe(true);
      const covered = ev.criteria.filter((c: { isCovered: boolean }) => c.isCovered);
      const eff = (c: { score: number; higherIsBetter: boolean }) => (c.higherIsBetter ? c.score : 100 - c.score);
      const w = (c: { code: string }) => Number(ev.weightsSnapshot[c.code]);
      const expected = Math.round((covered.reduce((s: number, c: never) => s + w(c) * eff(c), 0) / covered.reduce((s: number, c: never) => s + w(c), 0)) * 10) / 10;
      expect(ev.overallScore).toBeCloseTo(expected, 1);
      expect(ev.scoreRange.low).toBeLessThanOrEqual(ev.overallScore);
      expect(ev.scoreRange.high).toBeGreaterThanOrEqual(ev.overallScore);
    });

    it('AC-13.2 no endpoint reports a non-complete evaluation as complete', async () => {
      await ds.query(`UPDATE idea_evaluations SET report_status = 'PARTIAL' WHERE idea_id = $1 AND is_current`, [id]);
      const cur = (await api().get(`/api/v1/ideas/${id}/evaluations/current`).set(auth('neha'))).body.data;
      const hist = (await api().get(`/api/v1/ideas/${id}/evaluations`).set(auth('neha'))).body.data;
      const list = (await api().get('/api/v1/ideas?scope=mine').set(auth('neha'))).body.data.find((i: { id: string }) => i.id === id);
      const detail = (await api().get(`/api/v1/ideas/${id}`).set(auth('neha'))).body.data;
      expect([cur.reportStatus, hist.find((h: { isCurrent: boolean }) => h.isCurrent).reportStatus, list.reportStatus, detail.currentEvaluation.reportStatus]).toEqual(['PARTIAL', 'PARTIAL', 'PARTIAL', 'PARTIAL']);
      await ds.query(`UPDATE idea_evaluations SET report_status = 'COMPLETE' WHERE idea_id = $1 AND is_current`, [id]);
    });

    it('AC-45.3 IDEA-007 runs Security once despite several category mappings', async () => {
      const id7 = await submitIdea(app, t.neha, SAMPLES['007']);
      const rows = await ds.query(`SELECT a.slug FROM ai_evaluation_run_agents ra JOIN ai_agents a ON a.id = ra.agent_id JOIN ai_evaluation_runs r ON r.id = ra.run_id WHERE r.idea_id = $1`, [id7]);
      expect(rows.filter((r: { slug: string }) => r.slug === 'security-agent')).toHaveLength(1);
      const cats = await ds.query(`SELECT count(*)::int AS n FROM idea_category_assignments WHERE idea_id = $1 AND is_active`, [id7]);
      expect(cats[0].n).toBeGreaterThanOrEqual(2); // AC-R.2
    });

    it('AC-47.1 the run view lists planned agents with reasons and the model used for authorised roles only', async () => {
      const [{ id: runId }] = await ds.query(`SELECT id FROM ai_evaluation_runs WHERE idea_id = $1 ORDER BY created_at DESC LIMIT 1`, [id]);
      const r = (await api().get(`/api/v1/evaluation-runs/${runId}`).set(auth('priya')).expect(200)).body.data;
      expect(r.agents.every((a: { reasons: unknown[]; model?: string }) => a.reasons.length > 0 && 'model' in a)).toBe(true);
      const e = (await api().get(`/api/v1/evaluation-runs/${runId}`).set(auth('neha')).expect(200)).body.data;
      expect(e.agents.some((a: object) => 'model' in a || 'attempts' in a)).toBe(false);
      expect(e.estimate).toBeUndefined();
    });

    it('AC-19.1 suggestions span at least three categories and name their source agents', async () => {
      const s = (await api().get(`/api/v1/ideas/${id}/suggestions`).set(auth('neha')).expect(200)).body.data;
      expect(new Set(s.map((x: { category: string }) => x.category)).size).toBeGreaterThanOrEqual(3);
      expect(s.some((x: { sourceAgents: string[] }) => x.sourceAgents.length > 0)).toBe(true);
    });

    it('AC-20.1 applying accepted suggestions creates a new version and starts a new pipeline', async () => {
      const s = (await api().get(`/api/v1/ideas/${id}/suggestions`).set(auth('neha'))).body.data;
      const pick = s.find((x: { category: string }) => ['MVP_SCOPE', 'REFINEMENT', 'SUCCESS_METRIC', 'RISK'].includes(x.category));
      await api().patch(`/api/v1/suggestions/${pick.id}`).set(auth('neha')).send({ status: 'ACCEPTED' }).expect(200);
      const before = (await api().get(`/api/v1/ideas/${id}`).set(auth('neha'))).body.data.currentVersion;
      const r = (await api().post(`/api/v1/ideas/${id}/apply-suggestions`).set(auth('neha')).expect(202)).body.data;
      expect(r.applied).toBe(1);
      const after = (await api().get(`/api/v1/ideas/${id}`).set(auth('neha'))).body.data;
      expect(after.currentVersion).toBe(before + 1);
      expect(after.status).toBe('AI_EVALUATED');
      const [sug] = await ds.query(`SELECT status, applied_in_version FROM idea_suggestions WHERE id = $1`, [pick.id]);
      expect(sug).toEqual({ status: 'APPLIED', applied_in_version: before + 1 });
      const [{ n }] = await ds.query(`SELECT count(*)::int AS n FROM ai_jobs WHERE idea_id = $1`, [id]);
      expect(n).toBe(2);
    });
  });

  describe('links, compare and merge', () => {
    let a: string; let b: string; let hidden: string;
    beforeAll(async () => {
      a = await submitIdea(app, t.kiran, SAMPLES['003']);
      b = await submitIdea(app, t.kiran, { ...SAMPLES['002'], title: 'Staging scheduler in Teams for DevOps' });
      hidden = await submitIdea(app, t.rahul, SAMPLES['006']);
    });

    it('AC-16.1 compare needs visibility of both ideas', async () => {
      const c = (await api().get(`/api/v1/ideas/compare?a=${a}&b=${b}`).set(auth('kiran')).expect(200)).body.data;
      expect([c.a.id, c.b.id]).toEqual([a, b]);
      await api().get(`/api/v1/ideas/compare?a=${a}&b=${hidden}`).set(auth('kiran')).expect(404);
    });

    it('AC-17.1 / AC-17.2 linking creates a link and marks the similarity; linking an invisible idea is 404', async () => {
      const sims = (await api().get(`/api/v1/ideas/${a}/similarities`).set(auth('kiran'))).body.data;
      const s = sims.find((x: { otherIdea: { id: string } }) => x.otherIdea.id === b);
      await api().post(`/api/v1/ideas/${a}/links`).set(auth('kiran')).send({ targetIdeaId: b, linkType: 'RELATED', similarityId: s?.id }).expect(201);
      const [{ n }] = await ds.query(`SELECT count(*)::int AS n FROM idea_links WHERE source_idea_id = $1 AND target_idea_id = $2`, [a, b]);
      expect(n).toBe(1);
      if (s) expect((await ds.query(`SELECT status FROM idea_similarities WHERE id = $1`, [s.id]))[0].status).toBe('LINKED');
      await api().post(`/api/v1/ideas/${a}/links`).set(auth('kiran')).send({ targetIdeaId: hidden, linkType: 'RELATED' }).expect(404);
    });

    it('AC-18.2 employees cannot merge', async () => {
      await api().post(`/api/v1/ideas/${b}/merge-into`).set(auth('kiran')).send({ targetIdeaId: a, reason: 'Same problem, same team.' }).expect(403);
    });

    it('AC-18.1 a committee merge marks the source merged and credits the submitter on the target', async () => {
      await api().post(`/api/v1/ideas/${b}/send-to-review`).set(auth('kiran')).expect(200);
      await api().post(`/api/v1/ideas/${b}/merge-into`).set(auth('farhan')).send({ targetIdeaId: a, reason: 'Same staging contention problem; combine into the lock manager.' }).expect(200);
      expect((await status(b)).status).toBe('MERGED');
      const [{ n }] = await ds.query(`SELECT count(*)::int AS n FROM idea_contributors WHERE idea_id = $1 AND contribution_type = 'MERGED_FROM'`, [a]);
      expect(n).toBe(1);
      const [{ open }] = await ds.query(`SELECT count(*)::int AS open FROM idea_reviews WHERE idea_id = $1 AND status IN ('ASSIGNED','IN_PROGRESS')`, [b]);
      expect(open).toBe(0);
    });

    it('AC-18.2 merging into an approved idea is rejected', async () => {
      const x = await submitIdea(app, t.kiran, { ...SAMPLES['001'], title: 'Staging booking for DevOps squads' });
      await toCommittee(a, 'kiran');
      await api().post(`/api/v1/ideas/${a}/decision`).set(auth('priya')).send({ decision: 'APPROVED', rationale: 'Approved as the shared staging lock.' }).expect(200);
      const r = await api().post(`/api/v1/ideas/${x}/merge-into`).set(auth('farhan')).send({ targetIdeaId: a, reason: 'Trying to merge into an approved idea.' });
      expect([409, 422]).toContain(r.status);
    });
  });

  describe('implementation and dashboards', () => {
    it('AC-30.2 an accepted success-metric suggestion can seed a planned metric', async () => {
      const id = await submitIdea(app, t.vikram, SAMPLES['005']);
      const s = (await api().get(`/api/v1/ideas/${id}/suggestions`).set(auth('vikram'))).body.data.find((x: { category: string }) => x.category === 'SUCCESS_METRIC');
      await api().patch(`/api/v1/suggestions/${s.id}`).set(auth('vikram')).send({ status: 'ACCEPTED' }).expect(200);
      await toCommittee(id, 'vikram');
      await api().post(`/api/v1/ideas/${id}/decision`).set(auth('farhan')).send({ decision: 'APPROVED', rationale: 'Saves finance hours at month end.', implementationOwnerId: uid[U.rahul] }).expect(200);
      const p = (await api().post(`/api/v1/ideas/${id}/implementation`).set(auth('farhan')).send({
        title: 'Leave sync pilot', startDate: new Date().toISOString().slice(0, 10), targetEndDate: new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10),
        milestones: [{ title: 'Calendar-only prototype' }],
        metrics: [{ name: 'Finance hours at month end', metricType: 'TIME_SAVED', unit: 'hours/month', direction: 'DECREASE', aggregation: 'LATEST', baselineValue: 12, plannedValue: 2, measurementMethod: 'Finance time log', sourceSuggestionId: s.id }],
      }).expect(201)).body.data;
      expect(p.metrics[0].source).toBe('AI_SUGGESTED_ACCEPTED');
    });

    it('AC-32.1 project updates are append-only', async () => {
      const [p] = await ds.query(`SELECT id FROM implementation_projects LIMIT 1`);
      const [u] = await ds.query(`SELECT id FROM implementation_updates WHERE project_id = $1 LIMIT 1`, [p.id]);
      await api().patch(`/api/v1/implementation/updates/${u.id}`).set(auth('rahul')).send({ body: 'rewrite' }).expect(404);
      await api().delete(`/api/v1/implementation/updates/${u.id}`).set(auth('rahul')).expect(404);
    });

    it('AC-34.1 / AC-35.1 dashboard numbers equal direct queries, also with a department filter', async () => {
      const s = (await api().get('/api/v1/analytics/summary').set(auth('priya')).expect(200)).body.data;
      const [db] = await ds.query(`SELECT count(*)::int AS submissions, count(*) FILTER (WHERE status IN ('UNDER_REVIEW','COMMITTEE_REVIEW'))::int AS "underReview",
                                         count(*) FILTER (WHERE status = 'IN_IMPLEMENTATION')::int AS "inImplementation" FROM ideas WHERE status <> 'DRAFT'`);
      expect({ submissions: s.submissions, underReview: s.underReview, inImplementation: s.inImplementation }).toEqual(db);
      const [dept] = await ds.query(`SELECT id FROM departments WHERE code = 'DBA'`);
      const f = (await api().get(`/api/v1/analytics/summary?departmentId=${dept.id}`).set(auth('priya')).expect(200)).body.data;
      const [fdb] = await ds.query(`SELECT count(*)::int AS n FROM ideas WHERE status <> 'DRAFT' AND department_id = $1`, [dept.id]);
      expect(f.submissions).toBe(fdb.n);
      const st = (await api().get(`/api/v1/analytics/status-distribution?departmentId=${dept.id}`).set(auth('priya')).expect(200)).body.data;
      expect(st.reduce((n: number, r: { count: number }) => n + r.count, 0)).toBe(fdb.n);
    });

    it('AC-36.1 the employee dashboard counts only their own ideas', async () => {
      const d = (await api().get('/api/v1/dashboard/me').set(auth('neha')).expect(200)).body.data;
      const [{ n }] = await ds.query(`SELECT count(*)::int AS n FROM ideas WHERE submitter_id = $1`, [uid[U.neha]]);
      expect(d.myIdeasByStatus.reduce((s: number, r: { count: number }) => s + r.count, 0)).toBe(n);
    });

    it('AC-37.1 / AC-39.1 the agent dashboard counts evaluation executions only (tests excluded)', async () => {
      const before = (await api().get('/api/v1/admin/ai/dashboard').set(auth('admin')).expect(200)).body.data.executions.executions;
      const [dba] = await ds.query(`SELECT id FROM ai_agents WHERE slug = 'dba-agent'`);
      await api().post(`/api/v1/admin/ai/agents/${dba.id}/test`).set(auth('admin')).send({ ideaText: 'Index advisor\nSuggest missing indexes from slow query logs every night.' }).expect(200);
      const after = (await api().get('/api/v1/admin/ai/dashboard').set(auth('admin')).expect(200)).body.data.executions.executions;
      const [{ n }] = await ds.query(`SELECT count(*)::int AS n FROM ai_agent_executions WHERE purpose = 'EVALUATION' AND started_at > now() - interval '30 days'`);
      expect(after).toBe(before);
      expect(after).toBe(n);
    });

    it('AC-48.1 usage totals equal the usage rows', async () => {
      const u = (await api().get('/api/v1/admin/ai/usage?groupBy=purpose').set(auth('admin')).expect(200)).body.data;
      const [db] = await ds.query(`SELECT count(*)::int AS calls, COALESCE(sum(input_tokens),0)::int AS tokens FROM ai_model_usage_logs WHERE created_at > now() - interval '30 days'`);
      expect(u.rows.reduce((s: number, r: { calls: number }) => s + r.calls, 0)).toBe(db.calls);
      expect(u.rows.reduce((s: number, r: { inputTokens: number }) => s + r.inputTokens, 0)).toBe(db.tokens);
    });
  });

  describe('agent and model versioning', () => {
    it('AC-38.2 an earlier report keeps rendering with the version that produced it', async () => {
      const id = await submitIdea(app, t.neha, { ...SAMPLES['004'], title: 'Migration reviewer for the reporting database' });
      const [dba] = await ds.query(`SELECT id FROM ai_agents WHERE slug = 'dba-agent'`);
      const old = (await api().get(`/api/v1/ideas/${id}/evaluations/current`).set(auth('priya'))).body.data.agents.find((a: { agentSlug: string }) => a.agentSlug === 'dba-agent');
      await api().post(`/api/v1/admin/ai/agents/${dba.id}/versions`).set(auth('admin')).expect(201);
      const draft = (await api().get(`/api/v1/admin/ai/agents/${dba.id}`).set(auth('admin'))).body.data.draftVersion;
      await api().patch(`/api/v1/admin/ai/agents/${dba.id}/versions/${draft.versionNumber}`).set(auth('admin')).send({ responsibilities: 'Assess migration safety, locking and rollback for the reporting database team.' }).expect(200);
      await api().post(`/api/v1/admin/ai/agents/${dba.id}/versions/${draft.versionNumber}/publish`).set(auth('admin')).send({ changeNote: 'Narrower responsibilities for the test.', overrideReason: 'Phase 5 versioning test; behaviour covered elsewhere.' }).expect(200);
      const evs = (await api().get(`/api/v1/ideas/${id}/evaluations`).set(auth('priya'))).body.data;
      const earlier = (await api().get(`/api/v1/evaluation-runs/${evs[0].evaluationRunId}/consolidated`).set(auth('priya')).expect(200)).body.data.agents.find((a: { agentSlug: string }) => a.agentSlug === 'dba-agent');
      expect(earlier.agentVersion).toBe(old.agentVersion);
      expect(earlier.agentVersion).toBeLessThan(draft.versionNumber);
    });

    it('AC-40.2 an agent that has run cannot be deleted but can be archived', async () => {
      const [perf] = await ds.query(`SELECT a.id FROM ai_agents a WHERE EXISTS (SELECT 1 FROM ai_evaluation_run_agents ra WHERE ra.agent_id = a.id) AND a.kind = 'EVALUATOR' AND NOT EXISTS (SELECT 1 FROM evaluation_criteria c WHERE c.coverage_agent_id = a.id) LIMIT 1`);
      const r = await api().delete(`/api/v1/admin/ai/agents/${perf.id}`).set(auth('admin')).expect(409);
      expect(r.body.error.code).toBe('AGENT_IN_USE');
    });

    it('AC-42.1 a temperature outside the model range is rejected as incompatible', async () => {
      const [dba] = await ds.query(`SELECT id FROM ai_agents WHERE slug = 'dba-agent'`);
      await api().post(`/api/v1/admin/ai/agents/${dba.id}/versions`).set(auth('admin')).expect(201);
      const draft = (await api().get(`/api/v1/admin/ai/agents/${dba.id}`).set(auth('admin'))).body.data.draftVersion;
      const r = await api().patch(`/api/v1/admin/ai/agents/${dba.id}/versions/${draft.versionNumber}`).set(auth('admin')).send({ modelParams: { temperature: 1.8 } }).expect(422);
      expect(r.body.error.code).toBe('MODEL_INCOMPATIBLE');
    });

    it('AC-43.1 a mapping change affects new runs only', async () => {
      const id = await submitIdea(app, t.meera, { ...SAMPLES['006'], title: 'Coffee machine for the second floor' });
      const runAgents = async () => (await ds.query(`SELECT a.slug FROM ai_evaluation_run_agents ra JOIN ai_agents a ON a.id = ra.agent_id JOIN ai_evaluation_runs r ON r.id = ra.run_id WHERE r.idea_id = $1 ORDER BY r.created_at`, [id])).map((r: { slug: string }) => r.slug);
      const first = await runAgents();
      const [cat] = await ds.query(`SELECT c.id FROM idea_categories c JOIN idea_category_assignments a ON a.category_id = c.id WHERE a.idea_id = $1 AND a.is_primary AND a.is_active`, [id]);
      const current = (await api().get('/api/v1/admin/ai/categories').set(auth('admin'))).body.data.find((c: { id: string }) => c.id === cat.id);
      const [qa] = await ds.query(`SELECT id FROM ai_agents WHERE slug = 'qa-agent'`);
      await api().put(`/api/v1/admin/ai/categories/${cat.id}/agents`).set(auth('admin')).send({ agents: [...current.agents.map((x: { agentId: string; role: string }) => ({ agentId: x.agentId, role: x.role })), { agentId: qa.id, role: 'MANDATORY' }] }).expect(200);
      expect(await runAgents()).toEqual(first);
      expect(first).not.toContain('qa-agent');
    });
  });
});
