# IdeaLoop AI

An innovation management platform for InnovateX 2026. Employees submit ideas; a team of AI specialists evaluates each one; reviewers and an innovation committee decide; approved ideas are delivered as projects whose impact is measured. **AI advises, people decide**: no AI output approves or rejects anything.

All people, departments and records in the demo are fictional ("Northwind Labs"). The eight sample ideas come verbatim from the problem statement.

## What is in the box

| Part | Stack |
|---|---|
| `backend/` | NestJS 10, TypeScript, PostgreSQL 16 + pgvector, TypeORM migrations, zod, JWT with rotating refresh cookie |
| `frontend/` | React 18, Vite, TypeScript, Tailwind (design tokens), TanStack Query, React Router, React Hook Form + zod, Recharts |
| `docs/` | Phase 1–4 documents: architecture, requirements, design, development notes and project status |

Key behaviours:
- **Multi-agent evaluation**: the idea is classified into categories, the matching specialists (DBA, Security, QA, Business impact, …) run in parallel, and a deterministic aggregation combines their ratings with a score range, confidence and conflicts. Agents, models, categories and weights are managed in the admin area, with versioning, testing and audit.
- **Honest fallbacks**: without an AI model, every evaluation is labelled a *heuristic estimate*; without the embedding model, duplicate detection uses a labelled text-match fallback. Partial results are marked partial.
- **Workflow**: draft → submitted → AI evaluated → under review (blind) → committee → approved / rejected / parked / revision → implementation → completed, with authorisation enforced in the API.

## Run it with Docker

```bash
cp .env.example .env          # set POSTGRES_PASSWORD, JWT_ACCESS_SECRET, SEED_DEMO_PASSWORD
docker compose up -d --build
docker compose run --rm models              # optional: download the local embedding model once
docker compose run --rm seed                # fictional demo data; runs the AI pipeline on the sample ideas
```

Open http://localhost:8080 and sign in as any `@northwind.demo` user (the sign-in page lists them in demo mode) with your `SEED_DEMO_PASSWORD`. To start over: `docker compose run --rm -e SEED_ARGS=--reset seed`.

> The Docker images were written but could not be built in the development environment (no Docker daemon). Everything else below was run and tested.

## Run it locally

Requirements: Node.js 20+, PostgreSQL 16 with the `vector`, `citext` and `pgcrypto` extensions.

```bash
# backend
cd backend
npm ci
export DATABASE_URL=postgresql://idealoop:<password>@localhost:5432/idealoop
export JWT_ACCESS_SECRET=$(openssl rand -base64 48) SEED_DEMO_PASSWORD='choose-a-demo-password-1'
npm run migrate:deploy
npm run seed                 # or: npm run demo:reset
npm run models:prepare       # optional, local embedding model
DEMO_MODE=true npm run start:dev    # http://localhost:3000/api/v1, Swagger at /api/docs

# frontend (proxies /api to :3000)
cd ../frontend
npm ci
npm run dev                  # http://localhost:5173
```

### Connecting an AI model

Set `LLM_PROVIDER=anthropic`, `LLM_MODEL=<model id>` and the key variable (`ANTHROPIC_API_KEY` by default) **before seeding**, or add a provider and model later in **Admin → Models** and assign them to agents in **Admin → AI agents** (test, then publish). An OpenAI-compatible gateway works the same way (`LLM_PROVIDER=openai-compatible`, `LLM_BASE_URL`). Keys are read from the environment, or stored encrypted when `SECRETS_ENCRYPTION_KEY` is set; they are never returned by the API or logged.

## Tests

```bash
cd backend
createdb idealoop_test   # with the three extensions; or set TEST_DATABASE_URL
npm test                 # 113 tests: unit + integration (auth, ideas, AI pipeline, AI admin, workflow, seed)
cd ../frontend && npm test && npm run build
```

Integration tests use a scripted, test-only model provider. It is disabled outside `NODE_ENV=test` (or an explicit `ALLOW_FAKE_PROVIDER=true`), so scripted output can never appear as AI in a demo.

## Documentation

- `docs/PROJECT_STATUS.md`: phase status, decisions, open items
- `docs/01-architecture/`: architecture, API design, database, AI orchestration, ADRs
- `docs/02-information-gathering/`: requirements, business rules, acceptance criteria, sample-data analysis
- `docs/03-design/`: design system, screens, components, journeys
- `docs/04-development/`: how it was built, deviations, embedding calibration
