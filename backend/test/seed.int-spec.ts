import { execFileSync } from 'child_process';
import { join } from 'path';
import { DataSource } from 'typeorm';
import { TEST_DB } from './harness';

/** The demo seed runs the real services and pipeline; this guards it against regressions. */
describe('demo seed', () => {
  let ds: DataSource;

  beforeAll(async () => {
    execFileSync('npx', ['ts-node', '--transpile-only', join(__dirname, '../src/database/seed/index.ts'), '--reset'], {
      env: { ...process.env, DATABASE_URL: TEST_DB, NODE_ENV: 'development', SEED_DEMO_PASSWORD: 'Demo-password-2026', LLM_PROVIDER: 'none', EMBEDDING_PROVIDER: 'none', JWT_ACCESS_SECRET: 'test-secret-test-secret-test-secret-123', LOG_LEVEL: 'error' },
      stdio: 'pipe', timeout: 180_000,
    });
    const { dataSourceOptions } = await import('../src/database/data-source');
    ds = new DataSource(dataSourceOptions(TEST_DB));
    await ds.initialize();
  }, 200_000);
  afterAll(() => ds?.destroy());

  it('places each sample idea at its lifecycle stage', async () => {
    const rows: { ref: string; status: string; source: string }[] = await ds.query(`SELECT reference_code AS ref, status, source FROM ideas ORDER BY reference_code`);
    expect(Object.fromEntries(rows.map((r) => [r.ref, r.status]))).toEqual({
      'IDEA-001': 'UNDER_REVIEW', 'IDEA-002': 'AI_EVALUATED', 'IDEA-003': 'IN_IMPLEMENTATION', 'IDEA-004': 'DRAFT',
      'IDEA-005': 'COMMITTEE_REVIEW', 'IDEA-006': 'PARKED', 'IDEA-007': 'COMPLETED', 'IDEA-008': 'NEEDS_REVISION',
    });
    expect(rows.every((r) => r.source === 'SAMPLE_DATASET')).toBe(true);
  });

  it('keeps the sample text verbatim', async () => {
    const [r] = await ds.query(`SELECT title, description, expected_impact FROM ideas WHERE reference_code = 'IDEA-006'`);
    expect(r).toEqual({ title: 'Free Coffee Machine on 3rd Floor', description: "Install an espresso machine near the east wing pantry so people don't have to walk downstairs.", expected_impact: 'Better employee mood.' });
  });

  it('labels AI results honestly when no model is configured and leaves the draft untouched', async () => {
    const ev: { report_status: string }[] = await ds.query(`SELECT report_status FROM idea_evaluations`);
    expect(ev.length).toBe(7);
    expect(ev.every((e) => e.report_status === 'HEURISTIC')).toBe(true);
    const [{ n }] = await ds.query(`SELECT count(*)::int AS n FROM idea_evaluations e JOIN ideas i ON i.id = e.idea_id WHERE i.reference_code = 'IDEA-004'`);
    expect(n).toBe(0);
  });

  it('back-dates category assignments with their evaluation (no false "categories changed" banner, D-10)', async () => {
    const stale = await ds.query(
      `SELECT i.reference_code FROM ideas i JOIN idea_evaluations e ON e.idea_id = i.id AND e.is_current
       WHERE EXISTS (SELECT 1 FROM idea_category_assignments a WHERE a.idea_id = i.id AND a.is_active AND a.created_at > e.created_at)`,
    );
    expect(stale).toEqual([]);
  });

  it('flags every piece of seeded human content as demo data', async () => {
    const [c] = await ds.query(`SELECT bool_and(is_demo_data) AS ok FROM idea_comments WHERE comment_type <> 'SYSTEM'`);
    const [r] = await ds.query(`SELECT bool_and(is_demo_data) AS ok FROM idea_reviews`);
    const [a] = await ds.query(`SELECT bool_and(is_demo_data) AS ok FROM idea_approvals`);
    const [m] = await ds.query(`SELECT bool_and(is_demo_data) AS ok FROM impact_measurements`);
    expect([c.ok, r.ok, a.ok, m.ok]).toEqual([true, true, true, true]);
  });

  it('builds the two projects with the documented progress', async () => {
    const p: { ref: string; status: string; progress: number }[] = await ds.query(
      `SELECT i.reference_code AS ref, p.status, p.progress_pct::float AS progress FROM implementation_projects p JOIN ideas i ON i.id = p.idea_id ORDER BY 1`,
    );
    expect(p).toEqual([{ ref: 'IDEA-003', status: 'ACTIVE', progress: 72.73 }, { ref: 'IDEA-007', status: 'COMPLETED', progress: 100 }]);
  });
});
