import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PASSWORD, U, createApp, login, resetDatabase } from './harness';

describe('Auth, RBAC and idea basics (API)', () => {
  let app: INestApplication;
  let http: ReturnType<typeof request>;
  beforeAll(async () => {
    await resetDatabase();
    app = await createApp();
    http = request(app.getHttpServer());
  });
  afterAll(async () => app?.close());

  describe('auth', () => {
    it('logs in and returns the envelope with roles and permissions (AC-01.1)', async () => {
      const res = await http.post('/api/v1/auth/login').send({ email: U.neha, password: PASSWORD }).expect(200);
      expect(res.body.success).toBe(true);
      expect(res.body.requestId).toBeTruthy();
      expect(res.body.data.user.roles).toEqual(['EMPLOYEE']);
      expect(res.body.data.user.permissions).toContain('ideas:create');
      expect(res.headers['set-cookie'][0]).toMatch(/idealoop_rt=.*HttpOnly/);
    });

    it('returns the same error for unknown email and wrong password', async () => {
      const a = await http.post('/api/v1/auth/login').send({ email: 'nobody@northwind.demo', password: 'x' }).expect(401);
      const b = await http.post('/api/v1/auth/login').send({ email: U.neha, password: 'wrong-password-1' }).expect(401);
      expect(a.body.error).toEqual(b.body.error);
      expect(a.body.error.code).toBe('AUTH_INVALID_CREDENTIALS');
    });

    it('locks the account after 5 failed attempts (AC-01.2)', async () => {
      for (let i = 0; i < 5; i++) await http.post('/api/v1/auth/login').send({ email: U.meera, password: 'wrong-password-1' });
      const res = await http.post('/api/v1/auth/login').send({ email: U.meera, password: PASSWORD }).expect(423);
      expect(res.body.error.code).toBe('AUTH_ACCOUNT_LOCKED');
    });

    it('rotates refresh tokens and revokes the family on reuse', async () => {
      const first = await http.post('/api/v1/auth/login').send({ email: U.rohan, password: PASSWORD }).expect(200);
      const cookie1 = first.headers['set-cookie'][0].split(';')[0];
      const second = await http.post('/api/v1/auth/refresh').set('Cookie', cookie1).expect(200);
      const cookie2 = second.headers['set-cookie'][0].split(';')[0];
      expect(cookie2).not.toEqual(cookie1);
      await http.post('/api/v1/auth/refresh').set('Cookie', cookie1).expect(401); // reuse
      await http.post('/api/v1/auth/refresh').set('Cookie', cookie2).expect(401); // family revoked
    });

    it('rejects requests without a token and with a forged token', async () => {
      await http.get('/api/v1/auth/me').expect(401);
      await http.get('/api/v1/auth/me').set('Authorization', 'Bearer abc.def.ghi').expect(401);
    });

    it('lists demo accounts without passwords in demo mode (AC-03.1)', async () => {
      const res = await http.get('/api/v1/auth/demo-accounts').expect(200);
      expect(res.body.data.length).toBe(14);
      expect(JSON.stringify(res.body)).not.toMatch(/password|argon/i);
    });
  });

  describe('RBAC (backend enforced)', () => {
    it('forbids non-admins from listing users and allows admins (AC-04.1)', async () => {
      const emp = await login(app, U.asha);
      await http.get('/api/v1/users').set('Authorization', `Bearer ${emp}`).expect(403);
      const adm = await login(app, U.admin);
      const res = await http.get('/api/v1/users?pageSize=5').set('Authorization', `Bearer ${adm}`).expect(200);
      expect(res.body.meta.total).toBe(14);
      expect(res.body.data).toHaveLength(5);
    });

    it('never removes the last admin (AC-04.2)', async () => {
      const adm = await login(app, U.admin);
      const me = (await http.get('/api/v1/auth/me').set('Authorization', `Bearer ${adm}`)).body.data;
      const res = await http.put(`/api/v1/users/${me.id}/roles`).set('Authorization', `Bearer ${adm}`).send({ roles: [] }).expect(422);
      expect(res.body.error.code).toBe('CANNOT_REMOVE_OWN_ADMIN');
    });

    it('rejects unknown fields (whitelist validation)', async () => {
      const t = await login(app, U.asha);
      const res = await http.post('/api/v1/ideas').set('Authorization', `Bearer ${t}`).send({ title: 'Valid title here', isAdmin: true }).expect(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });
  });

  describe('ideas', () => {
    let neha: string;
    let ideaId: string;
    beforeAll(async () => {
      neha = await login(app, U.neha);
    });

    it('creates a private draft (AC-05.1)', async () => {
      const res = await http.post('/api/v1/ideas').set('Authorization', `Bearer ${neha}`).send({ title: 'Draft idea for testing' }).expect(201);
      ideaId = res.body.data.id;
      expect(res.body.data.status).toBe('DRAFT');
      expect(res.body.data.referenceCode).toMatch(/^IDEA-\d{3,}$/);
      expect(res.body.data.allowedActions).toEqual(expect.arrayContaining(['edit', 'submit', 'delete']));
      const admin = await login(app, U.admin);
      await http.get(`/api/v1/ideas/${ideaId}`).set('Authorization', `Bearer ${admin}`).expect(404);
      const other = await login(app, U.asha);
      await http.get(`/api/v1/ideas/${ideaId}`).set('Authorization', `Bearer ${other}`).expect(404);
    });

    it('refuses to submit an incomplete idea (AC-05.2)', async () => {
      const res = await http.post(`/api/v1/ideas/${ideaId}/submit`).set('Authorization', `Bearer ${neha}`).send({}).expect(422);
      expect(res.body.error.code).toBe('IDEA_INCOMPLETE');
      expect(res.body.error.details.map((d: { field: string }) => d.field)).toEqual(['expectedImpact', 'description']);
    });

    it('detects stale edits with rowVersion (BR-S07)', async () => {
      const cur = (await http.get(`/api/v1/ideas/${ideaId}`).set('Authorization', `Bearer ${neha}`)).body.data;
      const body = { rowVersion: cur.rowVersion, description: 'Scan SQL migration scripts in pull requests to flag risky changes.', expectedImpact: 'Faster reviews.' };
      await http.patch(`/api/v1/ideas/${ideaId}`).set('Authorization', `Bearer ${neha}`).send(body).expect(200);
      const stale = await http.patch(`/api/v1/ideas/${ideaId}`).set('Authorization', `Bearer ${neha}`).send(body).expect(409);
      expect(stale.body.error.code).toBe('CONCURRENT_MODIFICATION');
    });

    it('submits (202), snapshots version 1 and rejects an invalid transition (FA-4)', async () => {
      const res = await http.post(`/api/v1/ideas/${ideaId}/submit`).set('Authorization', `Bearer ${neha}`).send({}).expect(202);
      expect(res.body.data.idea.currentVersion).toBe(1);
      expect(res.body.data.aiJob.statusUrl).toContain('/ai-status');
      const versions = await http.get(`/api/v1/ideas/${ideaId}/versions`).set('Authorization', `Bearer ${neha}`).expect(200);
      expect(versions.body.data).toHaveLength(1);
      const del = await http.delete(`/api/v1/ideas/${ideaId}`).set('Authorization', `Bearer ${neha}`).expect(409);
      expect(del.body.error.code).toBe('IDEA_NOT_DRAFT');
    });

    it('records the status history with actor (AC-08.2)', async () => {
      const res = await http.get(`/api/v1/ideas/${ideaId}/history`).set('Authorization', `Bearer ${neha}`).expect(200);
      expect(res.body.data.map((h: { toStatus: string }) => h.toStatus)).toEqual(expect.arrayContaining(['DRAFT', 'SUBMITTED']));
    });

    it('lets the committee see submitted ideas but not drafts', async () => {
      const priya = await login(app, U.priya);
      await http.get(`/api/v1/ideas/${ideaId}`).set('Authorization', `Bearer ${priya}`).expect(200);
      const list = await http.get('/api/v1/ideas?status=DRAFT').set('Authorization', `Bearer ${priya}`).expect(200);
      expect(list.body.data).toHaveLength(0);
    });
  });
});
