# Accessibility and Performance Report

Phase 5 — Testing · 2026-12-09
Targets: **NFR-10** keyboard navigable, WCAG 2.1 AA contrast, labelled controls; **NFR-08** non-AI API p95 < 300 ms at demo scale, AI pipeline p95 ≤ 45 s.

## Accessibility

Runner: `e2e/a11y.py` (axe-core 4 with the WCAG 2.0/2.1 A and AA rule sets, plus scripted keyboard checks), against the freshly seeded stack. Results: `evidence/a11y/results.json` and screenshots.

**axe: 0 violations on 13 screens**, covering every role: login, employee home, idea form, idea evaluation, review queue, review form, committee queue, transparency, project, analytics, admin users, AI dashboard, categories.

| Keyboard check | Result |
|---|---|
| First Tab on login reaches a form control | ✓ |
| First Tab in the app is the "Skip to content" link | ✓ |
| Skip link moves focus to the main region | ✓ (failed before D-11 was fixed) |
| A focused button shows a focus indicator | ✓ |
| A modal traps focus over 25 Tab presses | ✓ |
| Escape closes the modal | ✓ |
| Focus returns to the button that opened it | ✓ |
| Tab lists respond to arrow keys | ✓ |

**Phone width (390 px):** no horizontal overflow on the employee home and idea detail screens.

**Limits:** automated rules catch only part of WCAG. No screen-reader session was run (O-10); that is recommended before production use. The chart palette was validated for colour-vision deficiency in Phase 4 (ADR-032).

## Performance

### API latency (NFR-08)

`e2e/perf-api.js` (autocannon): 10 concurrent connections for 10 s per endpoint, against the seeded demo data, compiled API on one Node process, PostgreSQL on the same machine. The per-client rate limit was switched off for this run only (it would otherwise cap the load at 300 requests a minute). Milliseconds; autocannon reports p90 and p97.5, which bracket p95.

| Endpoint | Requests | Errors | p50 | p90 | p97.5 | p99 | max |
|---|---|---|---|---|---|---|---|
| GET /ideas (committee list) | 6,912 | 0 | 13 | 19 | 25 | 33 | 66 |
| GET /ideas/:id | 4,606 | 0 | 21 | 29 | 34 | 40 | 67 |
| GET /ideas/:id/evaluations/current | 4,499 | 0 | 21 | 31 | 37 | 41 | 81 |
| GET /ideas/:id/similarities | 17,995 | 0 | 5 | 8 | 10 | 13 | 41 |
| GET /dashboard/me (employee) | 8,956 | 0 | 10 | 15 | 18 | 22 | 38 |
| GET /analytics/summary | 13,423 | 0 | 6 | 10 | 14 | 16 | 65 |
| GET /analytics/impact | 11,280 | 0 | 8 | 13 | 16 | 18 | 60 |
| GET /notifications | 12,744 | 0 | 7 | 10 | 13 | 15 | 36 |

**Result: pass.** The slowest p97.5 is 37 ms against a 300 ms p95 budget. Demo scale means a few dozen ideas; behaviour with thousands of ideas was not measured.

### AI pipeline (NFR-08)

Measured from the jobs recorded during the E2E runs, with the scripted provider (instant answers) and the real local embedding model: **median 110 ms, p95 512 ms, maximum 647 ms over 7 runs**. That is the platform's own overhead: classification, selection, scheduling, validation, aggregation, duplicates and suggestions.

The 45 s target depends on model latency. With the default concurrency of 4, a six-specialist run makes about three sequential model rounds (classification, two waves of specialists, synthesis, suggestions in parallel), so it meets 45 s if a single model call stays under about 10 s at p95. **Not verified: needs a real model.**

### Frontend bundle

Production build: 271 KB gzipped in total (main 122 KB, charts 105 KB, CSS and vendor the rest), all loaded on first visit. No budget is set. Recommendation (O-05): lazy-load the analytics, project and admin routes so that employees do not download the chart library on their first screen.
