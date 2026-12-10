/* Runs pending migrations: `npm run migrate:deploy` / `npm run migrate:prod`. */
// Import data-source first so loadRootEnvIfMissing() populates process.env from .env.
import { dataSourceOptions } from './data-source';
import { DataSource } from 'typeorm';

// Prefer the direct (non-pooler) connection for migrations; DDL fails on PgBouncer.
const migrationUrl = process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL ?? '';
const AppDataSource = new DataSource(dataSourceOptions(migrationUrl));

AppDataSource.initialize()
  .then(async (ds) => {
    const applied = await ds.runMigrations({ transaction: 'each' });
    console.log(applied.length ? `Applied: ${applied.map((m) => m.name).join(', ')}` : 'Database is up to date.');
    await ds.destroy();
  })
  .catch((e) => {
    console.error('Migration failed:', e.message);
    process.exit(1);
  });
