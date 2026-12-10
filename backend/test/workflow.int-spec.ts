import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { ReviewsService } from '../src/modules/reviews/reviews.service';
import { SAMPLES, U, createApp, login, resetDatabase, submitIdea } from './harness';

/**
 * End-to-end lifecycle on fictional sample data: review (blind, revision, decline), committee decision with
 * separation of duties, implementation, impact, comments, notifications and analytics.
 */
describe('Review → decision → implementation → impact', () => {
  let app: INestApplication;
  const t: Record<string, string> = {};
  const ids: Record<string, string> = {};
  const auth = (k: string) => ({ Authorization: `Bearer ${t[k]}` });
  const api = () => request(app.getHttpServer());

  const status = async (ideaId: string, who = 'admin') => (await api().get(`/api/v1/ideas/${ideaId}`).set(auth(who)).expect(200)).body.data.status as string;
  const reviewsFull = async (ideaId: string) => (await api().get(`/api/v1/ideas/${ideaId}/reviews`).set(auth('admin')).expect(200)).body.data.items as { id: string; status: string; ideaVersion: number; reviewer: { id: string; fullName: string } }[];
  const openReview = async (ideaId: string) => (await reviewsFull(ideaId)).find((r) => ['ASSIGNED', 'IN_PROGRESS'].includes(r.status))!;
  const tokenFor = (fullName: string) => ({ 'Arjun Patel': 'arjun', 'Sana Qureshi': 'sana', 'Dev Malhotra': 'devm' })[fullName]!;

  beforeAll(async () => {
    const userIds = await resetDatabase();
    app = await createApp();
    for (const [k, email] of Object.entries(U)) t[k] = await login(app, email);
    Object.assign(ids, { kiran: userIds[U.kiran], rahul: userIds[U.rahul], asha: userIds[U.asha], sana: userIds[U.sana], arjun: userIds[U.arjun], devm: userIds[U.devm] });
    ids.idea1 = await submitIdea(app, t.asha, SAMPLES['001']);
    expect(await status(ids.idea1)).toBe('AI_EVALUATED');
  }, 180_000);
  afterAll(() => app.close());

  describe('review stage', () => {
    let first: { id: string; reviewer: { id: string; fullName: string } };
    let secondToken: string;

    it('auto-assigns a reviewer when the owner sends the idea to review', async () => {
      await api().post(`/api/v1/ideas/${ids.idea1}/send-to-review`).set(auth('asha')).expect(200);
      expect(await status(ids.idea1)).toBe('UNDER_REVIEW');
      first = await openReview(ids.idea1);
      expect(first.reviewer.id).not.toBe(ids.asha);
      const queue = (await api().get('/api/v1/reviews/queue').set(auth(tokenFor(first.reviewer.fullName))).expect(200)).body.data;
      expect(queue.some((r: { idea: { id: string } }) => r.idea.id === ids.idea1)).toBe(true);
      await api().get('/api/v1/reviews/queue').set(auth('asha')).expect(403);
    });

    it('keeps other people out of a review', async () => {
      const other = ['arjun', 'sana', 'devm'].find((k) => k !== tokenFor(first.reviewer.fullName))!;
      await api().patch(`/api/v1/reviews/${first.id}`).set(auth(other)).send({ feedback: 'Not mine to write.' }).expect(404);
      await api().get(`/api/v1/ideas/${ids.idea1}/reviews`).set(auth('neha')).expect(404); // cannot see the idea at all
    });

    it('lets the committee add a reviewer and rejects the submitter as reviewer', async () => {
      const second = ['arjun', 'sana', 'devm'].find((k) => k !== tokenFor(first.reviewer.fullName))!;
      secondToken = second;
      await api().post(`/api/v1/ideas/${ids.idea1}/reviews/assign`).set(auth('priya')).send({ reviewerIds: [ids.asha] }).expect(400); // not a reviewer
      await api().post(`/api/v1/ideas/${ids.idea1}/reviews/assign`).set(auth('priya')).send({ reviewerIds: [ids[second]] }).expect(201);
      await api().post(`/api/v1/ideas/${ids.idea1}/reviews/assign`).set(auth('priya')).send({ reviewerIds: [ids[second]] }).expect(409);
    });

    it('requires revision requests with NEEDS_REVISION and waits for every assigned review (AC-24.1)', async () => {
      const tk = tokenFor(first.reviewer.fullName);
      await api().patch(`/api/v1/reviews/${first.id}`).set(auth(tk)).send({ recommendation: 'NEEDS_REVISION', feedback: 'Draft thoughts so far.' }).expect(200);
      await api().post(`/api/v1/reviews/${first.id}/submit`).set(auth(tk)).send({ recommendation: 'NEEDS_REVISION', feedback: 'Strong problem, but define what idle means.' }).expect(400);
      const r = (await api().post(`/api/v1/reviews/${first.id}/submit`).set(auth(tk))
        .send({ recommendation: 'NEEDS_REVISION', feedback: 'Strong problem, but define what idle means and how it avoids releasing mid-run.', revisionRequests: ['Define the idle detection signal'], criterionRatings: [{ code: 'FEASIBILITY', rating: 3 }], committeeNote: 'Coordinate with the staging lock idea.' })
        .expect(200)).body.data;
      expect(r.transitioned).toBeNull();
      await api().post(`/api/v1/reviews/${first.id}/submit`).set(auth(tk)).send({ recommendation: 'APPROVE', feedback: 'Changing my mind after submitting is not allowed.' }).expect(409);
    });

    it('hides other reviews until the reviewer submits (blind review) (AC-22.2)', async () => {
      const mine = (await api().get(`/api/v1/ideas/${ids.idea1}/reviews`).set(auth(secondToken)).expect(200)).body.data;
      expect(mine.visibility).toBe('BLIND');
      expect(mine.hiddenCount).toBe(1);
      expect(mine.items.every((r: { reviewer: { id: string } }) => r.reviewer.id === ids[secondToken])).toBe(true);
    });

    it('moves to NEEDS_REVISION after the last review and collates the requests for the owner', async () => {
      const second = await openReview(ids.idea1);
      const r = (await api().post(`/api/v1/reviews/${second.id}/submit`).set(auth(secondToken)).send({ recommendation: 'APPROVE', feedback: 'Clear value for the QA squads and a small first step.' }).expect(200)).body.data;
      expect(r.transitioned).toBe('NEEDS_REVISION');
      const after = (await api().get(`/api/v1/ideas/${ids.idea1}/reviews`).set(auth(secondToken))).body.data;
      expect(after.visibility).toBe('REVIEWER');
      expect(after.items.find((x: { reviewer: { id: string } }) => x.reviewer.id !== ids[secondToken]).committeeNote).toBeUndefined();
      const owner = (await api().get(`/api/v1/ideas/${ids.idea1}/reviews`).set(auth('asha'))).body.data;
      expect(owner.visibility).toBe('OWNER');
      expect(owner.items).toHaveLength(2);
      expect(JSON.stringify(owner.items)).not.toContain('Coordinate with the staging lock idea');
      const comments = (await api().get(`/api/v1/ideas/${ids.idea1}/comments`).set(auth('asha'))).body.data;
      expect(comments.some((c: { commentType: string; body: string }) => c.commentType === 'SYSTEM' && c.body.includes('Define the idle detection signal'))).toBe(true);
      const notes = (await api().get('/api/v1/notifications?unreadOnly=true').set(auth('asha'))).body.data;
      expect(notes.some((n: { type: string }) => n.type === 'REVISION_REQUESTED')).toBe(true);
    });

    it('re-reviews the new version and moves to committee review', async () => {
      const idea = (await api().get(`/api/v1/ideas/${ids.idea1}`).set(auth('asha'))).body.data;
      await api().patch(`/api/v1/ideas/${ids.idea1}`).set(auth('asha'))
        .send({ rowVersion: idea.rowVersion, description: `${SAMPLES['001'].description} A server counts as idle when no test job has reported for 30 minutes.` }).expect(200);
      await api().post(`/api/v1/ideas/${ids.idea1}/submit`).set(auth('asha')).send({ changeSummary: 'Defined idle detection.' }).expect(202);
      expect(await status(ids.idea1)).toBe('AI_EVALUATED');
      await api().post(`/api/v1/ideas/${ids.idea1}/send-to-review`).set(auth('asha')).expect(200);
      const r = await openReview(ids.idea1);
      expect(r.ideaVersion).toBe(2);
      const res = (await api().post(`/api/v1/reviews/${r.id}/submit`).set(auth(tokenFor(r.reviewer.fullName))).send({ recommendation: 'APPROVE', feedback: 'The idle definition answers my concern. Ready for the committee.' }).expect(200)).body.data;
      expect(res.transitioned).toBe('COMMITTEE_REVIEW');
    });

    it('sends one due-date reminder per review', async () => {
      const ideaId = await submitIdea(app, t.neha, SAMPLES['004']);
      await api().post(`/api/v1/ideas/${ideaId}/send-to-review`).set(auth('neha')).expect(200);
      const ds = app.get(DataSource);
      await ds.query(`UPDATE idea_reviews SET due_at = now() + interval '2 hours' WHERE idea_id = $1`, [ideaId]);
      const svc = app.get(ReviewsService);
      await svc.sendDueReminders();
      await svc.sendDueReminders();
      const [{ n }] = await ds.query(`SELECT count(*)::int AS n FROM notifications WHERE type = 'REVIEW_DUE_SOON' AND entity_type = 'review'`);
      expect(n).toBe(1);
      ids.idea4 = ideaId;
    });

    it('reassigns automatically when a reviewer declines', async () => {
      const r = await openReview(ids.idea4);
      const tk = tokenFor(r.reviewer.fullName);
      await api().post(`/api/v1/reviews/${r.id}/decline`).set(auth(tk)).send({ reason: 'short' }).expect(400);
      const d = (await api().post(`/api/v1/reviews/${r.id}/decline`).set(auth(tk)).send({ reason: 'Conflict of interest: I proposed a competing tool.' }).expect(200)).body.data;
      expect(d.reassignedTo).toBe(1);
      const next = await openReview(ids.idea4);
      expect(next.reviewer.id).not.toBe(r.reviewer.id);
    });
  });

  describe('committee decision', () => {
    it('lists the idea in the committee queue with AI context but no suggested decision (AC-27.1)', async () => {
      const q = (await api().get('/api/v1/committee/queue').set(auth('priya')).expect(200)).body.data;
      const item = q.awaitingDecision.find((i: { id: string }) => i.id === ids.idea1);
      expect(item.reviewerRecommendations.APPROVE).toBe(1);
      expect(item).toHaveProperty('aiScore');
      expect(JSON.stringify(item)).not.toMatch(/suggestedDecision|preselect/i);
      await api().get('/api/v1/committee/queue').set(auth('admin')).expect(403);
    });

    it('keeps decisions with the committee (admins cannot decide) (AC-28.2)', async () => {
      await api().post(`/api/v1/ideas/${ids.idea1}/decision`).set(auth('admin')).send({ decision: 'APPROVED', rationale: 'Admins must not be able to decide on ideas.' }).expect(403);
    });

    it('validates the decision form (AC-28.1)', async () => {
      await api().post(`/api/v1/ideas/${ids.idea1}/decision`).set(auth('priya')).send({ decision: 'PARKED', rationale: 'Good idea but no capacity this quarter.' }).expect(400);
      await api().post(`/api/v1/ideas/${ids.idea1}/decision`).set(auth('priya')).send({ decision: 'APPROVED', rationale: 'Too short' }).expect(400);
      await api().post(`/api/v1/ideas/${ids.idea1}/decision`).set(auth('priya')).send({ decision: 'APPROVED', rationale: 'High impact for four squads at low cost.', implementationOwnerId: ids.asha }).expect(400);
    });

    it('records an approval with rationale, a decision note and notifications', async () => {
      const r = (await api().post(`/api/v1/ideas/${ids.idea1}/decision`).set(auth('priya'))
        .send({ decision: 'APPROVED', rationale: 'High impact for four QA squads; approve as a six-week MVP.', conditions: 'MVP limited to staging pool A.', voteSummary: { for: 3, against: 0, abstain: 0 }, implementationOwnerId: ids.kiran })
        .expect(200)).body.data;
      expect(r.decisions[0].decision).toBe('APPROVED');
      expect(await status(ids.idea1)).toBe('APPROVED');
      const comments = (await api().get(`/api/v1/ideas/${ids.idea1}/comments`).set(auth('asha'))).body.data;
      expect(comments.some((c: { commentType: string }) => c.commentType === 'DECISION_NOTE')).toBe(true);
      const notes = (await api().get('/api/v1/notifications').set(auth('kiran'))).body.data;
      expect(notes.some((n: { type: string }) => n.type === 'DECISION_MADE')).toBe(true);
      await api().post(`/api/v1/ideas/${ids.idea1}/decision`).set(auth('farhan')).send({ decision: 'REJECTED', rationale: 'A second decision must not be possible.' }).expect(409);
    });

    it('stops committee members deciding on their own ideas (AC-28.2)', async () => {
      const own = await submitIdea(app, t.priya, SAMPLES['007']);
      await api().post(`/api/v1/ideas/${own}/send-to-review`).set(auth('priya')).expect(200);
      const r = await openReview(own);
      await api().post(`/api/v1/reviews/${r.id}/submit`).set(auth(tokenFor(r.reviewer.fullName))).send({ recommendation: 'PARK', feedback: 'Valuable but depends on the data platform roadmap.' }).expect(200);
      const self = await api().post(`/api/v1/ideas/${own}/decision`).set(auth('priya')).send({ decision: 'APPROVED', rationale: 'Approving my own idea should be blocked.' }).expect(422);
      expect(self.body.error.code).toBe('SELF_REVIEW_NOT_ALLOWED');
      const tomorrow = new Date(Date.now() + 86_400_000 * 30).toISOString().slice(0, 10);
      await api().post(`/api/v1/ideas/${own}/decision`).set(auth('farhan')).send({ decision: 'PARKED', rationale: 'Revisit when the data platform migration lands.', revisitOn: tomorrow }).expect(200);
      expect(await status(own)).toBe('PARKED');
      await api().post(`/api/v1/ideas/${own}/reopen`).set(auth('farhan')).send({ reason: 'The data platform migration finished early.' }).expect(200);
      expect(await status(own)).toBe('COMMITTEE_REVIEW');
    });
  });

  describe('implementation and impact', () => {
    let projectId: string;
    let metricId: string;
    let milestones: { id: string; title: string; weight: number }[];

    it('creates a project only with implementation:assign and valid metrics (AC-30.1)', async () => {
      const body = {
        title: 'Staging booking MVP', objective: 'Stop staging collisions for QA squads.', startDate: new Date().toISOString().slice(0, 10), targetEndDate: new Date(Date.now() + 60 * 86_400_000).toISOString().slice(0, 10),
        milestones: [{ title: 'Idle signal spike', weight: 1 }, { title: 'Bot pilot with two squads', weight: 3 }],
        metrics: [{ name: 'QA hours blocked per week', metricType: 'TIME_SAVED', unit: 'hours/week', direction: 'DECREASE', aggregation: 'LATEST', baselineValue: 5, plannedValue: 1, measurementMethod: 'Booking bot logs' }],
      };
      await api().post(`/api/v1/ideas/${ids.idea1}/implementation`).set(auth('kiran')).send(body).expect(403);
      // only an APPROVED idea can get a project (AC-30.1)
      const notApproved = await submitIdea(app, t.rohan, SAMPLES['002']);
      const r = await api().post(`/api/v1/ideas/${notApproved}/implementation`).set(auth('priya')).send(body);
      expect([409, 422]).toContain(r.status);
      expect(await status(notApproved)).toBe('AI_EVALUATED');
      await api().post(`/api/v1/ideas/${ids.idea1}/implementation`).set(auth('priya')).send({ ...body, metrics: [{ ...body.metrics[0], baselineValue: undefined }] }).expect(400);
      await api().post(`/api/v1/ideas/${ids.idea1}/implementation`).set(auth('priya')).send({ ...body, metrics: [{ ...body.metrics[0], plannedValue: 9 }] }).expect(400);
      const p = (await api().post(`/api/v1/ideas/${ids.idea1}/implementation`).set(auth('priya')).send(body).expect(201)).body.data;
      projectId = p.id;
      metricId = p.metrics[0].id;
      milestones = p.milestones;
      expect(p.status).toBe('ACTIVE');
      expect(p.owner.id).toBe(ids.kiran); // taken from the approval
      expect(await status(ids.idea1)).toBe('IN_IMPLEMENTATION');
      await api().post(`/api/v1/ideas/${ids.idea1}/implementation`).set(auth('priya')).send(body).expect(409);
    });

    it('lets only the owner manage milestones and recomputes weighted progress (AC-31.1)', async () => {
      await api().patch(`/api/v1/implementation/milestones/${milestones[0].id}`).set(auth('admin')).send({ status: 'DONE' }).expect(403);
      await api().patch(`/api/v1/implementation/milestones/${milestones[0].id}`).set(auth('priya')).send({ status: 'DONE' }).expect(403);
      const p = (await api().patch(`/api/v1/implementation/milestones/${milestones[0].id}`).set(auth('kiran')).send({ status: 'DONE' }).expect(200)).body.data;
      expect(p.progressPct).toBe(25);
      expect(p.updates.some((u: { updateType: string }) => u.updateType === 'MILESTONE')).toBe(true);
      const c = await api().post(`/api/v1/implementation/projects/${projectId}/complete`).set(auth('kiran')).expect(422);
      expect(c.body.error.code).toBe('MILESTONES_INCOMPLETE');
      await api().delete(`/api/v1/implementation/milestones/${milestones[0].id}`).set(auth('kiran')).expect(409);
    });

    it('records measurements and computes attainment without storing it (AC-33.2)', async () => {
      const future = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10);
      await api().post(`/api/v1/impact/metrics/${metricId}/measurements`).set(auth('kiran')).send({ measuredOn: future, actualValue: 2 }).expect(400);
      const todayStr = new Date().toISOString().slice(0, 10);
      await api().post(`/api/v1/impact/metrics/${metricId}/measurements`).set(auth('kiran')).send({ measuredOn: todayStr, actualValue: 2.5, notes: 'Pilot squads only' }).expect(201);
      await api().post(`/api/v1/impact/metrics/${metricId}/measurements`).set(auth('kiran')).send({ measuredOn: todayStr, actualValue: 2 }).expect(409);
      const metrics = (await api().get(`/api/v1/implementation/projects/${projectId}/metrics`).set(auth('asha')).expect(200)).body.data;
      expect(metrics[0].realisedValue).toBe(2.5);
      expect(metrics[0].attainmentPct).toBe(62.5);
    });

    it('audits planned-value changes and requires a reason', async () => {
      await api().patch(`/api/v1/impact/metrics/${metricId}`).set(auth('kiran')).send({ plannedValue: 2 }).expect(400);
      await api().patch(`/api/v1/impact/metrics/${metricId}`).set(auth('kiran')).send({ plannedValue: 2, changeReason: 'Pilot showed 1 hour/week is unrealistic in quarter one.' }).expect(200);
      const ds = app.get(DataSource);
      const [log] = await ds.query(`SELECT before, after FROM audit_logs WHERE action = 'IMPACT_METRIC_PLAN_CHANGED' AND entity_id = $1`, [metricId]);
      expect(log.before.plannedValue).toBe(1);
    });

    it('completes the project and the idea (AC-31.2)', async () => {
      await api().patch(`/api/v1/implementation/milestones/${milestones[1].id}`).set(auth('kiran')).send({ status: 'DONE' }).expect(200);
      const p = (await api().post(`/api/v1/implementation/projects/${projectId}/complete`).set(auth('kiran')).expect(200)).body.data;
      expect(p.status).toBe('COMPLETED');
      expect(p.progressPct).toBe(100);
      expect(await status(ids.idea1)).toBe('COMPLETED');
    });

    it('cancels a project back to APPROVED (T17) and allows a new one (AC-30.3)', async () => {
      const ideaId = ids.idea4;
      const r = await openReview(ideaId);
      await api().post(`/api/v1/reviews/${r.id}/submit`).set(auth(tokenFor(r.reviewer.fullName))).send({ recommendation: 'APPROVE', feedback: 'Low risk, clear value for the DBA team.' }).expect(200);
      await api().post(`/api/v1/ideas/${ideaId}/decision`).set(auth('farhan')).send({ decision: 'APPROVED', rationale: 'Reduces production hotfixes; start with read-only checks.' }).expect(200);
      const body = { ownerId: ids.rahul, title: 'Migration reviewer pilot', startDate: new Date().toISOString().slice(0, 10), targetEndDate: new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10) };
      const p = (await api().post(`/api/v1/ideas/${ideaId}/implementation`).set(auth('farhan')).send(body).expect(201)).body.data;
      expect(p.status).toBe('PLANNED'); // no milestones or metrics yet (BR-P03)
      await api().patch(`/api/v1/implementation/projects/${p.id}`).set(auth('rahul')).send({ status: 'ACTIVE' }).expect(422);
      await api().post(`/api/v1/implementation/projects/${p.id}/cancel`).set(auth('rahul')).send({ reason: 'Owner cannot cancel; only assigners can.' }).expect(403);
      await api().post(`/api/v1/implementation/projects/${p.id}/cancel`).set(auth('farhan')).send({ reason: 'Tooling vendor change; re-plan with the new CI system.' }).expect(200);
      expect(await status(ideaId)).toBe('APPROVED');
      await api().post(`/api/v1/ideas/${ideaId}/implementation`).set(auth('farhan')).send(body).expect(201);
    });
  });

  describe('comments', () => {
    let reviewerComment: string;

    it('accepts mentions only of people who can see the idea (AC-23.1)', async () => {
      const r = (await api().post(`/api/v1/ideas/${ids.idea1}/comments`).set(auth('asha'))
        .send({ body: `Thanks @[Kiran Rao](${ids.kiran}) and @[Rahul Joshi](${ids.rahul})!` }).expect(201)).body.data;
      expect(r.mentions).toEqual([ids.kiran]);
      expect(r.droppedMentions).toEqual([ids.rahul]);
      const notes = (await api().get('/api/v1/notifications').set(auth('kiran'))).body.data;
      expect(notes.some((n: { type: string }) => n.type === 'MENTION')).toBe(true);
    });

    it('keeps reviewers-only comments away from employees (AC-23.2)', async () => {
      await api().post(`/api/v1/ideas/${ids.idea1}/comments`).set(auth('asha')).send({ body: 'Secret', visibility: 'REVIEWERS_ONLY' }).expect(403);
      reviewerComment = (await api().post(`/api/v1/ideas/${ids.idea1}/comments`).set(auth('priya')).send({ body: 'Check the vendor contract before scaling.', visibility: 'REVIEWERS_ONLY' }).expect(201)).body.data.id;
      const seen = (await api().get(`/api/v1/ideas/${ids.idea1}/comments`).set(auth('asha'))).body.data;
      expect(seen.some((c: { id: string }) => c.id === reviewerComment)).toBe(false);
      const committee = (await api().get(`/api/v1/ideas/${ids.idea1}/comments`).set(auth('farhan'))).body.data;
      expect(committee.some((c: { id: string }) => c.id === reviewerComment)).toBe(true);
    });

    it('allows one reply level, author edits and soft delete (AC-23.1)', async () => {
      const top = (await api().post(`/api/v1/ideas/${ids.idea1}/comments`).set(auth('asha')).send({ body: 'Pilot starts next week.' }).expect(201)).body.data.id;
      const reply = (await api().post(`/api/v1/ideas/${ids.idea1}/comments`).set(auth('kiran')).send({ body: 'Great, I will join.', parentId: top }).expect(201)).body.data.id;
      await api().post(`/api/v1/ideas/${ids.idea1}/comments`).set(auth('asha')).send({ body: 'Nested reply', parentId: reply }).expect(400);
      await api().post(`/api/v1/ideas/${ids.idea1}/comments`).set(auth('asha')).send({ body: 'Public reply', parentId: reviewerComment }).expect(400);
      await api().patch(`/api/v1/comments/${top}`).set(auth('kiran')).send({ body: 'Edited by someone else' }).expect(403);
      expect((await api().patch(`/api/v1/comments/${top}`).set(auth('asha')).send({ body: 'Pilot starts on Monday.' }).expect(200)).body.data.isEdited).toBe(true);
      await api().delete(`/api/v1/comments/${top}`).set(auth('asha')).expect(204);
      const list = (await api().get(`/api/v1/ideas/${ids.idea1}/comments`).set(auth('asha'))).body.data;
      const removed = list.find((c: { id: string }) => c.id === top);
      expect(removed.body).toBeNull();
      expect(removed.replies).toHaveLength(1);
      const note = list.find((c: { commentType: string }) => c.commentType === 'DECISION_NOTE');
      await api().patch(`/api/v1/comments/${note.id}`).set(auth('priya')).send({ body: 'Rewrite history' }).expect(403);
    });
  });

  describe('notifications, dashboard and analytics', () => {
    it('scopes notifications to their owner', async () => {
      const mine = (await api().get('/api/v1/notifications').set(auth('asha'))).body.data;
      const before = (await api().get('/api/v1/notifications/unread-count').set(auth('asha'))).body.data.count;
      expect(before).toBeGreaterThan(0);
      await api().patch(`/api/v1/notifications/${mine[0].id}/read`).set(auth('kiran')).expect(404);
      await api().patch(`/api/v1/notifications/${mine[0].id}/read`).set(auth('asha')).expect(200);
      await api().post('/api/v1/notifications/read-all').set(auth('asha')).expect(200);
      expect((await api().get('/api/v1/notifications/unread-count').set(auth('asha'))).body.data.count).toBe(0);
    });

    it('builds a role-aware personal dashboard', async () => {
      const d = (await api().get('/api/v1/dashboard/me').set(auth('asha')).expect(200)).body.data;
      expect(d.myIdeasByStatus.some((s: { status: string }) => s.status === 'COMPLETED')).toBe(true);
      const r = (await api().get('/api/v1/dashboard/me').set(auth('priya')).expect(200)).body.data;
      expect(r.pendingActions.some((a: { kind: string }) => a.kind === 'DECISIONS')).toBe(true);
    });

    it('reports analytics with definitions, demo flag and planned vs realised impact', async () => {
      const s = (await api().get('/api/v1/analytics/summary').set(auth('priya')).expect(200)).body;
      expect(s.data.approvalRate).toBe(100); // two approved/completed, none rejected or parked among decided
      expect(s.meta.includesDemoData).toBe(false);
      expect(s.meta.generatedAt).toBeTruthy();
      await api().get('/api/v1/analytics/summary').set(auth('asha')).expect(403);
      const impact = (await api().get('/api/v1/analytics/impact').set(auth('priya')).expect(200)).body.data;
      expect(impact.byType[0]).not.toHaveProperty('plannedTotal');
      expect(impact.metrics.find((m: { name: string }) => m.name === 'QA hours blocked per week').attainmentPct).toBe(83.33);
      const trend = (await api().get('/api/v1/analytics/submission-trend?interval=week').set(auth('priya')).expect(200)).body.data;
      expect(trend.series.reduce((n: number, p: { submissions: number }) => n + p.submissions, 0)).toBeGreaterThanOrEqual(3);
      for (const path of ['status-distribution', 'department-distribution', 'score-distribution', 'implementation-progress']) {
        await api().get(`/api/v1/analytics/${path}`).set(auth('priya')).expect(200);
      }
    });

    it('exports CSV safely', async () => {
      const res = await api().get('/api/v1/analytics/export?type=ideas').set(auth('priya')).expect(200);
      expect(res.headers['content-type']).toContain('text/csv');
      expect(res.text).toContain('Automated QA Environment Booking Bot');
      const imp = await api().get('/api/v1/analytics/export?type=impact').set(auth('priya')).expect(200);
      expect(imp.text.split('\r\n')[0]).toContain('Attainment %');
      await api().get('/api/v1/analytics/export?type=bogus').set(auth('priya')).expect(400);
    });
  });
});
