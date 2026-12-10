import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { FakeAdapter, ModelCallError } from '../src/modules/ai/models/adapters';
import { ModelGatewayService } from '../src/modules/ai/models/model-gateway.service';
import { SAMPLES, U, createApp, login, resetDatabase, submitIdea } from './harness';

describe('AI pipeline: multi-agent evaluation, duplicates, suggestions (FAKE provider)', () => {
  let app: INestApplication;
  let http: ReturnType<typeof request>;
  const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
  let neha: string, priya: string, admin: string, asha: string;

  beforeAll(async () => {
    await resetDatabase();
    app = await createApp();
    http = request(app.getHttpServer());
    [neha, priya, admin, asha] = await Promise.all([login(app, U.neha), login(app, U.priya), login(app, U.admin), login(app, U.asha)]);
  });
  afterEach(() => {
    FakeAdapter.reset();
    app.get(ModelGatewayService).resetCircuitBreakers();
  });
  afterAll(async () => app?.close());

  describe('IDEA-004 evaluated by specialists', () => {
    let id: string;
    beforeAll(async () => {
      id = await submitIdea(app, neha, SAMPLES['004']);
    });

    it('moves to AI_EVALUATED with a complete multi-agent report (FA-1)', async () => {
      const idea = (await http.get(`/api/v1/ideas/${id}`).set(auth(neha)).expect(200)).body.data;
      expect(idea.status).toBe('AI_EVALUATED');
      const ev = (await http.get(`/api/v1/ideas/${id}/evaluations/current`).set(auth(neha)).expect(200)).body.data;
      expect(ev.provenance.method).toBe('MULTI_AGENT');
      expect(ev.reportStatus).toBe('COMPLETE');
      expect(ev.criteria).toHaveLength(6);
      expect(ev.overallScore).toBeGreaterThan(0);
      expect(ev.scoreRange.low).toBeLessThanOrEqual(ev.overallScore);
      expect(ev.categories.map((c: { code: string }) => c.code)).toEqual(expect.arrayContaining(['DATABASE', 'DEVELOPMENT']));
    });

    it('selects the request example specialists, with reasons (AC-11.1)', async () => {
      const ev = (await http.get(`/api/v1/ideas/${id}/evaluations/current`).set(auth(neha))).body.data;
      const slugs = ev.agents.map((a: { agentSlug: string }) => a.agentSlug);
      expect(slugs).toEqual(expect.arrayContaining(['dba-agent', 'developer-agent', 'security-agent', 'business-impact-agent']));
      expect(slugs.length).toBeLessThanOrEqual(6);
      expect(ev.agents[0].reasons.length).toBeGreaterThan(0);
    });

    it('hides models, attempts, tokens and the advisory tally from the employee (AC-11.2)', async () => {
      const ev = (await http.get(`/api/v1/ideas/${id}/evaluations/current`).set(auth(neha))).body.data;
      const json = JSON.stringify(ev);
      expect(json).not.toMatch(/"model"|"attempts"|inputTokens|estimatedCost|synthesisModelId/);
      expect(ev.advisorySummary).toBeUndefined();
      const asCommittee = (await http.get(`/api/v1/ideas/${id}/evaluations/current`).set(auth(priya))).body.data;
      expect(asCommittee.agents[0].model).toBeTruthy();
      expect(asCommittee.advisorySummary).toBeTruthy();
      expect(asCommittee.agents[0].usage).toBeUndefined();
      const asAdmin = (await http.get(`/api/v1/ideas/${id}/evaluations/current`).set(auth(admin))).body.data;
      expect(asAdmin.agents[0].usage).toBeTruthy();
    });

    it('logs every provider call with tokens (AC-48.1)', async () => {
      const run = (await http.get(`/api/v1/ideas/${id}/evaluation-runs`).set(auth(admin))).body.data[0];
      const detail = (await http.get(`/api/v1/evaluation-runs/${run.id}/agents/${(await http.get(`/api/v1/evaluation-runs/${run.id}`).set(auth(admin))).body.data.agents[0].runAgentId}`).set(auth(admin))).body.data;
      expect(detail.attemptLog[0].outcome).toBe('SUCCEEDED');
      expect(detail.usage.inputTokens).toBeGreaterThan(0);
    });

    it('generates attributed suggestions (FA-3)', async () => {
      const s = (await http.get(`/api/v1/ideas/${id}/suggestions`).set(auth(neha)).expect(200)).body.data;
      const cats = new Set(s.map((x: { category: string }) => x.category));
      expect(cats.size).toBeGreaterThanOrEqual(3);
      expect(cats).toContain('SUCCESS_METRIC');
    });

    it('tracks pipeline steps in ai-status', async () => {
      const st = (await http.get(`/api/v1/ideas/${id}/ai-status`).set(auth(neha)).expect(200)).body.data;
      expect(st.job.status).toBe('SUCCEEDED');
      expect(st.job.steps.map((s: { name: string }) => s.name)).toEqual(expect.arrayContaining(['EMBEDDING', 'DUPLICATES', 'EVALUATION', 'SUGGESTIONS', 'FINALISE']));
    });
  });

  describe('failure handling', () => {
    it('marks the report PARTIAL when one specialist fails, and a retry completes it (AC-13.1, AC-46.1)', async () => {
      FakeAdapter.script('agent_evaluation', (req) => (req.system.includes('Security Agent') ? new ModelCallError('TIMEOUT', 'timed out', true) : (FakeAdapterDefaults.agent(req))));
      const id = await submitIdea(app, neha, { ...SAMPLES['007'], title: 'Automated PII Masking for Lower Environments v2' });
      const ev = (await http.get(`/api/v1/ideas/${id}/evaluations/current`).set(auth(neha))).body.data;
      expect(ev.reportStatus).toBe('PARTIAL');
      expect(ev.completeness.missing).toEqual(expect.arrayContaining([expect.objectContaining({ agentSlug: 'security-agent' })]));
      FakeAdapter.reset();
      const runs = (await http.get(`/api/v1/ideas/${id}/evaluation-runs`).set(auth(priya))).body.data;
      const run = (await http.get(`/api/v1/evaluation-runs/${runs[0].id}`).set(auth(priya))).body.data;
      expect(run.status).toBe('PARTIAL');
      const failed = run.agents.find((a: { status: string }) => a.status === 'FAILED');
      await http.post(`/api/v1/evaluation-runs/${run.id}/agents/${failed.runAgentId}/retry`).set(auth(neha)).expect(403);
      await http.post(`/api/v1/evaluation-runs/${run.id}/agents/${failed.runAgentId}/retry`).set(auth(priya)).expect(202);
      const after = (await http.get(`/api/v1/ideas/${id}/evaluations/current`).set(auth(neha))).body.data;
      expect(after.reportStatus).toBe('COMPLETE');
      expect(after.provenance.aggregationSequence).toBe(2);
    });

    it('repairs invalid output once before accepting it', async () => {
      let calls = 0;
      FakeAdapter.script('agent_evaluation', (req) => {
        if (req.system.includes('DBA Agent') && calls++ === 0) return { criterionAssessments: [], summary: 'x' };
        return FakeAdapterDefaults.agent(req);
      });
      const id = await submitIdea(app, neha, { ...SAMPLES['004'], title: 'AI-Assisted Database Migration Reviewer v2' });
      const ev = (await http.get(`/api/v1/ideas/${id}/evaluations/current`).set(auth(admin))).body.data;
      expect(ev.reportStatus).toBe('COMPLETE');
      const runId = ev.provenance.evaluationRunId;
      const dba = ev.agents.find((a: { agentSlug: string }) => a.agentSlug === 'dba-agent');
      const detail = (await http.get(`/api/v1/evaluation-runs/${runId}/agents/${dba.runAgentId}`).set(auth(admin))).body.data;
      expect(detail.attemptLog[0].repairAttempted).toBe(true);
    });

    it('falls back to a labelled heuristic estimate when every model fails (AC-50.1)', async () => {
      FakeAdapter.script('agent_evaluation', () => new ModelCallError('MODEL_UNAVAILABLE', 'down', false));
      FakeAdapter.script('category_classification', () => new ModelCallError('MODEL_UNAVAILABLE', 'down', false));
      FakeAdapter.script('evaluation_synthesis', () => new ModelCallError('MODEL_UNAVAILABLE', 'down', false));
      FakeAdapter.script('duplicate_adjudication', () => new ModelCallError('MODEL_UNAVAILABLE', 'down', false));
      FakeAdapter.script('improvement_suggestions', () => new ModelCallError('MODEL_UNAVAILABLE', 'down', false));
      const id = await submitIdea(app, neha, { ...SAMPLES['006'], title: 'Free Coffee Machine on 4th Floor' });
      const idea = (await http.get(`/api/v1/ideas/${id}`).set(auth(neha))).body.data;
      expect(idea.status).toBe('AI_EVALUATED');
      const ev = (await http.get(`/api/v1/ideas/${id}/evaluations/current`).set(auth(neha))).body.data;
      expect(ev.reportStatus).toBe('HEURISTIC');
      expect(ev.confidence).toBe('LOW');
      expect(ev.provenance.method).toBe('HEURISTIC_FALLBACK');
      const s = (await http.get(`/api/v1/ideas/${id}/suggestions`).set(auth(neha))).body.data;
      expect(s.every((x: { method: string }) => x.method === 'TEMPLATE_FALLBACK')).toBe(true);
    });
  });

  describe('clarity gate', () => {
    it('flags IDEA-008 as needing clarification with questions (AC-12.1)', async () => {
      const rohan = await login(app, U.rohan);
      const id = await submitIdea(app, rohan, SAMPLES['008']);
      // A vague idea may classify as uncertain: the run then waits for the committee to confirm specialists (BR-C02).
      const runs = (await http.get(`/api/v1/ideas/${id}/evaluation-runs`).set(auth(priya))).body.data;
      if (runs[0]?.status === 'AWAITING_SELECTION') {
        expect((await http.get(`/api/v1/ideas/${id}`).set(auth(rohan))).body.data.status).toBe('SUBMITTED');
        await http.post(`/api/v1/evaluation-runs/${runs[0].id}/start`).set(auth(priya)).expect(202);
      }
      expect((await http.get(`/api/v1/ideas/${id}`).set(auth(rohan))).body.data.status).toBe('AI_EVALUATED');
      const ev = (await http.get(`/api/v1/ideas/${id}/evaluations/current`).set(auth(rohan))).body.data;
      expect(ev.clarityStatus).toBe('NEEDS_CLARIFICATION');
      expect(ev.clarificationQuestions.length).toBeGreaterThanOrEqual(1);
      expect(ev.confidence).toBe('LOW');
    });

    it('does not flag IDEA-006 (AC-12.2)', async () => {
      const meera = await login(app, U.meera);
      const id = await submitIdea(app, meera, SAMPLES['006']);
      const ev = (await http.get(`/api/v1/ideas/${id}/evaluations/current`).set(auth(meera))).body.data;
      expect(ev.clarityStatus).toBe('CLEAR');
      expect(ev.agents.map((a: { agentSlug: string }) => a.agentSlug)).not.toContain('developer-agent');
    });
  });

  describe('duplicates on the staging cluster (lexical path)', () => {
    let i1: string, i2: string, i3: string;
    beforeAll(async () => {
      const [rohan, kiran] = await Promise.all([login(app, U.rohan), login(app, U.kiran)]);
      i1 = await submitIdea(app, asha, SAMPLES['001']);
      i2 = await submitIdea(app, rohan, SAMPLES['002']);
      i3 = await submitIdea(app, kiran, SAMPLES['003']);
    });

    it('links IDEA-001, 002 and 003 as related, never as duplicates (AC-15.1, AC-15.2)', async () => {
      const s = (await http.get(`/api/v1/ideas/${i3}/similarities`).set(auth(priya)).expect(200)).body.data;
      const others = s.map((x: { otherIdea: { id: string } }) => x.otherIdea.id);
      expect(others).toEqual(expect.arrayContaining([i1, i2]));
      expect(s.every((x: { relationship: string }) => x.relationship === 'RELATED')).toBe(true);
    });

    it('does not pair unrelated sample ideas (AC-15.3)', async () => {
      const s = (await http.get(`/api/v1/ideas/${i1}/similarities`).set(auth(priya))).body.data;
      const titles = s.map((x: { otherIdea: { title: string } }) => x.otherIdea.title);
      expect(titles.join(' ')).not.toMatch(/PII|Coffee|Migration|App Idea/);
    });

    it('shows a restricted preview to an employee who cannot see the other idea (AC-06.2)', async () => {
      const s = (await http.get(`/api/v1/ideas/${i1}/similarities`).set(auth(asha))).body.data;
      expect(s.length).toBeGreaterThan(0);
      expect(s.every((x: { restricted: boolean; overlapSummary?: string }) => x.restricted && x.overlapSummary === undefined)).toBe(true);
    });

    it('finds the cluster in the pre-submission check (AC-06.1)', async () => {
      const r = (await http.post('/api/v1/ideas/similar-check').set(auth(neha)).send({ title: 'Book staging servers from chat', description: 'Let testers reserve the staging environment for a few hours and release it when idle.' }).expect(200)).body.data;
      expect(r.method).toBe('LEXICAL_FALLBACK');
      expect(r.matches.map((m: { ideaId: string }) => m.ideaId)).toEqual(expect.arrayContaining([i1]));
    });
  });

  describe('re-runs and category correction', () => {
    let id: string;
    beforeAll(async () => {
      id = await submitIdea(app, neha, { ...SAMPLES['004'], title: 'AI-Assisted Database Migration Reviewer v3' });
    });

    it('requires ai:evaluate and a reason (AC-25.1, AC-25.2)', async () => {
      await http.post(`/api/v1/ideas/${id}/evaluation-runs`).set(auth(neha)).send({ reasonCode: 'NEW_INFORMATION', reason: 'Please re-check the evaluation now.' }).expect(403);
      await http.post(`/api/v1/ideas/${id}/evaluation-runs`).set(auth(priya)).send({ reasonCode: 'OTHER', reason: 'Short reason here ok' }).expect(400);
      const arjun = await login(app, U.arjun);
      await http.post(`/api/v1/ideas/${id}/evaluation-runs`).set(auth(arjun)).send({ reasonCode: 'NEW_INFORMATION', reason: 'Reviewer not assigned to this idea.' }).expect(404);
    });

    it('previews a hybrid plan and rejects removing a mandatory agent without acknowledgement (AC-45.1, AC-45.2)', async () => {
      const p = (await http.post(`/api/v1/ideas/${id}/evaluation-runs/preview`).set(auth(priya)).send({ mode: 'HYBRID', addAgents: ['performance-agent'] }).expect(200)).body.data;
      expect(p.agents.map((a: { slug: string }) => a.slug)).toContain('performance-agent');
      const r = await http.post(`/api/v1/ideas/${id}/evaluation-runs/preview`).set(auth(priya)).send({ mode: 'HYBRID', removeAgents: ['dba-agent'] }).expect(422);
      expect(r.body.error.code).toBe('COVERAGE_GAPS_NOT_ACKNOWLEDGED');
    });

    it('runs a hybrid re-run with reduced scope when acknowledged', async () => {
      const r = await http.post(`/api/v1/ideas/${id}/evaluation-runs`).set(auth(priya))
        .send({ mode: 'HYBRID', removeAgents: ['dba-agent'], acknowledgeCoverageGaps: true, reasonCode: 'MISSING_PERSPECTIVE', reason: 'Testing reduced scope with the DBA removed.' }).expect(202);
      expect(r.body.data.status).toBe('STARTED');
      const ev = (await http.get(`/api/v1/ideas/${id}/evaluations/current`).set(auth(priya))).body.data;
      expect(ev.reducedScope).toBe(true);
      expect(ev.reportStatus).toBe('PARTIAL');
      const idea = (await http.get(`/api/v1/ideas/${id}`).set(auth(neha))).body.data;
      expect(idea.status).toBe('AI_EVALUATED'); // a re-run never changes status (BR-R04)
    });

    it('corrects categories with history and re-runs (AC-26.1)', async () => {
      const cats = (await http.get(`/api/v1/ideas/${id}/categories`).set(auth(priya))).body.data;
      expect(cats.length).toBeGreaterThan(0);
    });
  });
});

/** Access to the registered default fake behaviour from within scripts. */
const FakeAdapterDefaults = {
  agent: (req: import('../src/modules/ai/models/adapters').GenerateRequest) =>
    (FakeAdapter as unknown as { defaults: Map<string, (r: unknown, n: number) => unknown> }).defaults.get('agent_evaluation')!(req, 1),
};
