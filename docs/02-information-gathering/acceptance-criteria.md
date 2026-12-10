# Acceptance Criteria

Phase 2 — Information Gathering · Draft for approval · 2026-12-08

Criteria are numbered by story (AC-07.2 = second criterion of US-07). Each is testable; the test level is marked: **U** unit · **I** API integration · **F** frontend · **E** end-to-end · **A** AI test set (Phase 5 reports). Sample ideas are used as fixtures wherever possible.

## 1. Access (E1)

| AC | Criterion | Level |
|---|---|---|
| AC-01.1 | Given valid credentials, login returns an access token and refresh cookie and the user lands on their role's home screen | I, E |
| AC-01.2 | 5 failed attempts lock the account for 15 min; the error does not reveal whether the email exists | I |
| AC-01.3 | A deactivated user cannot log in | I |
| AC-02.1 | Forgot-password always returns the same response; a reset link (logged in demo mode) expires after 30 min and works once | I |
| AC-03.1 | The role switcher appears only when `DEMO_MODE=true` | F, I |
| AC-04.1 | An admin can create a user, assign roles and deactivate them; a non-admin gets 403 | I |
| AC-04.2 | Removing the last admin role is rejected | I |

## 2. Submission and tracking (E2)

| AC | Criterion | Level |
|---|---|---|
| AC-05.1 | A draft saves with only a title and is invisible to every other user, including admins (404 by id) | I |
| AC-05.2 | Submitting without description, expected impact or department returns 400 with field errors; the form shows them inline | I, F |
| AC-06.1 | Typing IDEA-002's text as a new draft shows IDEA-001 and IDEA-003 as similar (given visibility) within 2 s | E, A |
| AC-06.2 | A similar idea the user cannot see appears only as a restricted preview (code, title, department, status, similarity) | I |
| AC-07.1 | Submit returns 202; the idea is SUBMITTED; a version snapshot exists | I |
| AC-07.2 | The idea page shows per-agent progress, updating at least every 2 s, then the report when AI_EVALUATED | F, E |
| AC-08.1 | "My ideas" lists only visible ideas with status, score (or "pending"), next step; filters by status work | I, F |
| AC-08.2 | The history tab shows every transition with actor, time and reason | I, F |
| AC-09.1 | Editing in AI_EVALUATED and resubmitting does not increase `revision_count`; resubmitting from NEEDS_REVISION does | I |
| AC-09.2 | Withdraw is available only in AI_EVALUATED, UNDER_REVIEW, NEEDS_REVISION, requires a reason and closes open reviews | I |

## 3. AI evaluation (E3)

| AC | Criterion | Level |
|---|---|---|
| AC-10.1 | Every report shows six criterion scores with rationale, overall score, confidence and report status | I, F |
| AC-10.2 | The overall score equals the weighted formula over consolidated ratings with the stored weights snapshot (recomputed in the test) | U, I |
| AC-10.3 | The calculation table lists contributors, authority, consolidated rating, weight and points per criterion | F |
| AC-10.4 | When confidence ≠ HIGH, the score is shown with its range | F |
| AC-10.5 | IDEA-004 consolidated ratings fall within the expected bands of sample-data-analysis §2 (± 1) in ≥ 2 of 3 runs | A |
| AC-11.1 | The report lists categories with confidence and rationale, and specialists with their selection reasons | I, F |
| AC-11.2 | Each specialist card shows criteria ratings, findings, risks and recommendations; employees never receive model ids, tokens or costs in any API response | I |
| AC-12.1 | IDEA-008 gets `NEEDS_CLARIFICATION`, a provisional score with range, and ≥ 2 clarification questions shown first | A, E |
| AC-12.2 | IDEA-006 does **not** get `NEEDS_CLARIFICATION`; its business impact consolidates to ≤ 2 | A |
| AC-13.1 | With one agent scripted to fail (FAKE adapter), the report status is PARTIAL, the banner names the missing agent and criteria, and `EVALUATION_PARTIAL` is sent | I, E |
| AC-13.2 | No API field or screen labels a PARTIAL/INSUFFICIENT/HEURISTIC report as complete (snapshot test across report endpoints) | I, F |
| AC-13.3 | With criterion coverage < 0.5, the overall score is null and the UI shows findings only | I, F |
| AC-14.1 | After resubmission, the comparison view shows both versions' criterion scores and the delta | F, I |

## 4. Duplicates (E4)

| AC | Criterion | Level |
|---|---|---|
| AC-15.1 | After seeding, IDEA-001, 002 and 003 each list the other two as RELATED with shared concepts and differences | A, I |
| AC-15.2 | None of the pairs 001/002/003 is POTENTIAL_DUPLICATE; recommended action is LINK | A |
| AC-15.3 | Pairs 004–007, 004–008, 001–007, 002–005 are not stored as similar | A |
| AC-15.4 | With the LLM disabled, the lexical fallback still surfaces the 001/002/003 cluster, labelled "possibly related (lower-confidence)" | A |
| AC-16.1 | Compare shows both ideas, their evaluations and the overlap record side by side; requires visibility of both | I, F |
| AC-17.1 | Linking creates an `idea_links` row and sets the similarity to LINKED; dismissing needs a reason | I |
| AC-17.2 | Linking an idea the user cannot see returns 404 | I |
| AC-18.1 | Merge by a committee member sets the source to MERGED, adds MERGED_FROM contributor credit on the target and declines open reviews, in one transaction | I |
| AC-18.2 | Merge is rejected for employees (403) and when either idea is APPROVED or later (409) | I |

## 5. Suggestions (E5)

| AC | Criterion | Level |
|---|---|---|
| AC-19.1 | Each evaluated idea has suggestions in ≥ 3 of the categories problem statement, MVP scope, edge case, risk, success metric; each names its source agent(s) | A, I |
| AC-19.2 | For IDEA-008, clarification-question suggestions are present | A |
| AC-20.1 | Accepting and applying suggestions creates a new version with the changed fields and starts a new pipeline | I, E |
| AC-20.2 | Dismissed suggestions are hidden by default and can be shown with a filter | F |

## 6. Review and discussion (E6)

| AC | Criterion | Level |
|---|---|---|
| AC-21.1 | Sending to review assigns 1 eligible reviewer (not the submitter) by department then load; due date = +5 days | I |
| AC-21.2 | The queue shows due date, overdue flag, AI report status and clarity flag | F |
| AC-22.1 | Submitting a review without recommendation or with feedback < 20 chars returns 400 | I |
| AC-22.2 | With blind review on, a reviewer cannot read other reviews of the same version until they submit | I |
| AC-23.1 | Replies to replies are rejected; @mention offers only users who can see the idea and notifies them | I, F |
| AC-23.2 | REVIEWERS_ONLY comments are absent from the owner's API responses | I |
| AC-24.1 | NEEDS_REVISION recommendation requires ≥ 1 revision request; on the last required review the idea moves to NEEDS_REVISION and the owner gets a collated system comment | I |
| AC-24.2 | At `revision_count = 3`, revision requests route the idea to COMMITTEE_REVIEW instead | I |
| AC-25.1 | A re-run without reason code or with reason < 20 chars returns 400; the 4th re-run by the same reviewer on the same idea in a day returns 429 | I |
| AC-25.2 | An unassigned reviewer gets 403 (or 404 if not visible) | I |
| AC-25.3 | The run history shows the reason to owner, assigned reviewers and committee | F |
| AC-26.1 | Category correction needs a reason; the old assignment is kept inactive; the report shows "categories changed after this evaluation" until re-run | I, F |

## 7. Committee (E7)

| AC | Criterion | Level |
|---|---|---|
| AC-27.1 | The committee queue lists COMMITTEE_REVIEW ideas with score, report status, review recommendations and age | I, F |
| AC-28.1 | A decision without rationale ≥ 20 chars returns 400; PARKED without `revisit_on` returns 400 | I |
| AC-28.2 | An admin without the committee role gets 403; a committee member who submitted the idea gets 403 | I |
| AC-28.3 | The decision form has no option pre-selected, whatever the AI recommendations | F |
| AC-28.4 | Each decision writes `idea_approvals`, status history and a decision note, and notifies owner and reviewers | I |
| AC-29.1 | When `revisit_on` passes, the scheduled job surfaces the parked idea in the committee queue and notifies the committee | I |

## 8. Implementation and impact (E8)

| AC | Criterion | Level |
|---|---|---|
| AC-30.1 | A project can be created only for an APPROVED idea; the idea becomes IN_IMPLEMENTATION in the same transaction | I |
| AC-30.2 | The owner must hold IMPLEMENTATION_OWNER; accepted SUCCESS_METRIC suggestions can be pre-filled as planned metrics | I, F |
| AC-30.3 | Cancelling a project (committee, rationale) returns the idea to APPROVED (T17) | I |
| AC-31.1 | Marking milestones DONE recomputes progress as Σ done weights ÷ Σ non-cancelled weights | U, I |
| AC-31.2 | Completing a project with an open milestone returns 409 | I |
| AC-32.1 | Updates are append-only and show health and progress snapshots in a timeline | I, F |
| AC-33.1 | For a SUM metric, realised = sum of measurements; for LATEST, the latest; attainment is direction-aware relative to baseline (unit-tested with IDEA-003's −25% cost metric) | U |
| AC-33.2 | Two measurements for the same metric and date are rejected | I |

## 9. Dashboards (E9)

| AC | Criterion | Level |
|---|---|---|
| AC-34.1 | Every dashboard number equals a direct database query over the same filter (integration test per widget) | I |
| AC-34.2 | Charts containing demo data show the "Demo data" badge | F |
| AC-34.3 | Planned and realised impact are shown side by side; planned values are never labelled as achieved | F |
| AC-35.1 | Date-range and department filters change every widget consistently | I, F |
| AC-36.1 | The employee dashboard counts only the employee's own ideas and lists suggestions awaiting action | I, F |

## 10. Multi-agent administration (E10)

| AC | Criterion | Level |
|---|---|---|
| AC-37.1 | The agent dashboard shows total/active/inactive agents, categories covered, execution count, average and p95 response time and failure rate, computed from execution records (tests excluded) | I |
| AC-38.1 | Editing a published version is rejected; edits create a draft; publishing needs a change note; only one draft per agent | I |
| AC-38.2 | After changing an agent's instructions or model and re-running, the earlier report still renders with the earlier version's name, criteria and model | I, E |
| AC-39.1 | Testing on a sample idea returns validated output, raw output, model, latency, tokens and validation errors; test runs are excluded from analytics | I |
| AC-40.1 | Activating an agent without a passing test returns 422 `AGENT_NOT_TESTED`; deactivating warns about categories losing mandatory coverage | I |
| AC-40.2 | An agent with executions cannot be hard-deleted (409); it can be archived | I |
| AC-41.1 | No admin endpoint response contains a credential value (snapshot test over all admin responses); the credential endpoint is write-only | I |
| AC-42.1 | Assigning a model that lacks structured output, or a temperature outside its range, returns 422 `MODEL_INCOMPATIBLE` listing the failed checks | I |
| AC-42.2 | Disabling a model makes agents use their next fallback; a model referenced by any version cannot be deleted | I |
| AC-43.1 | Mapping changes affect only new runs; the coverage matrix reflects the current mappings | I, F |
| AC-44.1 | Weights not totalling 100 are rejected; agent limits outside 1–12 / 1–15 are rejected | I |
| AC-45.1 | Preview returns categories, agents with reasons, trimmed agents and the cost estimate without calling evaluator models | I |
| AC-45.2 | Removing a MANDATORY agent without `acknowledgeCoverageGaps` returns 422; with it, the report is marked Reduced scope and lists uncovered criteria | I |
| AC-45.3 | IDEA-007 routing runs Security once despite three category mappings (sample-data-analysis §5) | A, I |
| AC-46.1 | Retrying a failed agent uses the pinned version, creates a new attempt and, on success, a new current report; a PARTIAL run becomes COMPLETED when nothing is missing | I |
| AC-47.1 | The transparency view lists every planned and excluded agent with reasons, the model actually used per attempt, timestamps and retries | F, I |
| AC-48.1 | Every provider call writes one usage row with tokens, latency, outcome and estimated cost using the price snapshot; dashboard sums match the rows | I |

## 11. Notifications and resilience (E11)

| AC | Criterion | Level |
|---|---|---|
| AC-49.1 | Each trigger in system-workflow §6 creates the notification for the listed recipients after the transaction commits; a rolled-back transaction creates none | I |
| AC-50.1 | With all models unreachable, submission still reaches AI_EVALUATED with a HEURISTIC report, signals-only classification, lexical duplicates and template suggestions, each labelled | I, E |
| AC-50.2 | Review, decision and implementation flows work with AI disabled | E |

## 12. Classification and routing (AI test set)

| AC | Criterion | Level |
|---|---|---|
| AC-R.1 | For each sample idea, the primary category matches sample-data-analysis §5 in ≥ 2 of 3 runs | A |
| AC-R.2 | IDEA-007 is assigned ≥ 2 categories | A |
| AC-R.3 | Given forced (MANUAL) categories, selection produces exactly the agent lists of sample-data-analysis §5 | U |
| AC-R.4 | IDEA-006 runs no technical agent | U, A |

## 13. Consistency (AI test set)

| AC | Criterion | Level |
|---|---|---|
| AC-C.1 | Across 3 runs per sample idea, each consolidated criterion rating varies by ≤ 1 point | A |
| AC-C.2 | Every agent evidence quote marked grounded is found in the idea text | A |
| AC-C.3 | Invalid agent output (schema or semantic) is repaired once or falls back to the next model; nothing invalid is stored as a result | I |

## 14. Final acceptance (the five mandatory capabilities)

The application is accepted only when all five pass on the seeded sample data, plus the general checks.

| ID | Capability | Passes when |
|---|---|---|
| FA-1 | AI-powered evaluation and scoring | AC-10.1–10.4, AC-11.1–11.2, AC-12.1–12.2, AC-13.1–13.2, AC-R.1–R.4 pass; a live submission of IDEA-004 completes with a consolidated multi-agent report |
| FA-2 | Duplicate and overlap detection | AC-06.1, AC-15.1–15.4, AC-16.1, AC-17.1, AC-18.1 pass |
| FA-3 | Improvement suggestions | AC-19.1–19.2, AC-20.1 pass |
| FA-4 | Review workflow, comments, decisions | AC-21.1, AC-22.1–22.2, AC-23.1, AC-24.1–24.2, AC-28.1–28.4 pass; every invalid transition returns 409 |
| FA-5 | Implementation tracking and impact dashboard | AC-30.1, AC-31.1, AC-33.1, AC-34.1–34.3 pass |
| FA-G | General | All five roles complete their E2E journeys; AC-50.1 passes; `docker compose up` + `npm run seed` work from the README on a clean machine; documentation updated |
