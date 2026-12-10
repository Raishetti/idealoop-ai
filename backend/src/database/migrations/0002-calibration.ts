import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Real-embedding calibration (docs/04-development/embedding-calibration.md).
 * Settings are seeded, so this migration only adjusts rows that already exist.
 */
export class Calibration1765180000002 implements MigrationInterface {
  name = 'Calibration1765180000002';

  async up(q: QueryRunner): Promise<void> {
    await q.query(`UPDATE system_settings SET value = '0.41'::jsonb WHERE key = 'duplicate.related_threshold'`);
    await q.query(
      `INSERT INTO system_settings (key, value, description) VALUES ('duplicate.lexical_supporting_threshold', '0.10'::jsonb,
       'Lexical similarity that supports a borderline embedding match') ON CONFLICT (key) DO NOTHING`,
    );
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query(`UPDATE system_settings SET value = '0.45'::jsonb WHERE key = 'duplicate.related_threshold'`);
  }
}
