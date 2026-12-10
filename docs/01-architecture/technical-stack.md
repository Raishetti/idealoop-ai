# Technical Stack

Phase 1 — Architecture · Draft for approval · 2026-12-08

Each preferred technology from the brief was checked against the requirements. The verdict is **Adopt**, **Adopt (modified)**, **Replace** or **Defer** (not needed now; there is a documented path to add it later).

## 1. Summary

| Layer | Choice | Verdict |
|---|---|---|
| Frontend framework | React 18 + TypeScript 5 + Vite 5 | Adopt |
| Styling | Tailwind CSS 3 + small in-house component library (Radix UI primitives for accessible dialogs, menus, popovers, tabs) | Adopt (modified) |
| Server state | TanStack Query v5 | **Replaces** Redux Toolkit (see §3) |
| Client state | React Context (auth session, theme) + local component state | Adopt |
| Routing | React Router v6 (data routers, lazy routes) | Adopt |
| Forms | React Hook Form + Zod (`@hookform/resolvers`) | Adopt |
| Charts | Recharts | Added |
| Icons | lucide-react | Added |
| Backend | Node 22 LTS + NestJS 10 + TypeScript | Adopt |
| API style | REST, `/api/v1`, OpenAPI via `@nestjs/swagger` | Adopt |
| ORM / migrations | **Prisma 5** (raw SQL for pgvector operations) | Adopt (Prisma chosen over TypeORM) |
| Database | PostgreSQL 16 + pgvector | Adopt |
| Vector store | pgvector inside the same database | Adopt (no separate vector DB) |
| Validation | class-validator / class-transformer (DTOs); Zod (AI output, env config) | Adopt |
| Auth | `@nestjs/jwt` + `@nestjs/passport` (passport-jwt), argon2 | Adopt |
| LLM | Provider-neutral `ModelClient` + database model registry; adapters: Anthropic (`@anthropic-ai/sdk`), OpenAI-compatible (`openai` SDK), Fake (tests). Each agent selects its own model and fallbacks | Adopt (extended for multi-agent) |
| Multi-agent orchestration | Plain NestJS services + `p-limit` (concurrency) + small in-house token-bucket rate limiter | Added |
| Scheduling | `@nestjs/schedule` (review deadlines, hybrid auto-start, health checks, retention) | Added |
| Secrets at rest (optional) | Node `crypto` AES-256-GCM with `SECRETS_ENCRYPTION_KEY` | Added (no new dependency) |
| Embeddings | Provider abstraction; default local `Xenova/all-MiniLM-L6-v2` via `@huggingface/transformers` (384-dim, CPU, no key); OpenAI embeddings optional; lexical TF-IDF fallback | Adopt |
| Async processing | In-process domain events + DB-backed `ai_jobs` table | **Redis deferred** |
| Logging | Winston (`nest-winston`), JSON format | Adopt |
| Testing (backend) | Jest + Supertest; Testcontainers-free approach: dedicated test database in the same Postgres container | Adopt |
| Testing (frontend) | Vitest + React Testing Library + MSW | Added |
| E2E | Playwright | Added |
| Containers | Docker + docker compose | Adopt |
| Lint / format | ESLint (typescript-eslint) + Prettier, shared config | Adopt |
| Security middleware | helmet, `@nestjs/throttler`, CORS allow-list | Added |
| Markdown sanitising | `react-markdown` + `rehype-sanitize` (comments only) | Added |

## 2. Frontend

**React + TypeScript + Vite** — Vite gives fast dev startup and simple builds. TypeScript types for API contracts are shared by convention (frontend `types.ts` per feature, mirroring backend DTOs; generation from OpenAPI with `openapi-typescript` is an option in Phase 4 if drift becomes a problem).

**Tailwind CSS** — Fits a custom enterprise design system (Phase 3) without fighting a component library's look. Design tokens (colours, radius, shadows, spacing) become the Tailwind theme. **Radix UI primitives** (unstyled) are added only for components where accessibility is hard to get right by hand: Dialog, DropdownMenu, Popover, Tabs, Tooltip, Toast. This is the one deliberate addition to the brief's list: it serves NFR-10 (accessibility) directly.

**React Router v6** — Lazy-loaded route modules per feature; a `<RequirePermission>` wrapper for protected routes. The frontend check is only for UX; the backend enforces it (Global rule 12).

**React Hook Form + Zod** — The same Zod schema drives validation messages and the TypeScript type for each form.

**Recharts** — Enough for bar/line/donut/stacked charts on the analytics dashboard; declarative and React-friendly.

## 3. State management: why not Redux Toolkit

The brief lists "Redux Toolkit or an appropriate state management solution". An inventory of the state the app will hold:

| State | Example | Best fit |
|---|---|---|
| Server data (≈90%) | ideas, evaluations, reviews, notifications, dashboards | TanStack Query (caching, refetch, polling for AI job status, optimistic updates) |
| Session | current user, roles, permissions, access token | React Context |
| UI | open modal, active tab, filters | component state / URL search params (filters in the URL make views shareable) |

There is no complex, cross-cutting client-only state that would justify Redux. TanStack Query also handles the key UX need here: **polling an idea's AI job status** until evaluation finishes. RTK Query could do the same, but would add Redux boilerplate for no gain. Decision recorded as ADR-008. If a future need arises (e.g. offline drafts), Zustand is the lightweight addition.

## 4. Backend

**NestJS** — A good fit for the modular architecture: modules, DI, guards, interceptors, pipes and first-class Swagger. Its conventions also make RBAC (guards + decorators) and the consistent response envelope (interceptor + filter) straightforward.

**REST + Swagger** — CRUD-heavy domain with clear resources; REST is simple to test with Supertest and to demo via Swagger UI at `/api/docs`. GraphQL was considered and rejected: no benefit at this scale, more surface to secure.

## 5. Prisma vs. TypeORM

| Criterion | Prisma | TypeORM |
|---|---|---|
| Type safety of queries | Generated, end-to-end types | Partial; query builder results often `any` |
| Migrations | `prisma migrate` — SQL files, reviewable, reliable | Generated migrations are workable but historically flaky with complex diffs |
| pgvector | `Unsupported("vector")` column + `$queryRaw` for similarity | No native type either; raw queries needed |
| Transactions | `$transaction` (interactive) | QueryRunner / `@Transaction` |
| NestJS fit | Simple `PrismaService` | Native `@nestjs/typeorm` module |
| Learning curve / readability | Single schema file, very readable | Entity decorators spread across files |

**Decision: Prisma** (ADR-003). Both need raw SQL for vectors; Prisma wins on type safety and migration reliability, which matter most for a rapidly built but credible demo. Custom SQL (enabling `vector` extension, CHECK constraints, partial indexes) goes into Prisma migration SQL files.

## 6. Database: PostgreSQL 16 + pgvector

- Relational data with strong integrity needs (state machine, FKs, constraints) → PostgreSQL.
- Embeddings live next to ideas → no second datastore to run, back up or keep in sync (ADR-004).
- At demo scale exact cosine search (`ORDER BY embedding <=> $1`) over < 1,000 rows is a few milliseconds; an HNSW index can be added later with one migration.
- Local machine lacks the pgvector extension, so Postgres runs from `pgvector/pgvector:pg16`. If the extension cannot be created at all, the duplicate service falls back to computing cosine similarity in application code over embeddings stored as `float8[]` (feature-flagged; same results at demo scale).

## 7. AI integration

| Concern | Choice | Reason |
|---|---|---|
| LLM default | Anthropic Claude (model configured via `LLM_MODEL`) | Strong structured-output and reasoning quality; tool-use/JSON mode for schema-shaped output |
| LLM alternative | OpenAI-compatible adapter (`LLM_BASE_URL`) | Covers OpenAI, Azure OpenAI, and local servers such as Ollama / LM Studio |
| Embeddings default | Local MiniLM via transformers.js | Works with no API key and no network after first model download; deterministic → reproducible tests. Model files are cached into the backend image at build time so the demo does not depend on a download |
| Embeddings alternative | OpenAI `text-embedding-3-small` (or any OpenAI-compatible endpoint) | Higher quality if a key is present |
| Fallback | Heuristic evaluator + TF-IDF cosine similarity + rule-based suggestions | Platform keeps working when providers are down (NFR-03) |
| Output validation | Zod schemas, converted to JSON Schema for the provider | One schema = runtime check + TS type + provider instruction |
| Prompt management | Two layers: versioned framing templates and output schemas in code; agent instructions in immutable database agent versions | Admin-configurable agents without risking parsing or safety (ADR-019, supersedes ADR-007) |
| Multi-agent evaluation | Category classification → agent selection → concurrent agent execution → deterministic aggregation | See [ai-orchestration-architecture.md](ai-orchestration-architecture.md) |

Details: [ai-architecture.md](ai-architecture.md).

## 8. Async processing: Redis deferred

The AI pipeline takes several seconds, so it must not block the submit request. Options considered:

1. **BullMQ + Redis** — robust queue, retries, separate worker. Adds a service to run and monitor.
2. **In-process events + DB job table** — the submit request commits the idea, emits `idea.submitted`, returns `202`-style response with job ID; a listener runs the pipeline and updates `ai_jobs`. On boot, jobs stuck in `RUNNING` / `PENDING` are re-queued.

**Decision: option 2** for the demo (ADR-006). Caching is also not needed: dashboard aggregates over < 1,000 rows are fast in Postgres. The `AiJobRunner` interface is isolated so swapping to BullMQ later touches one class. Redis is therefore **not** introduced, per the brief's rule against unnecessary technologies.

## 9. Testing tools

| Level | Tool |
|---|---|
| Backend unit | Jest, with mocked Prisma and the `FAKE` model adapter (scripted per-agent outcomes) |
| Backend integration | Jest + Supertest against a real Postgres test database (migrations applied, seeded per suite) |
| Frontend unit/component | Vitest + React Testing Library; MSW for API mocks |
| End-to-end | Playwright against the docker compose stack, using the fallback AI provider for determinism plus a smaller tagged suite against the real provider |
| AI quality | Golden-set tests on the 8 sample ideas (expected relationships, clarity flags, score ordering bands) |

## 10. Versions (pinned at Phase 4 start)

Exact versions will be pinned in `package.json` at project initialisation and recorded in `docs/04-development/`. Major versions above are targets; if a major release has changed by then, the latest stable major is used and noted.

## 11. Explicitly not used

| Technology | Reason |
|---|---|
| Redux Toolkit | Server state dominates; TanStack Query covers it (ADR-008) |
| Redis / BullMQ | Not needed at demo scale (ADR-006) |
| Separate vector DB (Pinecone, Qdrant…) | pgvector suffices; one datastore (ADR-004) |
| GraphQL | No benefit for this domain/scale |
| WebSockets / Socket.IO | Polling (notifications 30 s, AI job 2 s) is adequate; SSE is the upgrade path |
| LangChain / LlamaIndex | Thin custom abstraction is clearer and easier to test for well-defined, schema-bound tasks |
| Agent frameworks (LangGraph, CrewAI, AutoGen) / workflow engines (Temporal) | Agents here are independent, single-call, schema-bound evaluators with deterministic aggregation; a framework would add opacity and dependencies without enabling anything required (ADR-021, ADR-025) |
| External secrets manager (Vault, cloud KMS) | Out of scope for a local demo; env references + optional AES-GCM cover the requirement, and the `CredentialResolver` seam allows a secrets manager later (ADR-024) |
| Kubernetes | Local docker compose is the demo target |
