import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Adds GROK to provider_adapter_type so xAI Grok (https://api.x.ai/v1)
 * can be registered as a first-class provider.
 */
export class GrokAdapter1765180000006 implements MigrationInterface {
  name = 'GrokAdapter1765180000006';

  async up(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TYPE provider_adapter_type ADD VALUE IF NOT EXISTS 'GROK'`);
  }

  async down(): Promise<void> {
    // Postgres cannot drop an enum value in place.
  }
}
