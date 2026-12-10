import { MigrationInterface, QueryRunner } from 'typeorm';

/** Seeded human content (reviews, committee decisions) carries the same demo flag as comments and metrics. */
export class DemoFlags1765180000004 implements MigrationInterface {
  name = 'DemoFlags1765180000004';

  async up(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE idea_reviews ADD COLUMN is_demo_data boolean NOT NULL DEFAULT false`);
    await q.query(`ALTER TABLE idea_approvals ADD COLUMN is_demo_data boolean NOT NULL DEFAULT false`);
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE idea_approvals DROP COLUMN is_demo_data`);
    await q.query(`ALTER TABLE idea_reviews DROP COLUMN is_demo_data`);
  }
}
