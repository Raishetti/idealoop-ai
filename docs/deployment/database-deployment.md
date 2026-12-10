# IdeaLoop AI — Phase 4: Database Deployment (Neon)

> Generated: 2026-12-10

---

## 1. Why Neon

Neon is a serverless PostgreSQL platform with a generous free tier (0.5 GB storage, 1 compute unit, automatic compute pause). It is the only free-tier PostgreSQL host that natively ships `pgvector`, `citext` and `pgcrypto` — all three extensions the IdeaLoop schema requires. Render's free tier does not include a persistent PostgreSQL database.

---

## 2. TypeORM Configuration Review

After the Phase 2 fix, `backend/src/database/data-source.ts` now reads:

```typescript
export function dataSourceOptions(url: string): DataSourceOptions {
  const isProduction = process.env.NODE_ENV === 'production';
  return {
    type: 'postgres',
    url,
    ...(isProduction ? { ssl: { rejectUnauthorized: false } } : {}),
    entities: ENTITIES,
    migrations: [ /* 7 migrations registered in order */ ],
    migrationsTableName: 'schema_migrations',
    synchronize: false,   // ← never auto-sync
    logging: false,
  };
}
```

All requirements are met:
- `DATABASE_URL` is the single connection point — no hardcoded credentials ✅
- `synchronize: false` — schema changes only via migrations ✅
- SSL enabled in production — required by Neon ✅
- All 7 migrations registered in order ✅
- Entities array imported from `src/database/entities/index.ts` ✅

---

## 3. Neon vs Pooled Connections

Neon gives you two connection strings for every database:

| Type | Hostname pattern | Use for |
|------|-----------------|---------|
| **Direct** | `ep-xxx.region.aws.neon.tech` | Migrations, seeding, one-off scripts |
| **Pooled** | `ep-xxx-pooler.region.aws.neon.tech` | Application runtime (Render) |

**Why this matters**: Neon's pooler uses PgBouncer in transaction mode. DDL statements (like those in migrations) and certain PostgreSQL features (advisory locks, `LISTEN/NOTIFY`, prepared statements across transactions) require a direct connection.

Rule of thumb:
- **Migrations and seed** → use the direct connection string
- **Render `DATABASE_URL` env var** → use the pooled connection string

---

## 4. Extensions

The first migration (`0001-init.ts`) applies `src/database/migrations/sql/0001_init.sql`, which begins:

```sql
CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS citext;
CREATE EXTENSION IF NOT EXISTS pgcrypto;
```

All three are available on Neon free tier. You do not need to enable them manually — the migration handles it.

---

## 5. Step-by-Step: Create the Neon Project

### 5.1 Sign up

1. Go to [neon.tech](https://neon.tech) and sign up with GitHub (recommended for free tier).
2. Confirm your email address.

### 5.2 Create a project

1. Click **New Project**.
2. Set:
   - **Project name**: `idealoop-ai`
   - **PostgreSQL version**: `16` (match the development setup)
   - **Region**: choose the region closest to your Render service (e.g. US East if you pick Render's Oregon region)
3. Click **Create Project**.
4. Neon creates a database named `neondb` and a role named `neondb_owner` automatically.

### 5.3 Rename the database (optional but recommended)

The default database is `neondb`. To use `idealoop` instead:

1. Dashboard → your project → **Databases** → **New Database**.
2. Name: `idealoop` / Owner: `neondb_owner` → **Create**.
3. Use this database in your connection strings.

You can skip this and use `neondb` — just be consistent in the connection strings below.

### 5.4 Get the connection strings

1. Dashboard → your project → **Connection Details**.
2. At the top, select your database (`idealoop` or `neondb`).
3. Copy two strings:

**Direct connection** (for migrations and seeding):
```
postgresql://neondb_owner:<password>@ep-xxx.us-east-2.aws.neon.tech/idealoop?sslmode=require
```

**Pooled connection** (for the Render app):
```
postgresql://neondb_owner:<password>@ep-xxx-pooler.us-east-2.aws.neon.tech/idealoop?sslmode=require&pgbouncer=true
```

> Save both. You will use the direct string for migrations and seed, and the pooled string for the `DATABASE_URL` on Render.

---

## 6. Run Migrations Against Neon

Migrations are run from your local machine using the **direct** connection string. This is a one-time operation before the first deploy.

### 6.1 Prerequisites

- Node.js 20+ installed locally
- The backend dependencies installed (`cd backend && npm ci`)
- The backend built (`npm run build`)

### 6.2 Run migrations (production mode)

```bash
cd backend

# Use the direct Neon connection string
export DATABASE_URL="postgresql://neondb_owner:<password>@ep-xxx.us-east-2.aws.neon.tech/idealoop?sslmode=require"
export NODE_ENV=production

# Apply all pending migrations
npm run migrate:prod
```

Expected output:
```
Applied: Init1765180000001, Calibration1765180000002, HealthCheckUsage1765180000003,
         DemoFlags1765180000004, GeminiAdapter1765180000005, GrokAdapter1765180000006,
         OpenRouterAdapter1765180000007
```

If you re-run it, you should see:
```
Database is up to date.
```

### 6.3 Verify the schema

After migrations, verify by connecting to Neon via the SQL Editor:

1. Dashboard → your project → **SQL Editor**.
2. Run:
   ```sql
   SELECT table_name FROM information_schema.tables
   WHERE table_schema = 'public'
   ORDER BY table_name;
   ```
   You should see ~40 tables including `users`, `ideas`, `roles`, `permissions`, `refresh_tokens`, `schema_migrations`.

3. Verify extensions:
   ```sql
   SELECT extname FROM pg_extension WHERE extname IN ('vector', 'citext', 'pgcrypto');
   ```
   Expected: 3 rows.

4. Verify migrations ran:
   ```sql
   SELECT name, executed_at FROM schema_migrations ORDER BY executed_at;
   ```
   Expected: 7 rows.

---

## 7. Seed Demo Data (Optional)

The seed populates fictional organisations, users, roles and 8 sample ideas through the full workflow. It is optional — the app works without it, but the demo experience requires it.

**Important**: the seed script refuses to run with `NODE_ENV=production` unless `ALLOW_PRODUCTION_SEED=true` is set. For Neon seeding, the safest approach is to run it locally with `NODE_ENV=development` targeting the direct Neon connection.

```bash
cd backend

export DATABASE_URL="postgresql://neondb_owner:<password>@ep-xxx.us-east-2.aws.neon.tech/idealoop?sslmode=require"
export NODE_ENV=development          # avoids the production guard
export SEED_DEMO_PASSWORD="DemoPass1234"   # your chosen password; 10+ chars, one letter + one digit
export LLM_PROVIDER=none             # use heuristic fallback if no AI key

npm run seed
```

Expected final output:
```
✔ Seed complete
  IDEA-001  UNDER_REVIEW
  IDEA-002  AI_EVALUATED
  IDEA-003  IN_IMPLEMENTATION
  IDEA-004  DRAFT
  IDEA-005  COMMITTEE_REVIEW
  IDEA-006  PARKED
  IDEA-007  COMPLETED
  IDEA-008  NEEDS_REVISION

  8 evaluation(s) are labelled heuristic estimates because no AI model was reachable.

  Sign in as any @northwind.demo user with SEED_DEMO_PASSWORD.
```

> If the seed fails halfway, run `npm run demo:reset` (which drops and recreates the schema, re-migrates, and re-seeds).

---

## 8. Future Migrations

When a new migration file is added to the codebase:

1. Add it to the `migrations` array in `backend/src/database/data-source.ts` (in order).
2. Build the backend: `npm run build`.
3. Run against Neon: `DATABASE_URL=<direct> NODE_ENV=production npm run migrate:prod`.
4. Restart the Render service to pick up schema changes.

**Never** enable `synchronize: true` — it can drop columns or tables without warning.

---

## 9. Backup and Recovery

### Free-tier backup on Neon

Neon free tier includes:
- **Point-in-time restore** up to 24 hours (branch-based)
- **Branches**: create a Neon branch to snapshot the database before a risky migration

### Before a migration

1. Dashboard → your project → **Branches** → **New Branch**.
2. Name it `pre-migration-YYYY-MM-DD`.
3. Run the migration on the main branch.
4. If it fails, restore from the branch connection string, or run the `down()` migration.

### Manual export (pg_dump)

```bash
pg_dump "<direct-neon-connection-string>" \
  --no-owner --no-acl \
  --file=idealoop-backup-$(date +%Y%m%d).sql
```

### Restore from dump

```bash
psql "<direct-neon-connection-string>" \
  --file=idealoop-backup-20261210.sql
```

---

## 10. Neon Free Tier Limits

| Resource | Limit |
|----------|-------|
| Storage | 0.5 GB |
| Compute | 1 compute unit (0.25 vCPU, 1 GB RAM) |
| Compute pause | After 5 minutes of inactivity |
| Branches | Up to 10 |
| Projects | 1 per free account |
| Connection limit (pooler) | 10,000 (PgBouncer) |
| Connection limit (direct) | ~100 max connections |

**Compute pause behaviour**: when Neon pauses, the first query after the pause takes 1–3 seconds to wake the compute. Subsequent queries are normal speed. For a demo/learning deployment this is acceptable; Render's own sleep adds more latency than Neon's wake.

**Storage note**: the IdeaLoop schema with demo data uses approximately 15–20 MB, well within the 0.5 GB limit.

---

## 11. Summary: Connection Strings per Context

| Context | Connection string type | `NODE_ENV` |
|---------|----------------------|-----------|
| Local development | Local PostgreSQL or direct Neon | `development` |
| `npm run migrate:prod` (from local) | Direct Neon | `production` |
| `npm run seed` (from local to Neon) | Direct Neon | `development` |
| Render `DATABASE_URL` env var | **Pooled** Neon | `production` |

---

## 12. Checklist

- [ ] Neon account created
- [ ] Project created (`idealoop-ai`, PostgreSQL 16)
- [ ] Database created (`idealoop`)
- [ ] Direct connection string saved locally
- [ ] Pooled connection string saved (for Render)
- [ ] `npm run build` succeeds locally
- [ ] `npm run migrate:prod` runs against Neon — 7 migrations applied
- [ ] SQL Editor confirms ~40 tables and 3 extensions
- [ ] (Optional) `npm run seed` populates demo data
- [ ] Pooled `DATABASE_URL` ready to paste into Render
