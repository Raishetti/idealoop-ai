import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Adds OPENROUTER to provider_adapter_type so OpenRouter (https://openrouter.ai/api/v1)
 * can be registered as a first-class provider.
 */
export class OpenRouterAdapter1765180000007 implements MigrationInterface {
  name = 'OpenRouterAdapter1765180000007';

  async up(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TYPE provider_adapter_type ADD VALUE IF NOT EXISTS 'OPENROUTER'`);
  }

  async down(): Promise<void> {
    // Postgres cannot drop an enum value in place.
  }
}
