import { readFileSync } from 'fs';
import { join } from 'path';
import { MigrationInterface, QueryRunner } from 'typeorm';

/** Applies the hand-written schema (sql/0001_init.sql), the database source of truth (ADR-031). */
export class Init1765180000001 implements MigrationInterface {
  name = 'Init1765180000001';

  async up(q: QueryRunner): Promise<void> {
    await q.query(readFileSync(join(__dirname, 'sql', '0001_init.sql'), 'utf8'));
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  }
}
