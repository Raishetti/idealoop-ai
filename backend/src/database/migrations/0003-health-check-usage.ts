import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Provider health checks are real provider calls, so they are logged like any other call (AC-48.1)
 * under their own purpose and kept out of evaluation analytics.
 */
export class HealthCheckUsage1765180000003 implements MigrationInterface {
  name = 'HealthCheckUsage1765180000003';

  async up(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TYPE usage_purpose ADD VALUE IF NOT EXISTS 'HEALTH_CHECK'`);
  }

  async down(): Promise<void> {
    // Postgres cannot drop an enum value; rows using it would also have to be removed first.
  }
}
