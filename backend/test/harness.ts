import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { DataSource } from 'typeorm';

export const TEST_DB = process.env.TEST_DATABASE_URL ?? 'postgresql://idealoop:idealoop_local@localhost:5432/idealoop_test';
export const PASSWORD = 'Demo-password-2026';

Object.assign(process.env, {
  NODE_ENV: 'test',
  DATABASE_URL: TEST_DB,
  JWT_ACCESS_SECRET: 'test-secret-test-secret-test-secret-123',
  DEMO_MODE: 'true',
  LLM_PROVIDER: process.env.TEST_LLM_PROVIDER ?? 'fake',
  EMBEDDING_PROVIDER: process.env.TEST_EMBEDDING_PROVIDER ?? 'none',
  AI_PIPELINE_INLINE: 'true',
  LOG_LEVEL: 'error',
  THROTTLE_DISABLED: 'true',
});

/** Rebuilds the test schema from migrations and seeds reference data + demo users. */
export async function resetDatabase(): Promise<Record<string, string>> {
  const { dataSourceOptions } = await import('../src/database/data-source');
  const { seedOrganisation, seedRbac, seedUsers } = await import('../src/database/seed/reference');
  const { seedAiConfig } = await import('../src/database/seed/ai');
  const ds = new DataSource(dataSourceOptions(TEST_DB));
  await ds.initialize();
  await ds.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await ds.runMigrations();
  const ids = await ds.transaction(async (em) => {
    await seedRbac(em);
    await seedOrganisation(em);
    const ids = await seedUsers(em, PASSWORD);
    await seedAiConfig(em, process.env);
    return ids;
  });
  await ds.destroy();
  return ids;
}

export async function createApp(): Promise<INestApplication> {
  const { AppModule } = await import('../src/app.module');
  const { configureApp } = await import('../src/bootstrap');
  const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = mod.createNestApplication({ logger: ['error'] });
  configureApp(app, 'http://localhost:5173');
  await app.init();
  return app;
}

export async function login(app: INestApplication, email: string): Promise<string> {
  const res = await request(app.getHttpServer()).post('/api/v1/auth/login').send({ email, password: PASSWORD });
  if (res.status !== 200) throw new Error(`login failed for ${email}: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body.data.accessToken;
}

export const U = {
  asha: 'asha.verma@northwind.demo',
  rohan: 'rohan.mehta@northwind.demo',
  kiran: 'kiran.rao@northwind.demo',
  neha: 'neha.iyer@northwind.demo',
  vikram: 'vikram.singh@northwind.demo',
  meera: 'meera.nair@northwind.demo',
  arjun: 'arjun.patel@northwind.demo',
  sana: 'sana.qureshi@northwind.demo',
  devm: 'dev.malhotra@northwind.demo',
  priya: 'priya.menon@northwind.demo',
  farhan: 'farhan.ali@northwind.demo',
  rahul: 'rahul.joshi@northwind.demo',
  admin: 'admin@northwind.demo',
};

export const SAMPLES = {
  '001': { title: 'Automated QA Environment Booking Bot', description: 'A Slack bot that lets QA engineers reserve staging servers in 2-hour blocks and auto-releases them if idle, preventing accidental overwrites during regression runs.', expectedImpact: 'Saves ~5 hours/week of blocked testing across 4 squads.' },
  '002': { title: 'Shared Staging Server Scheduler in Teams', description: 'Build a calendar booking tool inside Microsoft Teams so developers and testers can lock test environments before deploying branches and avoid clashing.', expectedImpact: 'Eliminates deployment collisions before release sign-off.' },
  '003': { title: 'Smart Staging Lock & Auto-Teardown', description: 'Integrate CI/CD pipelines with a lightweight lock manager that blocks deployments to staging if active automated tests are running, and spins down idle containers at night.', expectedImpact: 'Cuts cloud staging costs by 25% and stops mid-test deployment failures.' },
  '004': { title: 'AI-Assisted Database Migration Reviewer', description: 'Scan SQL migration scripts in pull requests to flag missing indexes, table-locking ALTER statements, and rollback risks before DBA approval.', expectedImpact: 'Reduces production hotfixes and speeds up PR review turnaround by 40%.' },
  '005': { title: 'One-Click Client Holiday & Leave Sync', description: 'Parse outgoing OOO emails and calendar invites to flag mismatches between internal HRMS leave records and client billing sheets before month-end invoicing.', expectedImpact: 'Prevents invoice disputes and saves 12 hours/month for Finance.' },
  '006': { title: 'Free Coffee Machine on 3rd Floor', description: "Install an espresso machine near the east wing pantry so people don't have to walk downstairs.", expectedImpact: 'Better employee mood.' },
  '007': { title: 'Automated PII Masking for Lower Environments', description: 'An automated data-sanitization pipeline that masks customer emails, phone numbers, and PAN/Aadhaar fields whenever production snapshots are cloned to QA.', expectedImpact: '100% compliance with data privacy audits and faster QA data refresh.' },
  '008': { title: 'App Idea', description: 'We should use AI to write unit tests automatically for old code.', expectedImpact: 'Faster coding.' },
};

/** Creates and submits an idea as the given user; returns its id. */
export async function submitIdea(app: INestApplication, token: string, sample: { title: string; description: string; expectedImpact: string }): Promise<string> {
  const http = request(app.getHttpServer());
  const created = await http.post('/api/v1/ideas').set('Authorization', `Bearer ${token}`).send(sample);
  if (created.status !== 201) throw new Error(`create failed: ${JSON.stringify(created.body)}`);
  const sub = await http.post(`/api/v1/ideas/${created.body.data.id}/submit`).set('Authorization', `Bearer ${token}`).send({});
  if (sub.status !== 202) throw new Error(`submit failed: ${JSON.stringify(sub.body)}`);
  return created.body.data.id;
}
