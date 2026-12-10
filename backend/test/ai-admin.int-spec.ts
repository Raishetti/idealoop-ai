import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { SAMPLES, U, createApp, login, resetDatabase, submitIdea } from './harness';

// A throwaway 32-byte key so the stored-credential path can be exercised. Never a real secret.
process.env.SECRETS_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64');

const INSTRUCTIONS = 'You are a senior site reliability engineer. Judge how the idea affects on-call load, alert noise and incident recovery.';

describe('AI administration: agents, models, categories, configuration', () => {
  let app: INestApplication;
  let admin: string;
  let arjun: string; // reviewer with ai:execution_details
  let asha: string; // employee
  let fakeModelId: string;
  const auth = (t: string) => ({ Authorization: `Bearer ${t}` });

  beforeAll(async () => {
    await resetDatabase();
    app = await createApp();
    [admin, arjun, asha] = await Promise.all([login(app, U.admin), login(app, U.arjun), login(app, U.asha)]);
    const models = (await request(app.getHttpServer()).get('/api/v1/admin/ai/models').set(auth(admin)).expect(200)).body.data;
    fakeModelId = models.find((m: { provider: { adapterType: string } }) => m.provider.adapterType === 'FAKE').id;
  }, 120_000);
  afterAll(() => app.close());

  const api = () => request(app.getHttpServer());

  describe('authorization (backend-enforced)', () => {
    it('blocks employees from every admin area', async () => {
      for (const path of ['/api/v1/admin/ai/agents', '/api/v1/admin/ai/providers', '/api/v1/admin/ai/categories', '/api/v1/admin/settings', '/api/v1/admin/audit-logs']) {
        await api().get(path).set(auth(asha)).expect(403);
      }
    });

    it('gives reviewers a read-only technical view without pricing', async () => {
      await api().get('/api/v1/admin/ai/agents').set(auth(arjun)).expect(200);
      await api().post('/api/v1/admin/ai/agents').set(auth(arjun)).send({}).expect(403);
      await api().get('/api/v1/admin/ai/providers').set(auth(arjun)).expect(403);
      const models = (await api().get('/api/v1/admin/ai/models').set(auth(arjun)).expect(200)).body.data;
      expect(models[0].pricing).toBeUndefined();
      expect(models[0].estimatedCost).toBeUndefined();
    });

    it('lets any signed-in user read active categories', async () => {
      const cats = (await api().get('/api/v1/categories').set(auth(asha)).expect(200)).body.data;
      expect(cats.map((c: { code: string }) => c.code)).toContain('DATABASE');
    });
  });

  describe('providers and models', () => {
    let providerId: string;

    it('never returns credential material', async () => {
      const body = (await api().get('/api/v1/admin/ai/providers').set(auth(admin)).expect(200)).body.data;
      const text = JSON.stringify(body);
      expect(text).not.toMatch(/ciphertext|credential_iv|credential_tag/i);
      expect(body.items[0]).toHaveProperty('credentialConfigured');
      expect(body.encryptedStorageAvailable).toBe(true);
    });

    it('validates provider input', async () => {
      await api().post('/api/v1/admin/ai/providers').set(auth(admin))
        .send({ key: 'bad-url', displayName: 'Bad', adapterType: 'OPENAI_COMPATIBLE', baseUrl: 'http://example.org/v1', credentialSource: 'ENV', credentialEnvVar: 'LOCAL_LLM_KEY' }).expect(400);
      await api().post('/api/v1/admin/ai/providers').set(auth(admin))
        .send({ key: 'no-var', displayName: 'No var', adapterType: 'ANTHROPIC', credentialSource: 'ENV' }).expect(400);
      await api().post('/api/v1/admin/ai/providers').set(auth(admin))
        .send({ key: 'fake-two', displayName: 'Fake', adapterType: 'FAKE', credentialSource: 'ENV', credentialEnvVar: 'X_KEY' }).expect(400);
    });

    it('stores a write-only encrypted credential', async () => {
      const p = (await api().post('/api/v1/admin/ai/providers').set(auth(admin))
        .send({ key: 'local-gateway', displayName: 'Local gateway', adapterType: 'OPENAI_COMPATIBLE', baseUrl: 'http://localhost:8080/v1', credentialSource: 'ENCRYPTED_DB', rateLimitRpm: 30 })
        .expect(201)).body.data;
      providerId = p.id;
      expect(p.credentialConfigured).toBe(false);
      const res = await api().put(`/api/v1/admin/ai/providers/${p.id}/credential`).set(auth(admin)).send({ value: 'sk-local-demo-value-123' }).expect(204);
      expect(res.text).toBe('');
      const after = (await api().get('/api/v1/admin/ai/providers').set(auth(admin))).body.data.items.find((x: { id: string }) => x.id === p.id);
      expect(after.credentialConfigured).toBe(true);
      expect(JSON.stringify(after)).not.toContain('sk-local-demo-value-123');
      const ds = app.get(DataSource);
      const [row] = await ds.query(`SELECT credential_ciphertext FROM ai_providers WHERE id = $1`, [p.id]);
      expect(row.credential_ciphertext.toString('utf8')).not.toContain('sk-local-demo-value-123');
      const [log] = await ds.query(`SELECT after FROM audit_logs WHERE action = 'AI_PROVIDER_CREDENTIAL_SET' AND entity_id = $1`, [p.id]);
      expect(JSON.stringify(log ?? {})).not.toContain('sk-local');
      await api().delete(`/api/v1/admin/ai/providers/${p.id}/credential`).set(auth(admin)).expect(204);
    });

    it('rejects a credential for an environment-variable provider', async () => {
      const envProvider = (await api().get('/api/v1/admin/ai/providers').set(auth(admin))).body.data.items.find((x: { credentialSource: string; isTestOnly: boolean }) => x.credentialSource === 'ENV' && !x.isTestOnly);
      if (envProvider) {
        const r = await api().put(`/api/v1/admin/ai/providers/${envProvider.id}/credential`).set(auth(admin)).send({ value: 'anything-123' }).expect(422);
        expect(r.body.error.code).toBe('CREDENTIAL_SOURCE_MISMATCH');
      }
    });

    it('registers a model and checks default parameters against capabilities', async () => {
      const base = { providerId, modelKey: 'local-model-a', displayName: 'Local model A', capabilities: { structuredOutput: 'JSON_SCHEMA', supportsSystemPrompt: true, supportsTemperature: true, temperatureRange: [0, 1], maxContextTokens: 32000, maxOutputTokens: 4096 } };
      await api().post('/api/v1/admin/ai/models').set(auth(admin)).send({ ...base, defaultParams: { temperature: 1.5 } }).expect(400);
      const m = (await api().post('/api/v1/admin/ai/models').set(auth(admin)).send({ ...base, pricing: { inputPerMillion: 0, outputPerMillion: 0, currency: 'USD' } }).expect(201)).body.data;
      expect(m.provider.id).toBe(providerId);
      await api().post('/api/v1/admin/ai/models').set(auth(admin)).send(base).expect(409);
      const u = (await api().patch(`/api/v1/admin/ai/models/${m.id}`).set(auth(admin)).send({ status: 'DISABLED' }).expect(200)).body.data;
      expect(u.model.status).toBe('DISABLED');
      expect(u.incompatibleVersions).toEqual([]);
    });

    it('protects the test-only provider and model', async () => {
      const r = await api().patch(`/api/v1/admin/ai/models/${fakeModelId}`).set(auth(admin)).send({ displayName: 'Renamed' }).expect(422);
      expect(r.body.error.code).toBe('PROVIDER_LOCKED');
    });

    it('runs a logged health check', async () => {
      const providers = (await api().get('/api/v1/admin/ai/providers').set(auth(admin))).body.data.items;
      const fake = providers.find((p: { isTestOnly: boolean }) => p.isTestOnly);
      const h = (await api().post(`/api/v1/admin/ai/providers/${fake.id}/health-check`).set(auth(admin)).expect(200)).body.data;
      expect(h.results.every((r: { ok: boolean }) => r.ok)).toBe(true);
      const usage = (await api().get('/api/v1/admin/ai/usage?groupBy=purpose').set(auth(admin)).expect(200)).body.data;
      expect(usage.rows.map((r: { key: string }) => r.key)).toContain('HEALTH_CHECK');
    });
  });

  describe('agent lifecycle', () => {
    let agentId: string;

    it('creates an evaluator as a draft and rejects output-format text in instructions', async () => {
      const base = { slug: 'sre-agent', name: 'SRE Agent', responsibilities: 'Assess on-call load, alerting and incident recovery impact.', primaryModelId: fakeModelId, criteria: [{ code: 'FEASIBILITY', role: 'PRIMARY' }, { code: 'RISK_LEVEL', role: 'SUPPORTING' }] };
      await api().post('/api/v1/admin/ai/agents').set(auth(admin)).send({ ...base, systemInstructions: `${INSTRUCTIONS} Respond in JSON like \`\`\`{}\`\`\`` }).expect(400);
      await api().post('/api/v1/admin/ai/agents').set(auth(admin)).send({ ...base, systemInstructions: INSTRUCTIONS, criteria: [{ code: 'NOT_A_CRITERION', role: 'PRIMARY' }] }).expect(400);
      const r = (await api().post('/api/v1/admin/ai/agents').set(auth(admin)).send({ ...base, systemInstructions: INSTRUCTIONS }).expect(201)).body.data;
      agentId = r.id;
      expect(r.status).toBe('DRAFT');
      expect(r.agent.draftVersion.contextSources).toEqual(expect.arrayContaining(['IDEA_CORE', 'EVALUATION_RUBRIC']));
      await api().post('/api/v1/admin/ai/agents').set(auth(admin)).send({ ...base, systemInstructions: INSTRUCTIONS }).expect(409);
    });

    it('requires a passing test before publishing and activating (AC-40.1)', async () => {
      const r = await api().post(`/api/v1/admin/ai/agents/${agentId}/versions/1/publish`).set(auth(admin)).send({ changeNote: 'First version of the SRE agent.' }).expect(422);
      expect(r.body.error.code).toBe('AGENT_NOT_TESTED');
      const a = await api().post(`/api/v1/admin/ai/agents/${agentId}/activate`).set(auth(admin)).expect(422);
      expect(a.body.error.code).toBe('AGENT_NOT_PUBLISHED');
    });

    it('tests through the real execution path and stores a TEST execution', async () => {
      const t = (await api().post(`/api/v1/admin/ai/agents/${agentId}/test`).set(auth(admin))
        .send({ ideaText: 'Pager rotation dashboard\nShow who is on call for each service and route alerts automatically to cut paging noise.' }).expect(200)).body.data;
      expect(t.outcome).toBe('SUCCEEDED');
      expect(t.validated.criterionAssessments.map((c: { code: string }) => c.code).sort()).toEqual(['FEASIBILITY', 'RISK_LEVEL']);
      expect(t.usage.inputTokens).toBeGreaterThan(0);
      const ex = (await api().get(`/api/v1/admin/ai/agents/${agentId}/executions?purpose=TEST`).set(auth(admin)).expect(200)).body.data;
      expect(ex.length).toBe(1);
      await api().post(`/api/v1/admin/ai/agents/${agentId}/test`).set(auth(admin)).send({}).expect(400);
    });

    it('publishes v1 and activates the agent; published versions are immutable (AC-38.1)', async () => {
      const p = (await api().post(`/api/v1/admin/ai/agents/${agentId}/versions/1/publish`).set(auth(admin)).send({ changeNote: 'First version of the SRE agent.' }).expect(200)).body.data;
      expect(p.activated).toBe(true);
      expect(p.agent.status).toBe('ACTIVE');
      expect(p.agent.currentVersion.versionNumber).toBe(1);
      const e = await api().patch(`/api/v1/admin/ai/agents/${agentId}/versions/1`).set(auth(admin)).send({ timeoutMs: 40000 }).expect(409);
      expect(e.body.error.code).toBe('AGENT_VERSION_IMMUTABLE');
    });

    it('needs a fresh test after a draft edit, or an audited override', async () => {
      await api().post(`/api/v1/admin/ai/agents/${agentId}/versions`).set(auth(admin)).expect(201);
      const dup = await api().post(`/api/v1/admin/ai/agents/${agentId}/versions`).set(auth(admin)).expect(409);
      expect(dup.body.error.code).toBe('DRAFT_EXISTS');
      await api().patch(`/api/v1/admin/ai/agents/${agentId}/versions/2`).set(auth(admin)).send({ maxRetries: 1, modelParams: { temperature: 0.1 } }).expect(200);
      // A test on the old configuration does not count.
      await api().post(`/api/v1/admin/ai/agents/${agentId}/versions/2/publish`).set(auth(admin)).send({ changeNote: 'Lower temperature for steadier ratings.' }).expect(422);
      const p = (await api().post(`/api/v1/admin/ai/agents/${agentId}/versions/2/publish`).set(auth(admin))
        .send({ changeNote: 'Lower temperature for steadier ratings.', overrideReason: 'Parameter-only change, verified against version 1 output.' }).expect(200)).body.data;
      expect(p.agent.currentVersion.versionNumber).toBe(2);
      const versions = (await api().get(`/api/v1/admin/ai/agents/${agentId}/versions`).set(auth(admin))).body.data;
      expect(versions.map((v: { status: string }) => v.status)).toEqual(['PUBLISHED', 'SUPERSEDED']);
      const ds = app.get(DataSource);
      const [log] = await ds.query(`SELECT after FROM audit_logs WHERE action = 'AI_AGENT_PUBLISHED_WITHOUT_TEST' AND entity_id = $1`, [agentId]);
      expect(log.after.overrideReason).toContain('Parameter-only');
    });

    it('checks model compatibility on assignment', async () => {
      await api().post(`/api/v1/admin/ai/agents/${agentId}/versions`).set(auth(admin)).expect(201);
      const r = await api().put(`/api/v1/admin/ai/agents/${agentId}/versions/3/model-assignment`).set(auth(admin))
        .send({ primaryModelId: fakeModelId, modelParams: { maxOutputTokens: 20000 } }).expect(422);
      expect(r.body.error.code).toBe('MODEL_INCOMPATIBLE');
      await api().put(`/api/v1/admin/ai/agents/${agentId}/versions/3/model-assignment`).set(auth(admin)).send({ primaryModelId: fakeModelId, fallbackModelIds: [fakeModelId] }).expect(400);
    });

    it('locks system-agent schema fields', async () => {
      const list = (await api().get('/api/v1/admin/ai/agents?kind=SYSTEM').set(auth(admin))).body.data;
      const synth = list.find((a: { slug: string }) => a.slug === 'evaluation-synthesizer') ?? list[0];
      const d = (await api().post(`/api/v1/admin/ai/agents/${synth.id}/versions`).set(auth(admin)).expect(201)).body.data;
      const r = await api().patch(`/api/v1/admin/ai/agents/${synth.id}/versions/${d.versionNumber}`).set(auth(admin)).send({ criteria: [{ code: 'FEASIBILITY', role: 'PRIMARY' }] }).expect(422);
      expect(r.body.error.code).toBe('SYSTEM_AGENT_FIELD_LOCKED');
    });

    it('warns about lost coverage on deactivation and re-activates a tested agent (AC-40.1)', async () => {
      const dba = (await api().get('/api/v1/admin/ai/agents?q=dba').set(auth(admin))).body.data[0];
      const r = (await api().post(`/api/v1/admin/ai/agents/${dba.id}/deactivate`).set(auth(admin)).send({ reason: 'Maintenance window test.' }).expect(200)).body.data;
      expect(r.agent.status).toBe('INACTIVE');
      expect(Array.isArray(r.warnings)).toBe(true);
      const a = (await api().post(`/api/v1/admin/ai/agents/${dba.id}/activate`).set(auth(admin)).expect(200)).body.data;
      expect(a.status).toBe('ACTIVE');
    });

    it('archives irreversibly and deletes only agents that never ran', async () => {
      const r = (await api().post(`/api/v1/admin/ai/agents/${agentId}/archive`).set(auth(admin)).send({}).expect(200)).body.data;
      expect(r.agent.status).toBe('ARCHIVED');
      const a = await api().post(`/api/v1/admin/ai/agents/${agentId}/activate`).set(auth(admin)).expect(409);
      expect(a.body.error.code).toBe('AGENT_ARCHIVED');
      await api().delete(`/api/v1/admin/ai/agents/${agentId}`).set(auth(admin)).expect(204);
      await api().get(`/api/v1/admin/ai/agents/${agentId}`).set(auth(admin)).expect(404);
    });
  });

  describe('categories', () => {
    let catId: string;

    it('creates a category inactive and needs agents before activation', async () => {
      const c = (await api().post('/api/v1/admin/ai/categories').set(auth(admin))
        .send({ code: 'OBSERVABILITY', name: 'Observability', description: 'Logging, metrics, tracing and alerting improvements.', keywords: ['alert', 'dashboard', 'tracing'], mandatoryCriteria: ['FEASIBILITY'] })
        .expect(201)).body.data;
      catId = c.id;
      expect(c.isActive).toBe(false);
      const r = await api().patch(`/api/v1/admin/ai/categories/${catId}`).set(auth(admin)).send({ isActive: true }).expect(422);
      expect(r.body.error.code).toBe('CATEGORY_NEEDS_AGENTS');
    });

    it('maps agents with coverage warnings and rejects system agents', async () => {
      const agents = (await api().get('/api/v1/admin/ai/agents?pageSize=50').set(auth(admin))).body.data;
      const ops = agents.find((a: { slug: string }) => a.slug === 'operations-agent');
      const sys = agents.find((a: { kind: string }) => a.kind === 'SYSTEM');
      await api().put(`/api/v1/admin/ai/categories/${catId}/agents`).set(auth(admin)).send({ agents: [{ agentId: sys.id, role: 'DEFAULT' }] }).expect(400);
      const r = (await api().put(`/api/v1/admin/ai/categories/${catId}/agents`).set(auth(admin)).send({ agents: [{ agentId: ops.id, role: 'MANDATORY' }] }).expect(200)).body.data;
      expect(r.category.agents[0].slug).toBe('operations-agent');
      expect(Array.isArray(r.warnings)).toBe(true);
      await api().patch(`/api/v1/admin/ai/categories/${catId}`).set(auth(admin)).send({ isActive: true }).expect(200);
      const matrix = (await api().get('/api/v1/admin/ai/category-mappings').set(auth(arjun)).expect(200)).body.data;
      expect(matrix.categories.some((c: { code: string }) => c.code === 'OBSERVABILITY')).toBe(true);
    });

    it('deletes only unused categories', async () => {
      await api().delete(`/api/v1/admin/ai/categories/${catId}`).set(auth(admin)).expect(204);
      const neha = await login(app, U.neha);
      await submitIdea(app, neha, SAMPLES['004']);
      const db = (await api().get('/api/v1/admin/ai/categories').set(auth(admin))).body.data.find((c: { code: string }) => c.code === 'DATABASE');
      const r = await api().delete(`/api/v1/admin/ai/categories/${db.id}`).set(auth(admin)).expect(409);
      expect(r.body.error.code).toBe('CATEGORY_IN_USE');
    });
  });

  describe('configuration', () => {
    it('keeps active criterion weights at 100 (AC-44.1)', async () => {
      const r = await api().put('/api/v1/admin/evaluation-criteria').set(auth(admin)).send({ criteria: [{ code: 'BUSINESS_IMPACT', weight: 40 }] }).expect(422);
      expect(r.body.error.code).toBe('WEIGHTS_MUST_TOTAL_100');
      const ok = (await api().put('/api/v1/admin/evaluation-criteria').set(auth(admin)).send({ criteria: [{ code: 'BUSINESS_IMPACT', weight: 25 }, { code: 'FEASIBILITY', weight: 25 }] }).expect(200)).body.data;
      expect(ok.activeWeightTotal).toBe(100);
      await api().put('/api/v1/admin/evaluation-criteria').set(auth(admin)).send({ criteria: [{ code: 'BUSINESS_IMPACT', weight: 30, rubric: { '1': 'x' } }] }).expect(400);
      const read = await api().get('/api/v1/admin/evaluation-criteria').set(auth(arjun)).expect(200);
      expect(read.body.data.items.length).toBeGreaterThan(0);
    });

    it('validates settings and audits changes (AC-44.1)', async () => {
      await api().patch('/api/v1/admin/settings').set(auth(admin)).send({ values: { 'no.such.setting': 1 } }).expect(400);
      await api().patch('/api/v1/admin/settings').set(auth(admin)).send({ values: { 'selection.max_agents': 40 } }).expect(400);
      await api().patch('/api/v1/admin/settings').set(auth(admin)).send({ values: { 'duplicate.related_threshold': 0.9 } }).expect(400);
      const s = (await api().patch('/api/v1/admin/settings').set(auth(admin)).send({ values: { 'review.sla_days': 7, 'selection.max_agents': 1 } }).expect(200)).body.data;
      expect(s.values['review.sla_days']).toBe(7);
      expect(s.warnings.some((w: { code: string }) => w.code === 'PROTECTED_AGENTS_EXCEED_LIMIT')).toBe(true);
      await api().patch('/api/v1/admin/settings').set(auth(admin)).send({ values: { 'selection.max_agents': 6 } }).expect(200);
      const logs = await api().get('/api/v1/admin/audit-logs?entityType=system_settings').set(auth(admin)).expect(200);
      expect(logs.body.meta.total).toBeGreaterThanOrEqual(2);
      expect(logs.body.data[0].actor.fullName).toBe('Admin User');
    });

    it('manages strategic themes', async () => {
      const t = (await api().post('/api/v1/admin/strategic-themes').set(auth(admin)).send({ name: 'Customer trust', description: 'Protect customer data and keep services reliable.' }).expect(201)).body.data;
      await api().post('/api/v1/admin/strategic-themes').set(auth(admin)).send({ name: 'customer trust', description: 'Duplicate name with other casing.' }).expect(409);
      const u = (await api().patch(`/api/v1/admin/strategic-themes/${t.id}`).set(auth(admin)).send({ isActive: false }).expect(200)).body.data;
      expect(u.isActive).toBe(false);
    });

    it('reports system health publicly and AI health to admins', async () => {
      const h = (await api().get('/api/v1/health').expect(200)).body.data;
      expect(h.db).toBe('up');
      expect(['up', 'down', 'disabled']).toContain(h.ai.llm);
      const ai = (await api().get('/api/v1/admin/ai/health').set(auth(admin)).expect(200)).body.data;
      expect(ai.providers.length).toBeGreaterThan(0);
      expect(JSON.stringify(ai)).not.toMatch(/ciphertext/i);
      const d = (await api().get('/api/v1/admin/ai/dashboard').set(auth(admin)).expect(200)).body.data;
      expect(d.agents.active).toBeGreaterThan(0);
      expect(d.executions.executions).toBeGreaterThan(0);
    });
  });
});
