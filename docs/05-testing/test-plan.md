# Test Plan

Phase 5 — Testing · 2026-12-09

## Objective

Show that IdeaLoop AI meets the acceptance criteria and non-functional requirements from Phases 1–2, find and fix defects, and state plainly what could not be verified in this environment.

## Scope and levels

| Level | Tool | Where | Report |
|---|---|---|---|
| Unit | Jest | `backend/src/**/*.spec.ts` | integration-test-report |
| API integration | Jest + supertest, real PostgreSQL | `backend/test/*.int-spec.ts` | integration-test-report |
| Frontend components | Vitest + Testing Library | `frontend/src/**/*.test.tsx` | integration-test-report |
| AI test set | Jest suites + compiled-app probe with the real embedding model | `ai-quality.int-spec.ts`, `scripts/routing-probe.mjs` | ai-test-report |
| Security | Jest, route inventory from metadata | `security.int-spec.ts` | security-test-report |
| End to end | Python Playwright, Chrome | `e2e/journeys.py` | e2e-test-report |
| Accessibility | axe-core + keyboard scripts | `e2e/a11y.py` | accessibility-performance-report |
| Performance | autocannon; job timings | `e2e/perf-api.js` | accessibility-performance-report |

Traceability from every acceptance criterion to its tests: [acceptance-traceability.md](acceptance-traceability.md). Defects and observations: [defect-log.md](defect-log.md).

## Environments

- **Test database** `idealoop_test`, reset per suite.
- **E2E stack** `idealoop_demo`, recreated, migrated and seeded by `e2e/reset-stack.sh` before every run; compiled API on :3000, built frontend on :4173.
- **AI:** scripted test provider (only in tests or with `ALLOW_FAKE_PROVIDER=true`); a no-provider stack for J7; the real local embedding model all-MiniLM-L6-v2. No language-model key is available.
- **Data:** fictional only (Northwind demo company, the eight sample ideas). Seeded human content is flagged as demo data.

## Entry and exit criteria

- Entry: Phase 4 approved; migrations and seed run on an empty database.
- Exit: all automated suites pass; every acceptance criterion has evidence or is listed as outstanding with a reason; every Major defect fixed; open defects justified.

## Outcome

Met. 204 backend and 8 frontend tests pass, 7 of 7 journeys pass, 0 axe violations, API well inside its budget. 15 defects found: 14 fixed, 1 deferred (D-05, signals-only classification accuracy). 98 of 101 acceptance criteria have automated evidence.

## Outside this environment

1. **Real language model:** AC-10.5, AC-19.2, AC-R.1, the model parts of five more criteria, and the 45 s pipeline target.
2. **Docker:** images are written but were not built (no Docker daemon); the compose file validates.
3. **Screen reader, other browsers, dependency audit, external penetration test.**

To run everything: `npm test` in `backend/` and `frontend/`; `e2e/reset-stack.sh <env-file>` then `python3 e2e/journeys.py`, `python3 e2e/a11y.py`, and `node e2e/perf-api.js` (see each script's header).
