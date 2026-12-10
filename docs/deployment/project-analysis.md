# IdeaLoop AI — Phase 1: Project Analysis

> Generated: 2026-12-10  
> Author: Claude Code (Phase 1 of Deployment Preparation)

---

## 1. Architecture Overview

**Type**: Monorepo — single Git repository containing two independent applications.

```
idealoop-ai/
├── backend/      ← NestJS API (Node.js)
├── frontend/     ← React + Vite SPA
├── docs/         ← Architecture, requirements, design documentation
├── .env.example  ← Root-level env template (used by Docker Compose)
├── .gitignore
└── README.md
```

The two apps communicate via HTTP only. The frontend proxies `/api` to the backend during local development (Vite dev-server proxy). In the Docker setup, Nginx handles the proxy. For cloud deployment, the frontend must call the backend via its absolute public URL — this is the primary wiring change required.

---

## 2. Technology Versions

| Component | Technology | Version |
|-----------|-----------|---------|
| Backend runtime | Node.js | 20+ (stated requirement) |
| Backend framework | NestJS | ^10.4.22 |
| Backend language | TypeScript | ^5.9.3 |
| ORM | TypeORM | ^0.3.31 |
| Database driver | pg (node-postgres) | ^8.23.1 |
| JWT | @nestjs/jwt + passport-jwt | ^10.2.0 / ^4.0.1 |
| Password hashing | argon2 | ^0.45.2 |
| Config validation | zod | ^3.25.76 |
| AI SDK (Anthropic) | @anthropic-ai/sdk | ^1.18.0 |
| AI SDK (OpenAI-compat) | openai | ^7.71.0 |
| Embedding model | @huggingface/transformers | ^3.8.1 |
| Frontend framework | React | ^18.3.1 |
| Frontend build tool | Vite | ^5.4.21 |
| Frontend language | TypeScript | ^5.9.3 |
| Routing | react-router-dom | ^6.30.6 |
| Data fetching | @tanstack/react-query | ^5.108.7 |
| Styling | Tailwind CSS | ^3.4.19 |
| Charts | Recharts | ^2.15.4 |

---

## 3. Backend Analysis

### 3.1 Entry Point

- **File**: `backend/src/main.ts`
- **Port**: `process.env.PORT ?? 3000` ✅ (dynamic)
- **Host binding**: `app.listen(port)` — NestJS defaults to `0.0.0.0` ✅
- **Shutdown hooks**: `app.enableShutdownHooks()` ✅
- **API prefix**: `/api/v1` ✅

### 3.2 Build

- **Build command**: `tsc -p tsconfig.build.json && node -e "require('fs').cpSync('src/database/migrations/sql','dist/database/migrations/sql',{recursive:true})"`
- **Output directory**: `dist/` (TypeScript `outDir: "./dist"`)
- **Compiled entry point**: `dist/main.js` ✅
- **Start command (prod)**: `node dist/main.js` ✅
- **Migrate command (prod)**: `node dist/database/migrate.js` ✅
- **SQL files**: copied into `dist/database/migrations/sql/` as part of the build ✅

### 3.3 Environment Variables

Validated at startup by zod (`src/config/env.ts`). The app refuses to start with invalid configuration.

| Variable | Required | Default | Purpose |
|----------|----------|---------|---------|
| `DATABASE_URL` | **REQUIRED** | — | PostgreSQL connection string |
| `JWT_ACCESS_SECRET` | **REQUIRED** | — | Must be ≥32 chars |
| `NODE_ENV` | Optional | `development` | Env mode |
| `PORT` | Optional | `3000` | HTTP listen port |
| `CORS_ORIGINS` | Optional | `http://localhost:5173` | Comma-separated allowed origins |
| `JWT_ACCESS_TTL` | Optional | `15m` | Access token lifetime |
| `REFRESH_TOKEN_TTL_DAYS` | Optional | `7` | Refresh token lifetime |
| `DEMO_MODE` | Optional | — | Enables demo strip on login page |
| `LOG_LEVEL` | Optional | `info` | Winston log level |
| `LLM_PROVIDER` | Optional | `none` | AI model provider |
| `LLM_MODEL` | Optional | — | AI reasoning model ID |
| `LLM_ECONOMICAL_MODEL` | Optional | — | Cheaper AI model for classification |
| `LLM_API_KEY_ENV` | Optional | `ANTHROPIC_API_KEY` | Name of the env var holding the key |
| `GEMINI_API_KEY` | Optional | — | Gemini API key (if using Gemini) |
| `ANTHROPIC_API_KEY` | Optional | — | Anthropic API key (if using Anthropic) |
| `LLM_BASE_URL` | Optional | — | For OpenAI-compatible gateways |
| `LLM_FALLBACK_PROVIDER` | Optional | `none` | Fallback AI provider |
| `LLM_FALLBACK_MODEL` | Optional | — | Fallback model ID |
| `LLM_FALLBACK_API_KEY_ENV` | Optional | `LLM_FALLBACK_API_KEY` | Fallback key variable name |
| `LLM_FALLBACK_BASE_URL` | Optional | — | Fallback provider URL |
| `SECRETS_ENCRYPTION_KEY` | Optional | — | 32-byte base64 key for AES-256-GCM |
| `EMBEDDING_PROVIDER` | Optional | `local` | `local` or `none` |
| `EMBEDDING_MODEL` | Optional | `Xenova/all-MiniLM-L6-v2` | HuggingFace model name |
| `EMBEDDING_MODEL_PATH` | Optional | `./models` | Local model download path |
| `SEED_DEMO_PASSWORD` | Optional | — | Password for demo seed users |

### 3.4 CORS Configuration

Configured in `src/bootstrap.ts`:
```typescript
app.enableCors({ origin: corsOrigins.split(',').map((o) => o.trim()), credentials: true });
```
Reads `CORS_ORIGINS` env var. **Must be updated with the Vercel production URL** after deployment.

### 3.5 Database / TypeORM

- **Driver**: `pg` (PostgreSQL)
- **Connection**: Via `DATABASE_URL` (connection string) ✅
- **SSL**: Not explicitly configured yet — **needed for Neon** ⚠️
- **Synchronize**: `false` ✅ (migrations only, never auto-sync)
- **Migrations table**: `schema_migrations`
- **Migrations**: 7 migration files (0001–0007), TypeScript source
- **Migration CLI (dev)**: `ts-node --transpile-only src/database/migrate.ts`
- **Migration CLI (prod)**: `node dist/database/migrate.js` ✅
- **Entities**: 40+ entities registered via `ENTITIES` array in `src/database/entities/index.ts`

**Critical note**: The database requires PostgreSQL extensions:
- `pgvector` (vector embeddings for duplicate detection)
- `citext` (case-insensitive text)
- `pgcrypto` (crypto functions)

**Neon supports `pgvector` and `citext` natively. `pgcrypto` is available but must be enabled via SQL.**

### 3.6 Authentication

- **Strategy**: Custom JWT guard (not passport-jwt strategy; uses `JwtService.verify()` directly in `JwtAuthGuard`)
- **Access token**: Bearer token in `Authorization` header; stored in memory on the client
- **Refresh token**: Rotating refresh token stored as `httpOnly` cookie; family-based theft detection
- **Password hashing**: argon2 ✅ (secure)
- **Account lockout**: 5 failed attempts → 15-minute lock ✅
- **Rate limiting**: ThrottlerGuard (300 req/min global) ✅
- **Guards**: Global `JwtAuthGuard` + `PermissionsGuard`; routes opt-out with `@Public()`

### 3.7 Health Check Endpoint

**No dedicated health check endpoint exists.** ⚠️

This is a deployment blocker for Render, which needs a URL to verify the service is live. A simple `/api/v1/health` endpoint must be added.

### 3.8 Logging

- Uses Winston + nest-winston
- Production format: JSON with timestamps ✅
- Development format: colorized simple ✅

---

## 4. Frontend Analysis

### 4.1 Build

- **Build command**: `tsc -b && vite build` ✅
- **Output directory**: `dist/` (Vite default)
- **Preview**: `vite preview`
- **Framework**: React 18 with BrowserRouter ✅

### 4.2 API Calls

- All API calls go to `/api/v1/...` relative paths ✅
- During local dev, Vite proxies `/api` to `process.env.VITE_API_PROXY ?? 'http://localhost:3000'`
- **In production (Vercel), there is no proxy** — the frontend must call the backend via an absolute URL ⚠️
- The `api.ts` client currently builds URLs as `/api/v1${path}` — this must become `${BASE_URL}/api/v1${path}` in production

### 4.3 Authentication

- Access token stored in memory (not localStorage, not sessionStorage) ✅
- Refresh token is an httpOnly cookie handled by the browser ✅
- Cookie requires `credentials: 'include'` on fetch calls ✅
- Cross-origin cookie requires `SameSite=None; Secure` on the refresh cookie — **must be verified in auth controller** ⚠️

### 4.4 Routing

- Uses `react-router-dom` v6 with `BrowserRouter` ✅
- SPA routing — Vercel needs a `vercel.json` rewrite rule (all routes → `index.html`) ⚠️
- Nginx config (`nginx.conf`) already implements `try_files $uri /index.html` — this logic must be replicated in `vercel.json`

### 4.5 Environment Variables

No `VITE_*` env variables are currently used in the app source. The API base URL is constructed from the relative path `/api/v1`. **This must change for Vercel deployment**, where the frontend and backend run on different domains.

Required new variable: `VITE_API_URL` (the Render backend URL, e.g. `https://idealoop-api.onrender.com`).

---

## 5. Existing .env Files

| File | Location | Status |
|------|----------|--------|
| `.env.example` | Root | Exists, well-documented ✅ |
| `.env` | Root | Exists (not checked for secrets — must not be committed) |
| `backend/.env.example` | Missing | ⚠️ Must create |
| `frontend/.env.example` | Missing | ⚠️ Must create |

---

## 6. .gitignore Review

Current `.gitignore` at root:
```
node_modules/
dist/
coverage/
models/
*.log
*.tsbuildinfo
.DS_Store
.env
.env.*
!.env.example
```

**Issues**:
- Covers root level only; there is no `.gitignore` inside `frontend/` or `backend/` individually
- `node_modules/` is excluded ✅ but is currently present in `frontend/node_modules/` — will not be committed due to the root ignore ✅
- `dist/` is excluded ✅
- `.env` is excluded ✅
- `models/` (embedding model weights) is excluded ✅

---

## 7. Embedding Model — Deployment Concern

The backend loads a local HuggingFace embedding model (`Xenova/all-MiniLM-L6-v2`) from `./models`. This runs in-process via `@huggingface/transformers`.

**Render Free Web Service**: ephemeral filesystem — the model directory is gone on every restart.

**Options**:
1. Set `EMBEDDING_PROVIDER=none` — duplicate detection falls back to labelled text-match (the app already supports this cleanly)
2. Download the model during the build step (bloats the build; Render free tier has limited build cache)

**Recommendation for initial deployment**: use `EMBEDDING_PROVIDER=none`. The app labels this clearly as a fallback.

---

## 8. pgvector Requirement

The database schema uses `pgvector` for `idea_embeddings.embedding` (vector type). **Neon supports pgvector natively** — it ships with the `vector` extension available. The extension must be enabled in the Neon database with:

```sql
CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS citext;
CREATE EXTENSION IF NOT EXISTS pgcrypto;
```

This is handled by migration `0001-init.ts` — it must succeed before any other migration.

---

## 9. Current Deployment Readiness

| Check | Status | Notes |
|-------|--------|-------|
| Backend listens on `process.env.PORT` | ✅ | |
| Backend binds to `0.0.0.0` | ✅ | NestJS default |
| Backend production build script | ✅ | `npm run build` |
| Backend production start script | ✅ | `node dist/main.js` |
| Backend production migration script | ✅ | `node dist/database/migrate.js` |
| `synchronize: false` | ✅ | Never auto-sync |
| JWT secret from env var | ✅ | Zod-validated |
| Password hashing (argon2) | ✅ | |
| CORS configurable via env | ✅ | `CORS_ORIGINS` |
| Env validation at startup | ✅ | Refuses to start if invalid |
| Health check endpoint | ❌ | **Must add** |
| Database SSL for Neon | ❌ | **Must configure** |
| Frontend API base URL configurable | ❌ | **Must add `VITE_API_URL`** |
| SPA routing fallback for Vercel | ❌ | **Must add `vercel.json`** |
| Cross-origin refresh cookie config | ⚠️ | Must verify `SameSite=None; Secure` |
| `frontend/.env.example` | ❌ | Missing |
| `backend/.env.example` | ❌ | Missing |
| Embedding model on ephemeral FS | ⚠️ | Use `EMBEDDING_PROVIDER=none` |
| pgvector extension on Neon | ⚠️ | Supported — migrations handle it |

---

## 10. Required Code Changes

The following changes are required for deployment. **None of these modify business logic.**

### 10.1 Backend — Add Health Check Endpoint (REQUIRED)

Add `GET /api/v1/health` returning `{ status: "ok" }` with `@Public()` decorator. This is a new controller, no existing code is modified.

### 10.2 Backend — Enable SSL for Neon (REQUIRED)

TypeORM's `dataSourceOptions()` in `src/database/data-source.ts` must pass `ssl: { rejectUnauthorized: false }` (or `ssl: true`) when `DATABASE_URL` points to Neon (which requires SSL). The safest approach: add `ssl` options when `NODE_ENV === 'production'` or when `DATABASE_URL` contains `neon.tech`.

Minimal change:
```typescript
// In dataSourceOptions():
...(url.includes('neon.tech') || process.env.NODE_ENV === 'production' ? { ssl: { rejectUnauthorized: false } } : {}),
```

### 10.3 Frontend — Configurable API Base URL (REQUIRED)

`src/lib/api.ts` builds URLs as `` `/api/v1${path}` ``. When deployed to Vercel, this resolves to the Vercel domain, not the Render backend.

Change: read `VITE_API_URL` env var; if set, prepend it; otherwise use relative path (preserving local dev behaviour).

```typescript
const API_BASE = import.meta.env.VITE_API_URL ?? '';
// url() helper: return `${API_BASE}/api/v1${path}...`
```

### 10.4 Frontend — SPA Routing (Vercel) (REQUIRED)

Create `frontend/vercel.json`:
```json
{
  "rewrites": [{ "source": "/((?!api/).*)", "destination": "/index.html" }]
}
```

### 10.5 Backend — Refresh Cookie Cross-Origin (REQUIRED)

The refresh token is set as an httpOnly cookie. When the frontend (Vercel) and backend (Render) are on different domains, the cookie requires `SameSite=None; Secure`. Must verify the cookie options in `auth.controller.ts`.

### 10.6 Env Example Files (REQUIRED)

Create `frontend/.env.example` and `backend/.env.example` with all required variables.

---

## 11. Files That Must NOT Be Modified

| File | Reason |
|------|--------|
| All `src/database/entities/*.ts` | Entity schema is the source of truth |
| All `src/database/migrations/*.ts` | Migration history must remain intact |
| `src/database/seed/*.ts` | Demo data seeding |
| `src/modules/auth/auth.service.ts` | Business logic — auth flow |
| All `src/modules/**/*.service.ts` | Business logic |
| `src/config/env.ts` | Env schema (may add new vars, never remove) |
| `frontend/src/lib/queries.ts` | API query definitions |
| `frontend/src/features/**` | Feature implementations |

---

## 12. Potential Deployment Blockers

| Blocker | Severity | Resolution |
|---------|----------|-----------|
| No health check endpoint | HIGH | Add `GET /api/v1/health` (new controller) |
| No SSL config for Neon | HIGH | Add `ssl` to `dataSourceOptions()` |
| Frontend uses relative API URLs | HIGH | Add `VITE_API_URL` support to `api.ts` |
| No SPA routing config for Vercel | HIGH | Add `vercel.json` |
| Cross-origin refresh cookie not configured | MEDIUM | Set `SameSite=None; Secure` on cookie |
| Embedding model not persistent on Render | LOW | Set `EMBEDDING_PROVIDER=none` |
| pgvector/citext/pgcrypto extensions on Neon | LOW | Handled by migration 0001-init |

---

## 13. Estimated Monthly Cost

| Service | Tier | Cost |
|---------|------|------|
| Vercel Hobby | Free | ₹0 |
| Render Free Web Service | Free | ₹0 |
| Neon Free Tier | Free | ₹0 |
| GitHub | Free | ₹0 |
| **Total** | | **₹0/month** |

**Render Free Tier caveats**: The service spins down after 15 minutes of inactivity. Cold-start takes ~30–50 seconds. For a demo/learning project this is acceptable.

**Neon Free Tier caveats**: 0.5 GB storage, 1 compute unit, compute pauses after 5 minutes of inactivity.

---

## 14. Summary of What Needs to Be Done (Phase 2 onwards)

1. Add `GET /api/v1/health` endpoint (new file, no existing code changed)
2. Add SSL option to TypeORM `dataSourceOptions()`
3. Add `VITE_API_URL` support to `frontend/src/lib/api.ts`
4. Create `frontend/vercel.json` for SPA routing
5. Verify/fix refresh cookie `SameSite` and `Secure` options
6. Create `frontend/.env.example`
7. Create `backend/.env.example`
8. Update root `.gitignore` to cover any missing patterns
9. Verify `dist/` and `node_modules/` are not committed
10. Write deployment guides (Neon, Render, Vercel)

No business logic changes. No architecture changes. No dependency replacements.
