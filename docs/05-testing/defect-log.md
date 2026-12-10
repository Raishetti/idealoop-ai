# Defect Log

Phase 5 — Testing · 2026-12-09

Severity: **Major** breaks a requirement or misleads users; **Minor** limited impact or a tooling gap. Every fixed defect has a regression test or an end-to-end assertion that failed before the fix.

## Defects

| ID | Severity | Found by | Defect | Fix | Verified by | Status |
|---|---|---|---|---|---|---|
| D-01 | Major | Acceptance suite (AC-20.1) | Applying accepted suggestions updated the text but did not create a new version or start a new pipeline run. | `applySuggestions` updates the fields, marks suggestions APPLIED and writes the audit entry in one transaction (row-version guarded), then resubmits through `IdeasService.submit`. Returns 202. | `acceptance.int-spec.ts` AC-20.1; J1 steps 7–8 (version 2, new run) | Fixed |
| D-02 | Major | Acceptance suite (AC-22.1, AC-36.1) | `ReviewSubmitDto` and `CreateAgentDto` inherited optional fields, so a review could be submitted without a recommendation or feedback, and an evaluator agent created without responsibilities, instructions or criteria. | Both DTOs are standalone classes with the required fields declared required. | `acceptance.int-spec.ts` AC-22.1 and agent creation cases | Fixed |
| D-03 | Major | Acceptance suite (AC-16.1) | `GET /ideas/compare` was captured by `GET /ideas/:id` and returned 400, so comparison never worked. | The id route is constrained to a UUID pattern. | `acceptance.int-spec.ts` AC-16.1 | Fixed |
| D-04 | Minor | Acceptance suite (AC-19.1) | Model-produced suggestions with no `sourceAgents` were shown without attribution. | Model rows without sources are attributed to the improvement synthesizer. | `acceptance.int-spec.ts` AC-19.1 | Fixed |
| D-05 | Minor (quality) | AI test set | Signals-only classification (used when no classifier model is available) misses secondary categories: golden primary category for 5 of 8 samples; IDEA-007 gets one category instead of three; IDEA-001 and IDEA-004 miss Infrastructure and Development. Every weighted criterion is still covered (baseline and coverage agents) and uncertain cases go to HYBRID, as designed. | Not fixed: tuning keywords against eight samples would only fit the test data. Needs a labelled set of real ideas or the classifier model. A regression floor (≥ 5 of 8) guards against getting worse. | `ai-quality.int-spec.ts` routing invariants; `evidence/routing-signals-only-lexical.json`, `evidence/classification-signals-only-real-embeddings.json` | Open (deferred) |
| D-06 | Minor | Security suite | Employees received `agentVersion` and `latencyMs` for each specialist, which api-design reserves for `ai:execution_details`. Nothing secret, but it contradicted the specification. | Fields moved behind the permission in the evaluation and run views; the UI handles their absence. | `security.int-spec.ts` "the submitter sees the report without models…" | Fixed |
| D-07 | Minor | Security suite | A `SECRETS_ENCRYPTION_KEY` of the wrong length was silently treated as "no key": encrypted credential storage just showed as unavailable, with no reason given. | The environment schema rejects a malformed key at startup with a clear message. | Startup validation (`config/env.ts`) | Fixed |
| D-08 | Minor | E2E J1 | The Reviews tab requested the admin criteria list for every viewer, so submitters always triggered a 403; the error was swallowed with `.catch(() => [])`, so for a reviewer a failure would have hidden the criterion ratings without explanation. | The query moved into the review form (reviewers only); a failure shows a visible notice. | J1 runs with no 4xx responses | Fixed |
| D-09 | Minor | Error-handling review during E2E | `GET /ideas/:id/categories` turned every error into an empty list with 200, including database errors and ideas the caller cannot see. | New `activeCategories` checks visibility and lets errors propagate. | `security.int-spec.ts` (404 for an invisible idea) | Fixed |
| D-10 | Major (demo) | E2E J3 | The seed back-dated ideas, evaluations and runs but not category assignments, so all seven seeded ideas showed a false "Categories changed after this evaluation" banner. | Back-dating also shifts category assignments, similarities and links. | `seed.int-spec.ts` (no assignment newer than the current evaluation); J3 asserts no banner | Fixed |
| D-11 | Minor (accessibility) | Accessibility audit | The skip link did not move keyboard focus, because `<main>` was not focusable. | `<main tabIndex={-1}>` without a visible outline. | `e2e/a11y.py` keyboard check | Fixed |
| D-12 | Minor | Traceability (AC-20.2) | Dismissed suggestions were always shown; there was no filter. | Hidden by default with a "Show dismissed (n)" checkbox. | J1 step 7 | Fixed |
| D-13 | Minor | Traceability (AC-21.2) | The review queue showed the AI score without its report status, so a partial or heuristic score looked complete. | Queue API returns the current report status; the score cell shows a badge when it is not COMPLETE. | J2 queue columns; API field | Fixed |
| D-14 | Minor | Traceability (AC-25.3) | Run history with re-run reasons was only on the Transparency tab, which needs `ai:execution_details`, so the idea's owner could not see why their evaluation was re-run. | `RunHistory` component also shown on the History tab for everyone who can see the idea (the API already allowed it). Its query errors are now shown instead of rendering nothing. | J6 final step (owner sees the reason) | Fixed |
| D-15 | Minor (tooling) | Final lint run | The frontend `lint` script had no ESLint installed and no configuration. | ESLint 8 with typescript-eslint and React hooks rules, matching the backend. Lints clean. | `npm run lint` in `frontend/` | Fixed |

## Observations (not defects, or accepted)

| ID | Observation | Disposition |
|---|---|---|
| O-01 | After submitting, the status rail still says "Draft" for a moment until the idea refetches; the pipeline panel is already live. | Cosmetic; left as is. |
| O-02 | Account lockout (423 after 5 failures) reveals that an account exists, since unknown emails always get 401. | Inherent to the documented lockout (api-design); accepted residual risk. Login timing is equalised and messages are identical otherwise. |
| O-03 | With the real embedding model, IDEA-001 vs IDEA-007 scores 0.404 against the 0.41 related threshold: correct, but only 0.006 of margin. The weakest true pair (001–003) has 0.031. | Recalibrate when real ideas are available (embedding-calibration). |
| O-04 | A paraphrase of IDEA-001 using different vocabulary is caught by embeddings (0.444) but not by the lexical fallback (0.176 < 0.2). | Expected limit of lexical-only mode, which applies only when the embedding model is missing. |
| O-05 | Initial download is 271 KB gzipped, including the 105 KB chart library for every user. | No budget is set; route-level lazy loading of analytics, projects and admin is the recommended next step. |
| O-06 | A similarity shared by two back-dated seed ideas is shifted twice, so its date is earlier than intended. | Display only; no logic uses it. |
| O-07 | The ESM-only embedding library cannot load inside Jest, so real-embedding checks run through the compiled app (`backend/scripts/routing-probe.mjs`). Jest suites use the lexical fallback. | Documented in the AI test report. |
| O-08 | AC-28.2 and AC-31.2 name 403 and 409; the API returns 422 codes from the api-design error catalogue. | Behaviour correct; the criterion text should be updated. |
| O-09 | One backend lint warning: `any` for the evaluation row in `ai-query.service.ts`. | Left as a warning. |
| O-10 | Accessibility is checked with axe and scripted keyboard tests; no screen-reader session was run. | Recommended before production use. |
