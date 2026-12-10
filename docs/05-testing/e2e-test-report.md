# End-to-End Test Report

Phase 5 — Testing · 2026-12-09
Runner: `e2e/journeys.py` (Python Playwright, Chrome headless, 1440×900). Stack reset before each run with `e2e/reset-stack.sh`: fresh database, migrations, seed, compiled API and built frontend (`vite preview`). Screenshots and `results.json` are in `evidence/e2e/`.

**Test environment.** J1–J6 run with the scripted AI provider enabled (`ALLOW_FAKE_PROVIDER=true`), so AI outputs are test fixtures, not model judgements. J7 runs with no AI provider at all. Real local embeddings are on in both.

Every step acts through the browser and is then checked against the database. A journey fails on any browser console error, page error or HTTP 5xx; other 4xx responses are recorded (none in the final run apart from the expected session probe on the login page).

## Results

| Journey | Role | What it covers | Result | Time |
|---|---|---|---|---|
| J1 | Employee (Neha) | Draft on home, submit, live per-agent progress (AC-07.2), report, criterion calculation (AC-10.3), Security specialist drawer, accept two suggestions, dismiss one (hidden by default, AC-20.2), apply and resubmit → version 2 and new run, history, send to review | PASS | 6.6 s |
| J2 | Reviewer (Arjun) | Queue with Due, AI score and status columns (AC-21.2), similar ideas (IDEA-003), question in discussion, Needs revision review with specific changes and a criterion rating | PASS | 1.5 s |
| J3 | Committee (Priya) | Queue, Finance/HR specialists, no false "categories changed" banner (D-10), committee-only note, decision dialog with nothing pre-selected (AC-28.3), approve with condition and owner, create project → IN_IMPLEMENTATION | PASS | 1.8 s |
| J4 | Implementation owner (Kiran) | Project page with "Impact: planned and realised" and demo-data badge (AC-34.2/34.3), milestone done → progress rises, post update, record measurement (stored as non-demo) | PASS | 2.8 s |
| J5 | Administrator | Add Reviewer role to a user, role permissions, AI health, Security agent: draft → fallback model → test on IDEA-007 → publish v2 with change note | PASS | 3.5 s |
| J6 | Committee + owner | Transparency (capacity-limit reasons), re-run with reason, specialist fails at call time → PARTIAL banner, provider recovers → "Retry Security Agent" → COMPLETE in a new aggregation sequence, history keeps all reports; the owner sees the re-run reason on History (AC-25.3, D-14) | PASS | 3.5 s |
| J7 | Employee, reviewer, committee | No AI provider: submit → labelled heuristic report, signals-only categories, template suggestions (AC-50.1); send to review, approve review, committee approves (AC-50.2) | PASS | 4.1 s |

Times are with the scripted provider, which answers instantly; they measure the app, not a model.

## Test fixtures set outside the UI

Documented in the script; each simulates something the UI rightly does not allow:

- **J5:** a second scripted model is inserted directly, because the test-only provider is (correctly) not offered in the add-model dialog. Adding real providers and models is covered by the API tests.
- **J6:** a new Security agent version is inserted that points at a model behind an unreachable endpoint (published versions are immutable, enforced by a database trigger). "Recovery" moves that model onto the scripted provider.

## Defects found by these journeys

D-08 (needless 403 and a swallowed error on the Reviews tab), D-10 (false "categories changed" banner on every seeded idea), D-12, D-13 and D-14 (display criteria). All are fixed, and each journey now asserts the fix. Details in the [defect log](defect-log.md).

## Not covered

- Real-model content (see the AI test report).
- Other browsers than Chrome; the app was smoke-tested at phone width only for overflow (see the accessibility report).
- The Docker stack: these runs use the compiled API and built frontend directly.
