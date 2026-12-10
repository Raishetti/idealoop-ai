# IdeaLoop AI — Environment Variables Reference

> Phase 3: Environment Configuration  
> Generated: 2026-12-10

This document covers every environment variable the application reads, where to get its value, which provider needs it, and whether it is a secret.

---

## Quick-start: minimum required set

For a working production deployment you need exactly these variables:

**Render (backend)**

| Variable | Where to get it |
|----------|----------------|
| `DATABASE_URL` | Neon dashboard → Connection string (pooled) |
| `JWT_ACCESS_SECRET` | Generate: `openssl rand -base64 48` |
| `CORS_ORIGINS` | Your Vercel app URL, e.g. `https://idealoop.vercel.app` |
| `NODE_ENV` | Set to `production` |

**Vercel (frontend)**

| Variable | Where to get it |
|----------|----------------|
| `VITE_API_URL` | Your Render service URL, e.g. `https://idealoop-api.onrender.com` |

Everything else has a sensible default or is optional.

---

## 1. Backend Variables

### Core

| Variable | Required | Default | Secret | Provider | Purpose |
|----------|----------|---------|--------|----------|---------|
| `NODE_ENV` | Yes | `development` | No | Render | Switches production mode (SSL, logging format, cookie SameSite). Must be `production` on Render. |
| `PORT` | No | `3000` | No | Render | HTTP listen port. Render injects this automatically — do not set it manually. |
| `LOG_LEVEL` | No | `info` | No | Render | Winston log level: `error`, `warn`, `info`, `debug`. |

**How to set on Render**: Dashboard → Your service → Environment → Add environment variable.

---

### Database

| Variable | Required | Default | Secret | Provider | Purpose |
|----------|----------|---------|--------|----------|---------|
| `DATABASE_URL` | **REQUIRED** | — | **Yes** | Render | PostgreSQL connection string. Contains host, port, database name, user and password. |

**Where to get it**: Neon dashboard → your project → Connection Details → select **Pooled connection** → copy the connection string. It looks like:

```
postgresql://idealoop_owner:<password>@ep-xxx.us-east-2.aws.neon.tech/idealoop?sslmode=require
```

**Important**: use the **pooled** endpoint (hostname contains `-pooler` or the connection string has `pgbouncer=true`). Neon's free tier has limited direct connections; pooling handles burst traffic from Render.

---

### Authentication

| Variable | Required | Default | Secret | Provider | Purpose |
|----------|----------|---------|--------|----------|---------|
| `JWT_ACCESS_SECRET` | **REQUIRED** | — | **Yes** | Render | Signs and verifies JWT access tokens. Must be at least 32 characters. |
| `JWT_ACCESS_TTL` | No | `15m` | No | Render | Access token lifetime. Format: `15m`, `1h`. Shorter is safer. |
| `REFRESH_TOKEN_TTL_DAYS` | No | `7` | No | Render | Refresh token lifetime in days. Stored in the database; rotation invalidates the old token. |

**How to generate `JWT_ACCESS_SECRET`**:
```bash
openssl rand -base64 48
```
Copy the output (48 bytes base64-encoded = 64 characters) into Render.

---

### CORS

| Variable | Required | Default | Secret | Provider | Purpose |
|----------|----------|---------|--------|----------|---------|
| `CORS_ORIGINS` | **REQUIRED** in production | `http://localhost:5173` | No | Render | Comma-separated list of allowed frontend origins. The browser's preflight check rejects requests from any unlisted origin. |

**Example**:
```
CORS_ORIGINS=https://idealoop.vercel.app
```

If you have a custom domain on Vercel, include both:
```
CORS_ORIGINS=https://idealoop.vercel.app,https://www.yourdomain.com
```

---

### Demo Mode

| Variable | Required | Default | Secret | Provider | Purpose |
|----------|----------|---------|--------|----------|---------|
| `DEMO_MODE` | No | `false` | No | Render | Shows the demo account picker on the login page. Simulates password-reset emails to the server log instead of sending them. Set `true` for demo/learning deployments. |
| `SEED_DEMO_PASSWORD` | Required for seeding | — | **Yes** | Render (only during seed run) | Password assigned to all demo users when seeding. 10–128 chars, must contain at least one letter and one digit. |

---

### AI Models (Optional)

The AI provider is **optional**. With `LLM_PROVIDER=none` every evaluation is a heuristic estimate clearly labelled as such. After the first seed the provider is managed in Admin → Models.

| Variable | Required | Default | Secret | Provider | Purpose |
|----------|----------|---------|--------|----------|---------|
| `LLM_PROVIDER` | No | `none` | No | Render | AI provider: `gemini`, `grok`, `openrouter`, `openai-compatible`, `anthropic`, `none`. |
| `LLM_MODEL` | No | — | No | Render | Model ID for reasoning tasks (specialist agents, synthesis). E.g. `gemini-2.5-flash`. |
| `LLM_ECONOMICAL_MODEL` | No | — | No | Render | Optional cheaper model for classification and duplicate checks. |
| `LLM_API_KEY_ENV` | No | `ANTHROPIC_API_KEY` | No | Render | **Name** of the env var that holds the API key — not the key itself. E.g. set to `GEMINI_API_KEY` when using Gemini. |
| `GEMINI_API_KEY` | Conditional | — | **Yes** | Render | Google AI Studio API key. Required when `LLM_PROVIDER=gemini` and `LLM_API_KEY_ENV=GEMINI_API_KEY`. Free tier available at aistudio.google.com. |
| `ANTHROPIC_API_KEY` | Conditional | — | **Yes** | Render | Anthropic API key. Required when `LLM_PROVIDER=anthropic`. |
| `LLM_BASE_URL` | Conditional | — | No | Render | Base URL for OpenAI-compatible providers (e.g. Groq: `https://api.groq.com/openai/v1`). |
| `LLM_FALLBACK_PROVIDER` | No | `none` | No | Render | Fallback provider if the primary fails. Only `openai-compatible` or `none`. |
| `LLM_FALLBACK_MODEL` | No | — | No | Render | Fallback model ID. |
| `LLM_FALLBACK_API_KEY_ENV` | No | `LLM_FALLBACK_API_KEY` | No | Render | Name of the env var holding the fallback key. |
| `LLM_FALLBACK_API_KEY` | Conditional | — | **Yes** | Render | Fallback provider API key. |
| `LLM_FALLBACK_BASE_URL` | Conditional | — | No | Render | Fallback provider base URL. |

**Free-tier AI quickstart (Google Gemini)**:
1. Get a free key at [aistudio.google.com/apikey](https://aistudio.google.com/apikey)
2. Set on Render:
   ```
   LLM_PROVIDER=gemini
   LLM_MODEL=gemini-2.5-flash
   LLM_ECONOMICAL_MODEL=gemini-2.5-flash-lite
   LLM_API_KEY_ENV=GEMINI_API_KEY
   GEMINI_API_KEY=<your-key>
   ```

**Free-tier AI quickstart (Groq — OpenAI-compatible)**:
1. Get a free key at [console.groq.com/keys](https://console.groq.com/keys)
2. Set on Render:
   ```
   LLM_PROVIDER=openai-compatible
   LLM_BASE_URL=https://api.groq.com/openai/v1
   LLM_MODEL=llama-3.3-70b-versatile
   LLM_ECONOMICAL_MODEL=llama-3.1-8b-instant
   LLM_API_KEY_ENV=GROQ_API_KEY
   GROQ_API_KEY=<your-key>
   ```

---

### Credential Encryption (Optional)

| Variable | Required | Default | Secret | Provider | Purpose |
|----------|----------|---------|--------|----------|---------|
| `SECRETS_ENCRYPTION_KEY` | No | — | **Yes** | Render | Enables AES-256-GCM encryption of AI provider API keys stored in the database (Admin → Models). Must be exactly 32 bytes, base64-encoded. Without it, keys are stored in plaintext in the database. |

**How to generate**:
```bash
openssl rand -base64 32
```

---

### Embeddings

| Variable | Required | Default | Secret | Provider | Purpose |
|----------|----------|---------|--------|----------|---------|
| `EMBEDDING_PROVIDER` | No | `local` | No | Render | `local` (HuggingFace model) or `none`. **Set to `none` on Render** — the filesystem is ephemeral; the model cannot persist across restarts. The app falls back to labelled text-match duplicate detection. |
| `EMBEDDING_MODEL` | No | `Xenova/all-MiniLM-L6-v2` | No | Render | HuggingFace model name. Only used when `EMBEDDING_PROVIDER=local`. |
| `EMBEDDING_MODEL_PATH` | No | `./models` | No | Render | Local path for the downloaded model weights. Not relevant on Render (`EMBEDDING_PROVIDER=none`). |

---

## 2. Frontend Variables

Frontend variables are prefixed `VITE_` so Vite embeds them in the build bundle at compile time. **Never put secrets in `VITE_*` variables** — they are visible in the browser's source.

| Variable | Required | Default | Secret | Provider | Purpose |
|----------|----------|---------|--------|----------|---------|
| `VITE_API_URL` | **REQUIRED** in production | `""` (empty) | No | Vercel | Absolute URL of the Render backend, e.g. `https://idealoop-api.onrender.com`. When empty the frontend uses a relative `/api/v1` path, which works with the Vite dev-server proxy in local development. |

**Where to set on Vercel**: Dashboard → Your project → Settings → Environment Variables → Add.

**Value**: the Render service URL without a trailing slash:
```
https://idealoop-api.onrender.com
```

---

## 3. Local Development Variables

For local development, copy the root `.env.example` to `.env`:

```bash
cp .env.example .env
```

The minimum local set:

```env
DATABASE_URL=postgresql://idealoop:<password>@localhost:5432/idealoop
JWT_ACCESS_SECRET=<at-least-32-chars>
SEED_DEMO_PASSWORD=DemoPass1
DEMO_MODE=true
NODE_ENV=development
```

The frontend does not need a `.env.local` file in local development — the Vite dev-server proxy routes `/api` to `localhost:3000` automatically.

---

## 4. Variable Security Classification

| Classification | Variables | Storage rule |
|---------------|-----------|-------------|
| **High-secret** | `JWT_ACCESS_SECRET`, `DATABASE_URL`, `GEMINI_API_KEY`, `ANTHROPIC_API_KEY`, `GROQ_API_KEY`, `LLM_FALLBACK_API_KEY`, `SECRETS_ENCRYPTION_KEY`, `SEED_DEMO_PASSWORD` | Render dashboard only. Never in source code, never in `vercel.json`. |
| **Low-secret** | `CORS_ORIGINS`, `VITE_API_URL` | Public URLs — not sensitive, but keep accurate. |
| **Non-secret** | All others | Safe to document publicly. |

---

## 5. Files Created

| File | Purpose |
|------|---------|
| `frontend/.env.example` | Template for frontend variables |
| `backend/.env.example` | Template for backend variables |
| `docs/deployment/environment-variables.md` | This document |

**Rule**: never commit `.env` or `.env.local`. The root `.gitignore` already excludes them (`*.env.*`, `.env`).
