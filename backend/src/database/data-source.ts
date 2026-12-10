import 'reflect-metadata';
import { existsSync, readFileSync } from 'fs';
import { resolve } from 'path';
import { DataSource, DataSourceOptions } from 'typeorm';
import { ENTITIES } from './entities';
import { Init1765180000001 } from './migrations/0001-init';
import { Calibration1765180000002 } from './migrations/0002-calibration';
import { HealthCheckUsage1765180000003 } from './migrations/0003-health-check-usage';
import { DemoFlags1765180000004 } from './migrations/0004-demo-flags';
import { GeminiAdapter1765180000005 } from './migrations/0005-gemini-adapter';
import { GrokAdapter1765180000006 } from './migrations/0006-grok-adapter';
import { OpenRouterAdapter1765180000007 } from './migrations/0007-openrouter-adapter';

function loadRootEnvIfMissing() {
  if (process.env.DATABASE_URL) return;
  for (const candidate of [resolve(process.cwd(), '.env'), resolve(process.cwd(), '../.env'), resolve(__dirname, '../../../.env')]) {
    if (!existsSync(candidate)) continue;
    for (const rawLine of readFileSync(candidate, 'utf8').split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const eq = line.indexOf('=');
      if (eq <= 0) continue;
      const key = line.slice(0, eq).trim();
      if (process.env[key] !== undefined) continue;
      let val = line.slice(eq + 1).trim();
      // Strip inline comments outside quotes
      const hashIdx = val.search(/\s+#/);
      if (hashIdx !== -1 && !val.startsWith('"') && !val.startsWith("'")) val = val.slice(0, hashIdx).trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) val = val.slice(1, -1);
      process.env[key] = val;
    }
    break;
  }
}
loadRootEnvIfMissing();

/** Shared options for the app, the migration CLI and the seed script. `synchronize` is never used. */
export function dataSourceOptions(url: string): DataSourceOptions {
  const isProduction = process.env.NODE_ENV === 'production';
  return {
    type: 'postgres',
    url,
    // SSL is required for Neon (and any hosted PostgreSQL in production).
    ...(isProduction ? { ssl: { rejectUnauthorized: false } } : {}),
    entities: ENTITIES,
    migrations: [
      Init1765180000001,
      Calibration1765180000002,
      HealthCheckUsage1765180000003,
      DemoFlags1765180000004,
      GeminiAdapter1765180000005,
      GrokAdapter1765180000006,
      OpenRouterAdapter1765180000007,
    ],
    migrationsTableName: 'schema_migrations',
    synchronize: false,
    logging: false,
  };
}

export const AppDataSource = new DataSource(dataSourceOptions(process.env.DATABASE_URL ?? ''));
