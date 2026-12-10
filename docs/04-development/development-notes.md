# Development Notes

Phase 4 — Development · 2026-12-08

How the Phase 1–3 design was built, where the build differs from it, and what is not done. Run instructions are in the root `README.md`.

## 1. Code map

| Area | Location | Notes |
|---|---|---|
| Schema | `backend/src/database/migrations/` | `0001` SQL schema (46 tables, enums, indexes, trigger), `0002` calibrated thresholds, `0003` `HEALTH_CHECK` usage purpose, `0004` demo flags on reviews and approvals |
| Seed | `backend/src/database/seed/` | Roles and permissions, departments, settings, 14 fictional users, AI registry from `ai-config.json`, demo scenario (`index.ts`) |
| Common | `backend/src/common/` | Error envelope, request ids, JWT guard, permission guards (`RequirePermissions`, `RequireAnyPermission`) |
| Core | `backend/src/core/` | Settings, audit (secrets scrubbed), notifications (written inside the caller's transaction), SQL helpers |
| Auth, users | `backend/src/modules/auth`, `users` | Login lockout, refresh rotation with reuse detection, role and permission administration |
| Ideas | `backend/src/modules/ideas` | Workflow T1–T17, visibility policy (ADR-027), versions, links, merge, reviewer auto-assignment |
| AI | `backend/src/modules/ai` | Model gateway (retries, repair, fallback, circuit breaker, rate limit, usage log), classification, agent selection, orchestration, aggregation, synthesis, heuristic fallback, duplicates, suggestions |
| AI administration | `backend/src/modules/ai-admin` | Agents and versions, test, publish, lifecycle; providers (encrypted credentials), models, health; categories and coverage; criteria, themes, settings, audit log; dashboard and usage |
| Reviews and decisions | `backend/src/modules/reviews` | Queue, blind review, submit/decline, committee queue and decisions, reminders |
| Comments | `backend/src/modules/comments` | One reply level, mention visibility, reviewers-only, 15-minute edits |
| Implementation | `backend/src/modules/implementation` | Projects, weighted progress, milestones, updates, metrics, measurements, computed attainment (`impact.ts`) |
| Analytics, notifications | `backend/src/modules/analytics`, `notifications` | Approval rate defined once; demo flag in every analytics response; CSV export with formula-injection guard |
| Frontend | `frontend/src/` | `components/` (primitives, AI mark, Loop rail, charts, shell), `features/<area>/` pages, `lib/` API client and auth |

## 2. Decisions taken during development

- **ADR-031**: TypeORM with a hand-written SQL migration instead of Prisma (Prisma's engine download is blocked here).
- **ADR-032**: the Phase 3 six-colour chart palette failed an automated colour check; charts use a validated teal/violet pair.
- **Scripted test provider is gated**: the `FAKE` provider only answers when `NODE_ENV=test` or `ALLOW_FAKE_PROVIDER=true`. In any demo, an evaluation is either from a real model or a labelled heuristic estimate.
- **Health checks are logged calls**: provider health checks go through the gateway and are logged under a new `HEALTH_CHECK` purpose, excluded from evaluation statistics.
- **Agent tests are tied to configuration**: a test execution records the version's configuration hash. Editing a draft after testing means a new test is needed before publishing (or an audited override).
- **Seeded human content is flagged**: reviews, decisions, comments, project updates, metrics and measurements created by the seed carry `is_demo_data`, and the UI shows a "Demo data" badge.
- **Keyword signals match whole words** (with simple plurals), so "app" no longer matches "approval".

## 3. Deviations from the Phase 1–3 specifications

| Spec | Built | Why |
|---|---|---|
| Evaluation-run endpoints take agent ids | They take agent **slugs** | Readable in requests, logs and audit entries; slugs are unique and immutable |
| Reopening a parked idea through the decision endpoint | `POST /ideas/:id/reopen` | A reopen is not a decision and creates no approval row |
| Project cancellation (T17) not given an endpoint | `POST /implementation/projects/:id/cancel` (needs `implementation:assign`) | Needed to implement T17 |
| Agent test for any agent | Evaluators only | System agents have different output contracts; they are covered by the pipeline tests |
| Seeded IDEA-008 with `revision_count = 1` | `0` | The counter counts resubmissions; IDEA-008 awaits its first revision |
| `--reuse-ai-results` on demo reset | Not implemented | A reset always re-runs the pipeline (with no model it takes seconds) |
| Category hints, department priors and custom findings fields editable in the UI | Department priors and custom findings fields are API-only | Time; the API validates both |
| Screens S-14a (evaluation compare), S-34 (provider detail page), S-38 (profile) | Not built as pages | Version score deltas are on the History tab; provider settings are on the Models page; profile and own-password change are missing (password reset works) |
| Manual (pick every specialist) re-run mode in the UI | Automatic and adjusted (hybrid) only | The API supports manual mode |

## 4. Security measures in the build

- Every permission is checked in the API; the UI only hides what the API would refuse. Invisible ideas return 404 so ids cannot be probed; someone else's review also returns 404.
- Access tokens live in memory; the refresh token is an httpOnly, path-scoped cookie (secure in production) with rotation and family revocation on reuse.
- All SQL values are bound parameters; sort fields are whitelisted.
- Provider credentials: environment variable names or AES-256-GCM ciphertext; responses use an explicit column allow-list; audit entries are scrubbed of secret-like keys. Stored credentials are disabled unless `SECRETS_ENCRYPTION_KEY` is a 32-byte key.
- Separation of duties: administrators cannot record decisions; submitters and co-authors cannot review or decide on their own ideas.
- Login lockout after five failures; throttling on auth, agent tests and health checks; helmet headers; CSV export guards against formula injection.

## 5. Verification done in Phase 4

| Check | Result |
|---|---|
| Backend tests (`npm test`) | **113 passing**: 21 unit (engine, impact), 92 integration across auth/ideas, AI pipeline, AI admin, full lifecycle workflow and seed |
| Frontend | Type check clean, production build passes, 8 component tests passing |
| Lint | ESLint clean on backend `src` and `test` |
| Compiled path | `node dist/database/migrate.js` and `node dist/database/seed/index.js` run on a fresh database |
| Seed | Places the eight sample ideas at their documented stages; real MiniLM embeddings link IDEA-001/002/003 as related (cosine 0.44–0.50), none as duplicates |
| Browser check | Signed in as employee, reviewer, committee, owner and admin; screens rendered with seeded data and no page errors; submitted IDEA-004 through the form and saw the labelled heuristic evaluation |
| Docker | Compose file validates; **images not built** (no Docker daemon in this environment) |

## 6. Known limitations

- **No real model was called.** No API key is available here, so the Anthropic and OpenAI-compatible adapters are exercised only through the gateway logic with the scripted test provider. The first run against a real model should be watched in Phase 5 (prompt sizes, structured-output parsing, latency).
- Email is simulated: notifications are in-app; "email" is a log line. Password-reset links are therefore not delivered.
- Reminders (review due, milestone due, parked revisit) run as in-process cron jobs; with several backend instances they would need a lock.
- The frontend has component tests only; end-to-end tests are planned for Phase 5.
- The production bundle is about 960 kB before gzip (split into three chunks); route-level code splitting is a possible improvement.
