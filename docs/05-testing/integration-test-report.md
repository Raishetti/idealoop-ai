# Integration and Unit Test Report

Phase 5 — Testing · 2026-12-09
Backend: Jest with two projects, `unit` and `integration`. Integration suites start the real Nest application against PostgreSQL 16 + pgvector (`idealoop_test`), reset the database before each suite and call the HTTP API with supertest. Frontend: Vitest component tests.

## Final run

| Suite | Tests | Result | What it covers |
|---|---|---|---|
| `test/auth-ideas.int-spec.ts` | 15 | ✓ | Login, refresh, lockout, users, drafts, versions, submit, visibility, status history |
| `test/ai-pipeline.int-spec.ts` | 19 | ✓ | Classification, selection, multi-agent run, aggregation, synthesis, heuristic fallback, duplicates, suggestions, re-runs |
| `test/ai-admin.int-spec.ts` | 26 | ✓ | Agent versions, test-before-publish, lifecycle, providers, encrypted credentials, models, categories, criteria, settings, audit |
| `test/workflow.int-spec.ts` | 27 | ✓ | Reviews (blind), comments, committee decisions, projects, milestones, measurements, notifications, analytics |
| `test/seed.int-spec.ts` | 6 | ✓ | Demo seed through the real services; demo flags; back-dating consistent (D-10) |
| `test/acceptance.int-spec.ts` | 33 | ✓ | Acceptance criteria not covered elsewhere (Phase 5) |
| `test/demo-off.int-spec.ts` | 1 | ✓ | Demo accounts hidden when `DEMO_MODE=false` |
| `test/ai-quality.int-spec.ts` | 20 | ✓ | AI test set (see ai-test-report) |
| `test/security.int-spec.ts` | 28 | ✓ | Security tests (see security-test-report) |
| `src/modules/ai/engine/engine.spec.ts` | 17 (29 cases) | ✓ | Selection incl. golden parity, aggregation, clarity gate, grounding, lexical similarity |
| `src/modules/implementation/impact.spec.ts` | 5 | ✓ | Progress and impact attainment |
| **Backend** | **204** | **all pass** | 11 suites |
| Frontend `src/components/ui/ui.test.tsx` | 8 | ✓ | Primitives, score with range, status rail |

Static checks: backend and frontend type checks clean; frontend ESLint clean (configured in this phase, D-15); backend ESLint 0 errors, 1 warning (O-09); frontend production build passes.

Phase 4 ended with 113 backend tests; Phase 5 added 91, mostly in the acceptance, AI and security suites.

## Defects

The integration suites found D-01 to D-04, D-06, D-07 and D-09. All are fixed with regression tests; see the [defect log](defect-log.md).

## Notes

- Integration suites run with `--forceExit` because the embedding loader keeps a handle open after the app closes.
- Inside Jest the embedding model cannot load (ESM-only library), so these suites use the lexical fallback; real-embedding checks run through the compiled app (O-07).
- The scripted AI provider is used throughout; it is refused outside tests unless explicitly allowed.
