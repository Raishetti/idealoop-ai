import { INestApplication, RequestMethod } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { ModulesContainer } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { createHmac } from 'node:crypto';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { ANY_PERMISSIONS, IS_PUBLIC, PERMISSIONS } from '../src/common/auth';
import { PASSWORD, SAMPLES, U, createApp, login, resetDatabase, submitIdea } from './harness';

/** Phase 5 security tests (security-architecture §9, AC-41.1, AC-S.*). */
describe('Security', () => {
  let app: INestApplication;
  let ds: DataSource;
  const t: Record<string, string> = {};
  const api = () => request(app.getHttpServer());
  const auth = (k: string) => ({ Authorization: `Bearer ${t[k]}` });
  const UUID = '00000000-0000-4000-8000-000000000000';

  type Route = { method: string; path: string; isPublic: boolean; all: string[] | null; any: string[] | null; handler: string };
  let routes: Route[] = [];
  const perms: Record<string, Set<string>> = {};

  beforeAll(async () => {
    process.env.SECRETS_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64'); // test-only key
    await resetDatabase();
    app = await createApp();
    ds = app.get(DataSource);
    for (const [k, email] of Object.entries(U)) {
      t[k] = await login(app, email);
      perms[k] = new Set((app.get(JwtService).decode(t[k]) as { perms: string[] }).perms);
    }
    // Route inventory from Nest metadata, so new endpoints are covered automatically.
    for (const mod of app.get(ModulesContainer).values()) {
      for (const ctrl of mod.controllers.values()) {
        const cls = ctrl.metatype as { new (...a: unknown[]): unknown; name: string };
        if (!cls?.prototype) continue;
        const base = [Reflect.getMetadata(PATH_METADATA, cls) ?? ''].flat()[0] as string;
        for (const name of Object.getOwnPropertyNames(cls.prototype)) {
          const fn = cls.prototype[name];
          if (name === 'constructor' || typeof fn !== 'function') continue;
          const m = Reflect.getMetadata(METHOD_METADATA, fn);
          if (m === undefined) continue;
          const sub = [Reflect.getMetadata(PATH_METADATA, fn) ?? ''].flat()[0] as string;
          const meta = <T>(k: string) => (Reflect.getMetadata(k, fn) ?? Reflect.getMetadata(k, cls)) as T | undefined;
          routes.push({
            method: RequestMethod[m],
            path: `/api/v1/${[base, sub].filter((s) => s && s !== '/').join('/')}`.replace(/\/+/g, '/').replace(/\/$/, ''),
            isPublic: !!meta<boolean>(IS_PUBLIC), all: meta<string[]>(PERMISSIONS) ?? null, any: meta<string[]>(ANY_PERMISSIONS) ?? null,
            handler: `${cls.name}.${name}`,
          });
        }
      }
    }
    routes = routes.sort((a, b) => a.path.localeCompare(b.path) || a.method.localeCompare(b.method));
  }, 180_000);
  afterAll(() => app.close());

  /** Concrete URL for a route pattern: every :param (with or without a regex) becomes a UUID. */
  const url = (r: Route) => r.path.replace(/:[A-Za-z]+(\([^)]*\))?/g, UUID);
  const send = (r: Route, headers: Record<string, string> = {}) => {
    const req = (api() as unknown as Record<string, (u: string) => request.Test>)[r.method.toLowerCase()](url(r)).set(headers);
    return ['POST', 'PUT', 'PATCH'].includes(r.method) ? req.send({}) : req;
  };
  const allowed = (r: Route, p: Set<string>) => (!r.all || r.all.every((x) => p.has(x))) && (!r.any || r.any.some((x) => p.has(x)));

  describe('route inventory', () => {
    it('discovers the API surface', () => {
      // eslint-disable-next-line no-console
      console.log('ROUTES', routes.length, JSON.stringify(routes.map((r) => `${r.method} ${r.path} ${r.isPublic ? 'PUBLIC' : r.all ? `all:${r.all}` : r.any ? `any:${r.any}` : 'AUTH'}`)));
      expect(routes.length).toBeGreaterThan(80);
    });

    it('only the reviewed endpoints are public', () => {
      expect(routes.filter((r) => r.isPublic).map((r) => `${r.method} ${r.path}`)).toEqual([
        'POST /api/v1/auth/forgot-password',
        'POST /api/v1/auth/login',
        'POST /api/v1/auth/logout',
        'POST /api/v1/auth/refresh',
        'POST /api/v1/auth/reset-password',
        'GET /api/v1/auth/demo-accounts',
        'GET /api/v1/health',
      ].sort((a, b) => a.split(' ')[1].localeCompare(b.split(' ')[1]) || a.localeCompare(b)));
    });

    it('every admin route requires an admin permission', () => {
      // audit:read is held only by the Admin role; every other admin route needs an admin:* permission
      // (alone, or as one of the alternatives for the read-only technical views).
      const weak = routes.filter((r) => r.path.startsWith('/api/v1/admin') && !r.isPublic && ![...(r.all ?? []), ...(r.any ?? [])].some((p) => p.startsWith('admin:') || p === 'audit:read'));
      expect(weak.map((r) => `${r.method} ${r.path}`)).toEqual([]);
    });
  });

  describe('authentication on every route', () => {
    it('rejects a request without a token on every non-public route with 401', async () => {
      const wrong: string[] = [];
      for (const r of routes.filter((x) => !x.isPublic)) {
        const res = await send(r);
        if (res.status !== 401) wrong.push(`${r.method} ${r.path} -> ${res.status}`);
      }
      expect(wrong).toEqual([]);
    });

    it('rejects a valid token that holds no permissions on every permission-guarded route with 403', async () => {
      const [{ id }] = await ds.query(`SELECT id FROM users WHERE email = $1`, [U.asha]);
      const bare = app.get(JwtService).sign({ sub: id, email: U.asha, name: 'Asha', dept: UUID, roles: [], perms: [] });
      const wrong: string[] = [];
      for (const r of routes.filter((x) => !x.isPublic && (x.all || x.any))) {
        const res = await send(r, { Authorization: `Bearer ${bare}` });
        if (res.status !== 403) wrong.push(`${r.method} ${r.path} -> ${res.status}`);
      }
      expect(wrong).toEqual([]);
    });

    it('enforces the role matrix: every seeded user is denied exactly the routes their roles lack', async () => {
      const wrong: string[] = [];
      for (const who of ['asha', 'kiran', 'arjun', 'priya', 'admin']) {
        for (const r of routes.filter((x) => !x.isPublic && (x.all || x.any))) {
          const res = await send(r, auth(who));
          const ok = allowed(r, perms[who]);
          if (ok && [401, 403].includes(res.status) && res.body?.error?.code !== 'FORBIDDEN_RESOURCE') {
            // allowed by the guard; a 403 here must come from a resource-level rule, not the guard
            if (res.body?.error?.code === 'FORBIDDEN' && res.body?.error?.message?.includes('permission')) wrong.push(`${who} ${r.method} ${r.path} unexpectedly denied`);
          }
          if (!ok && res.status !== 403) wrong.push(`${who} ${r.method} ${r.path} -> ${res.status} (expected 403)`);
          if (res.status >= 500) wrong.push(`${who} ${r.method} ${r.path} -> ${res.status}`);
        }
      }
      expect(wrong).toEqual([]);
    }, 120_000);

    it('routes open to any signed-in user are the reviewed list (resource checks live in the services)', () => {
      const open = routes.filter((r) => !r.isPublic && !r.all && !r.any).map((r) => `${r.method} ${r.path}`);
      // eslint-disable-next-line no-console
      console.log('AUTH_ONLY', JSON.stringify(open));
      // Each of these is owner- or assignee-checked in its service; the cross-user tests below exercise them.
      expect(open).toEqual([
        'GET /api/v1/auth/me', 'GET /api/v1/categories', 'DELETE /api/v1/comments/:id', 'PATCH /api/v1/comments/:id', 'GET /api/v1/dashboard/me', 'GET /api/v1/departments',
        'DELETE /api/v1/ideas/:id', 'PATCH /api/v1/ideas/:id', 'POST /api/v1/ideas/:id/apply-suggestions', 'DELETE /api/v1/ideas/:id/links/:linkId', 'POST /api/v1/ideas/:id/send-to-review',
        'POST /api/v1/ideas/:id/submit', 'GET /api/v1/ideas/:id/suggestions', 'POST /api/v1/ideas/:id/withdraw', 'GET /api/v1/implementation/projects', 'PATCH /api/v1/implementation/projects/:id',
        'GET /api/v1/notifications', 'PATCH /api/v1/notifications/:id/read', 'POST /api/v1/notifications/read-all', 'GET /api/v1/notifications/unread-count', 'POST /api/v1/reviews/:id/decline',
        'PATCH /api/v1/similarities/:id', 'PATCH /api/v1/suggestions/:id', 'GET /api/v1/users/:id', 'PATCH /api/v1/users/:id', 'GET /api/v1/users/lookup',
      ]);
    });
  });

  describe('token integrity', () => {
    const parts = () => t.asha.split('.');
    const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
    const me = (tok: string) => api().get('/api/v1/auth/me').set('Authorization', `Bearer ${tok}`);

    it('rejects a payload edited to add permissions (signature mismatch)', async () => {
      const [h, p, s] = parts();
      const payload = JSON.parse(Buffer.from(p, 'base64url').toString());
      payload.perms = [...payload.perms, 'admin:users'];
      expect((await me(`${h}.${b64(payload)}.${s}`)).status).toBe(401);
    });

    it('rejects alg "none" and a token signed with another secret', async () => {
      const [, p] = parts();
      expect((await me(`${b64({ alg: 'none', typ: 'JWT' })}.${p}.`)).status).toBe(401);
      const h = b64({ alg: 'HS256', typ: 'JWT' });
      const sig = createHmac('sha256', 'not-the-server-secret-not-the-server-secret').update(`${h}.${p}`).digest('base64url');
      expect((await me(`${h}.${p}.${sig}`)).status).toBe(401);
    });

    it('rejects HS512 even with the right secret (algorithm pinned to HS256)', async () => {
      const [, p] = parts();
      const h = b64({ alg: 'HS512', typ: 'JWT' });
      const sig = createHmac('sha512', process.env.JWT_ACCESS_SECRET!).update(`${h}.${p}`).digest('base64url');
      expect((await me(`${h}.${p}.${sig}`)).status).toBe(401);
    });

    it('reports an expired token as AUTH_TOKEN_EXPIRED', async () => {
      const payload = app.get(JwtService).decode(t.asha) as Record<string, unknown>;
      const { exp: _e, iat: _i, ...rest } = payload;
      const expired = app.get(JwtService).sign(rest, { expiresIn: -10 });
      const res = await me(expired);
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe('AUTH_TOKEN_EXPIRED');
    });
  });

  describe('refresh tokens', () => {
    const cookieOf = (res: request.Response) => ([res.headers['set-cookie']].flat() as string[]).find((c) => c.startsWith('idealoop_rt='))!.split(';')[0];

    it('rotates on use; reusing a rotated token revokes the whole family (theft signal)', async () => {
      const first = await api().post('/api/v1/auth/login').send({ email: U.meera, password: PASSWORD }).expect(200);
      const c1 = cookieOf(first);
      const second = await api().post('/api/v1/auth/refresh').set('Cookie', c1).expect(200);
      const c2 = cookieOf(second);
      expect(c2).not.toBe(c1);
      expect((await api().post('/api/v1/auth/refresh').set('Cookie', c1)).status).toBe(401); // reuse
      expect((await api().post('/api/v1/auth/refresh').set('Cookie', c2)).status).toBe(401); // family revoked
    });

    it('sets the refresh cookie HttpOnly, SameSite=Strict and scoped to the auth path', async () => {
      const res = await api().post('/api/v1/auth/login').send({ email: U.meera, password: PASSWORD }).expect(200);
      const raw = ([res.headers['set-cookie']].flat() as string[]).find((c) => c.startsWith('idealoop_rt='))!;
      expect(raw).toMatch(/HttpOnly/i);
      expect(raw).toMatch(/SameSite=Strict/i);
      expect(raw).toMatch(/Path=\/api\/v1\/auth/i);
      expect(res.body.data.refresh).toBeUndefined();
      expect(JSON.stringify(res.body)).not.toMatch(/token_hash|refresh_token/i);
    });

    it('logout revokes the refresh token', async () => {
      const res = await api().post('/api/v1/auth/login').send({ email: U.meera, password: PASSWORD }).expect(200);
      const c = cookieOf(res);
      expect([200, 204]).toContain((await api().post('/api/v1/auth/logout').set('Cookie', c)).status);
      expect((await api().post('/api/v1/auth/refresh').set('Cookie', c)).status).toBe(401);
    });
  });

  describe('credentials never leave the server (AC-41.1)', () => {
    const STORED = 'sk-test-STORED-SENTINEL-7f3a9c';
    const ENVSECRET = 'sk-test-ENV-SENTINEL-c41d2e';

    it('no admin GET response, audit entry or provider row contains a credential value', async () => {
      process.env.PROBE_PROVIDER_KEY = ENVSECRET;
      const created = await api().post('/api/v1/admin/ai/providers').set(auth('admin'))
        .send({ key: 'probe-provider', displayName: 'Probe provider (fictional)', adapterType: 'OPENAI_COMPATIBLE', baseUrl: 'https://llm.example.invalid/v1', credentialSource: 'ENV', credentialEnvVar: 'PROBE_PROVIDER_KEY' });
      expect(created.status).toBe(201);
      const id = created.body.data.id;
      await api().patch(`/api/v1/admin/ai/providers/${id}`).set(auth('admin')).send({ credentialSource: 'ENCRYPTED_DB' }).expect(200);
      await api().put(`/api/v1/admin/ai/providers/${id}/credential`).set(auth('admin')).send({ value: STORED }).expect(204);

      const gets = routes.filter((r) => r.method === 'GET' && (r.path.startsWith('/api/v1/admin') || r.path.includes('audit')) && !r.path.includes(':'));
      const bodies: string[] = [];
      for (const r of gets) bodies.push((await api().get(r.path).set(auth('admin'))).text);
      bodies.push((await api().get(`/api/v1/admin/ai/providers/${id}`).set(auth('admin'))).text);
      const all = bodies.join('\n');
      expect(gets.length).toBeGreaterThan(10);
      expect(all).not.toContain(STORED);
      expect(all).not.toContain(ENVSECRET);
      expect(all).not.toMatch(/credential_?ciphertext/i);

      const [row] = await ds.query(`SELECT credential_ciphertext::text AS c FROM ai_providers WHERE id = $1`, [id]);
      expect(row.c).toBeTruthy();
      expect(row.c).not.toContain(STORED);
      const audit = await ds.query(`SELECT coalesce(before::text,'') || coalesce(after::text,'') AS s FROM audit_logs WHERE entity_id = $1`, [id]);
      expect(audit.map((a: { s: string }) => a.s).join('')).not.toContain(STORED);
      expect(audit.length).toBeGreaterThan(0);
      delete process.env.PROBE_PROVIDER_KEY;
    });

    it('the credential endpoint is write-only', async () => {
      const r = routes.filter((x) => x.path.endsWith('/credential')).map((x) => x.method).sort();
      expect(r).toEqual(['DELETE', 'PUT']);
    });
  });

  describe('employee views exclude technical AI detail', () => {
    let ideaId: string;
    beforeAll(async () => { ideaId = await submitIdea(app, t.asha, SAMPLES['001']); }, 60_000);

    it('the submitter sees the report without models, prompts, tokens, cost or raw output', async () => {
      const own = (await api().get(`/api/v1/ideas/${ideaId}/evaluations/current`).set(auth('asha')).expect(200)).text;
      expect(own).not.toMatch(/modelId|synthesisModelId|promptHash|inputTokens|outputTokens|estimatedCost|rawOutput|latencyMs|systemInstructions/);
      const tech = (await api().get(`/api/v1/ideas/${ideaId}/evaluations/current`).set(auth('priya')).expect(200)).text;
      expect(tech).toMatch(/synthesisModelId/); // the committee's technical view still has it
      expect(tech).toMatch(/latencyMs/);
    });

    it('the submitter cannot read the run or agent execution detail', async () => {
      const ev = (await api().get(`/api/v1/ideas/${ideaId}/evaluations/current`).set(auth('asha'))).body.data;
      const res = await api().get(`/api/v1/evaluation-runs/${ev.provenance.evaluationRunId}`).set(auth('asha'));
      if (res.status === 200) expect(res.text).not.toMatch(/inputTokens|estimatedCost|rawOutput|modelId/);
      else expect(res.status).toBe(403);
    });
  });

  describe('object-level access (IDOR)', () => {
    let draft: string; let submitted: string;
    beforeAll(async () => {
      draft = (await api().post('/api/v1/ideas').set(auth('neha')).send({ title: 'Private draft about index hygiene', description: 'A draft only its author should see before it is submitted for review.', expectedImpact: 'Less index bloat.' })).body.data.id;
      submitted = await submitIdea(app, t.neha, SAMPLES['004']);
    }, 60_000);

    it("another employee cannot read, edit, submit or withdraw someone else's draft", async () => {
      const g = await api().get(`/api/v1/ideas/${draft}`).set(auth('rohan'));
      expect({ status: g.status, body: g.status === 404 ? null : g.body }).toEqual({ status: 404, body: null });
      expect((await api().patch(`/api/v1/ideas/${draft}`).set(auth('rohan')).send({ title: 'Hijacked title for this draft', rowVersion: 0 })).status).toBe(404);
      expect((await api().delete(`/api/v1/ideas/${draft}`).set(auth('rohan'))).status).toBe(404);
      expect((await api().post(`/api/v1/ideas/${draft}/submit`).set(auth('rohan')).send({})).status).toBe(404);
      expect((await api().get(`/api/v1/ideas/${draft}/categories`).set(auth('rohan'))).status).toBe(404); // D-09
      expect((await api().get('/api/v1/ideas?scope=visible&pageSize=100').set(auth('rohan'))).body.data.map((i: { id: string }) => i.id)).not.toContain(draft);
    });

    it("another employee cannot act on someone else's submitted idea", async () => {
      // 404: the idea is not visible to another employee, so its existence is not disclosed either
      expect([403, 404]).toContain((await api().post(`/api/v1/ideas/${submitted}/withdraw`).set(auth('rohan')).send({ reason: 'Trying to withdraw an idea that is not mine.' })).status);
      expect([403, 404]).toContain((await api().post(`/api/v1/ideas/${submitted}/send-to-review`).set(auth('rohan')).send({})).status);
      expect([403, 404]).toContain((await api().post(`/api/v1/ideas/${submitted}/apply-suggestions`).set(auth('rohan')).send({})).status);
      expect([403, 404]).toContain((await api().delete(`/api/v1/ideas/${submitted}`).set(auth('rohan'))).status);
      const sugg = await api().get(`/api/v1/ideas/${submitted}/suggestions`).set(auth('rohan'));
      expect([403, 404]).toContain(sugg.status);
    });

    it("users cannot read another user's notifications or profile detail", async () => {
      const [{ id: nehaId }] = await ds.query(`SELECT id FROM users WHERE email = $1`, [U.neha]);
      expect((await api().get(`/api/v1/users/${nehaId}`).set(auth('rohan'))).status).toBe(403);
      const [n] = await ds.query(`SELECT id FROM notifications WHERE user_id = $1 LIMIT 1`, [nehaId]);
      if (n) expect([403, 404]).toContain((await api().post(`/api/v1/notifications/${n.id}/read`).set(auth('rohan')).send({})).status);
      const mine = (await api().get('/api/v1/notifications').set(auth('rohan'))).body.data;
      expect(mine.every((x: { id: string }) => x.id !== n?.id)).toBe(true);
    });

    it("cross-user changes to suggestions, similarities, comments, links, projects, reviews and profiles are refused", async () => {
      const deny = (r: request.Response, label: string) => expect({ label, status: [403, 404].includes(r.status) ? 'denied' : r.status }).toEqual({ label, status: 'denied' });
      const [sug] = await ds.query(`SELECT id FROM idea_suggestions WHERE idea_id = $1 LIMIT 1`, [submitted]);
      deny(await api().patch(`/api/v1/suggestions/${sug.id}`).set(auth('rohan')).send({ status: 'ACCEPTED' }), 'suggestion');
      const other = await submitIdea(app, t.kiran, SAMPLES['003']);
      const [sim] = await ds.query(`SELECT id FROM idea_similarities LIMIT 1`);
      if (sim) deny(await api().patch(`/api/v1/similarities/${sim.id}`).set(auth('meera')).send({ status: 'DISMISSED', reason: 'Not related to this idea at all.' }), 'similarity');
      const pub = await api().post(`/api/v1/ideas/${other}/comments`).set(auth('kiran')).send({ body: 'Author comment that only the author may edit.' }).expect(201);
      deny(await api().patch(`/api/v1/comments/${pub.body.data.id}`).set(auth('rohan')).send({ body: 'Edited by someone else entirely.' }), 'comment edit');
      deny(await api().delete(`/api/v1/comments/${pub.body.data.id}`).set(auth('rohan')), 'comment delete');
      const link = await api().post(`/api/v1/ideas/${other}/links`).set(auth('kiran')).send({ targetIdeaId: submitted, linkType: 'RELATED' });
      if (link.status === 201) deny(await api().delete(`/api/v1/ideas/${other}/links/${link.body.data.id}`).set(auth('rohan')), 'link');
      await api().post(`/api/v1/ideas/${other}/send-to-review`).set(auth('kiran')).expect(200);
      const [rev] = await ds.query(`SELECT id FROM idea_reviews WHERE idea_id = $1 LIMIT 1`, [other]);
      deny(await api().post(`/api/v1/reviews/${rev.id}/decline`).set(auth('rohan')).send({ reason: 'Declining a review that is not assigned to me.' }), 'review decline');
      const [{ id: nehaId }] = await ds.query(`SELECT id FROM users WHERE email = $1`, [U.neha]);
      deny(await api().patch(`/api/v1/users/${nehaId}`).set(auth('rohan')).send({ fullName: 'Renamed By Rohan' }), 'profile');
      const [proj] = await ds.query(`SELECT id FROM implementation_projects LIMIT 1`);
      if (proj) deny(await api().patch(`/api/v1/implementation/projects/${proj.id}`).set(auth('rohan')).send({ health: 'AT_RISK' }), 'project');
      const look = (await api().get('/api/v1/users/lookup?q=neha').set(auth('rohan')).expect(200)).text;
      expect(look).not.toMatch(/password|email|roles|permissions|locked/i);
    }, 60_000);

    it('a reviewer-only comment is invisible to the submitter', async () => {
      await api().post(`/api/v1/ideas/${submitted}/comments`).set(auth('priya')).send({ body: 'Internal note: check the rollback plan first.', visibility: 'REVIEWERS_ONLY' }).expect(201);
      const own = (await api().get(`/api/v1/ideas/${submitted}/comments`).set(auth('neha')).expect(200)).text;
      expect(own).not.toContain('Internal note');
    });
  });

  describe('input handling', () => {
    it('rejects unknown fields instead of mass-assigning them', async () => {
      const r = await api().post('/api/v1/ideas').set(auth('rohan')).send({ title: 'Mass assignment probe idea', description: 'Trying to set server-owned fields on create.', status: 'APPROVED', submitterId: UUID });
      expect(r.status).toBe(400);
    });

    it('rejects a sort field outside the allow-list and treats search text as data', async () => {
      expect((await api().get('/api/v1/ideas?sort=password_hash').set(auth('priya'))).status).toBe(400);
      expect((await api().get('/api/v1/ideas?sort=title;DROP TABLE ideas').set(auth('priya'))).status).toBe(400);
      const inj = await api().get(`/api/v1/ideas?q=${encodeURIComponent("' OR 1=1 --")}`).set(auth('priya'));
      expect(inj.status).toBe(200);
      expect(inj.body.data).toEqual([]);
      const [{ n }] = await ds.query(`SELECT count(*)::int AS n FROM ideas`);
      expect(n).toBeGreaterThan(0);
    });

    it('rejects malformed ids with 400 rather than reaching the database', async () => {
      expect((await api().get("/api/v1/ideas/1' OR '1'='1/comments").set(auth('priya'))).status).toBe(400);
    });

    it('error responses do not leak stack traces or SQL', async () => {
      const r = await api().get('/api/v1/ideas?sort=nonexistent').set(auth('priya'));
      expect(r.text).not.toMatch(/at \w+ \(|SELECT |node_modules|QueryFailedError/);
    });
  });

  describe('rate limiting', () => {
    afterAll(() => { process.env.THROTTLE_DISABLED = 'true'; });
    it('locks the account after 5 failures and limits login attempts to 10 per minute per client', async () => {
      process.env.THROTTLE_DISABLED = 'false';
      const codes: number[] = [];
      for (let i = 0; i < 12; i++) codes.push((await api().post('/api/v1/auth/login').send({ email: U.meera, password: 'wrong-password-123' })).status);
      expect(codes).toEqual([401, 401, 401, 401, 401, 423, 423, 423, 423, 423, 429, 429]);
      // the right password is refused while locked
      process.env.THROTTLE_DISABLED = 'true';
      expect((await api().post('/api/v1/auth/login').send({ email: U.meera, password: PASSWORD })).status).toBe(423);
    });
  });
});
