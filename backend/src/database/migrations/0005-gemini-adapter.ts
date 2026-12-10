import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Adds GEMINI to provider_adapter_type so Google Gemini (including the free AI Studio tier)
 * can be registered as a first-class provider alongside Anthropic and OpenAI-compatible gateways.
 */
export class GeminiAdapter1765180000005 implements MigrationInterface {
  name = 'GeminiAdapter1765180000005';

  async up(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TYPE provider_adapter_type ADD VALUE IF NOT EXISTS 'GEMINI'`);
  }

  async down(): Promise<void> {
    // Postgres cannot drop an enum value in place.
  }
}
