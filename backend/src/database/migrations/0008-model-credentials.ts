import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Adds optional encrypted credential override columns to ai_models so individual
 * models under a shared provider (e.g. NVIDIA NIM) can use distinct API keys.
 */
export class ModelCredentials1765180000008 implements MigrationInterface {
  name = 'ModelCredentials1765180000008';

  async up(q: QueryRunner): Promise<void> {
    await q.query(`
      ALTER TABLE ai_models
        ADD COLUMN IF NOT EXISTS credential_ciphertext bytea,
        ADD COLUMN IF NOT EXISTS credential_iv bytea,
        ADD COLUMN IF NOT EXISTS credential_tag bytea,
        ADD COLUMN IF NOT EXISTS credential_updated_at timestamptz
    `);
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query(`
      ALTER TABLE ai_models
        DROP COLUMN IF EXISTS credential_updated_at,
        DROP COLUMN IF EXISTS credential_tag,
        DROP COLUMN IF EXISTS credential_iv,
        DROP COLUMN IF EXISTS credential_ciphertext
    `);
  }
}
