# Business Rules

Phase 2 — Information Gathering · Draft for approval · 2026-12-08
Builds on: [system-workflow.md](../01-architecture/system-workflow.md), [database-design.md §6](../01-architecture/database-design.md), [ai-orchestration-architecture.md](../01-architecture/ai-orchestration-architecture.md), decisions 1–7 (2026-12-08)

Every rule has an ID used by user stories, acceptance criteria and tests. **Enforced by**: `BE` = backend service (authoritative), `DB` = database constraint, `UI` = frontend guidance only (never the sole enforcement). Configurable values name their `system_settings` key.

## 1. Guiding rules

| ID | Rule | Enforced by |
|---|---|---|
| BR-G01 | AI never approves, rejects, parks, merges or links an idea, and never changes an idea's status based on its judgement. The only AI-driven transition is `SUBMITTED → AI_EVALUATED` when the pipeline finishes, whatever the result | BE |
| BR-G02 | Every state change records who, when, from, to and why (`idea_status_history` + `audit_logs`) in the same transaction | BE, DB |
| BR-G03 | AI output is labelled with its method (multi-agent, heuristic, template, lexical) and is never presented as fact; scores carry confidence and, unless HIGH, a range | BE, UI |
| BR-G04 | Seeded demo metrics and content are flagged and badged "Demo data"; nothing fabricated is presented as a real business result | BE, UI |
| BR-G05 | Authorisation is checked on the backend for every request; the UI hides actions using `allowedActions` from the backend | BE |

## 2. Idea submission

| ID | Rule | Enforced by |
|---|---|---|
| BR-S01 | Mandatory to **submit**: title (5–150 chars), description (20–5,000), expected impact (5–1,000), department. Optional: problem statement (≤ 2,000), proposed solution (≤ 3,000), target users (≤ 500), estimated effort (S/M/L/XL), tags (≤ 5, 1–40 chars each), category hints (≤ 3) | BE (DTO), DB |
| BR-S02 | Drafts may be saved with only a title; drafts are visible only to their owner and are never embedded, evaluated or counted in analytics | BE |
| BR-S03 | The department defaults to the submitter's department and can be changed to any active department | BE |
| BR-S04 | While drafting, the similar-ideas check runs after the description reaches 40 chars (debounced 800 ms) and shows matches above the related threshold; it never blocks submission | BE, UI |
| BR-S05 | Submission creates an immutable version snapshot; all AI results and reviews refer to a version number | BE |
| BR-S06 | Only the owner may edit or submit; edits are allowed in DRAFT, AI_EVALUATED (self-refinement, free) and NEEDS_REVISION (counts as a revision). Editing in other states is blocked (`409 IDEA_NOT_EDITABLE`) | BE |
| BR-S07 | Concurrent edits use optimistic locking (`row_version`); a stale save returns `409 STALE_VERSION` and the UI offers reload | BE |
| BR-S08 | Rate limit: 10 submissions per user per hour (abuse guard); AI-triggering endpoints 20 requests/min/user | BE |
| BR-S09 | Submitted text is stored as plain text; rich formatting is not supported in idea fields (prevents injection into prompts and pages) | BE |

## 3. AI evaluation and scoring

| ID | Rule | Enforced by |
|---|---|---|
| BR-E01 | Every submission and resubmission starts the AI pipeline automatically: embed → (classify → select → evaluate) ‖ duplicates → suggestions | BE |
| BR-E02 | Criteria, rubrics and weights are those of [evaluation-criteria.md](evaluation-criteria.md); weights total 100 (`WEIGHTS_MUST_TOTAL_100`) | BE |
| BR-E03 | The overall score is computed in code from consolidated criterion ratings and the weights snapshot; the LLM never produces the overall score | BE |
| BR-E04 | Changing weights or rubrics affects only future evaluations; stored evaluations keep their snapshot | BE |
| BR-E05 | Clarity gate: information completeness < 0.4 or most agents `INSUFFICIENT` → `NEEDS_CLARIFICATION`; the score is shown as provisional with its range and clarification questions lead. The idea can still be sent to review (with a warning) | BE, UI |
| BR-E06 | Confidence is code-derived (HIGH / MEDIUM / LOW) from status, completeness, grounding, conflicts and sufficiency (Phase 1 orchestration §6.5) | BE |
| BR-E07 | After a final decision (APPROVED, REJECTED; PARKED until reopened) evaluations are read-only: no re-runs, retries or category changes | BE |
| BR-E08 | The employee view shows: overall score (range when confidence < HIGH), criterion scores with rationale, strengths, concerns, risks, recommendations, categories and why, which specialists evaluated and why, each specialist's findings. It hides models, attempts, tokens and costs | BE (serialisation groups) |

## 4. Classification and agent selection

| ID | Rule | Enforced by |
|---|---|---|
| BR-C01 | Up to 3 categories per idea (`classification.max_categories`); inclusion threshold 0.55 (`classification.include_threshold`); rules CL-01…CL-08 in [category-mapping.md §4](category-mapping.md) | BE |
| BR-C02 | Uncertain classification upgrades the run to HYBRID; it auto-starts with the recommended plan after 24 h (`selection.hybrid_autostart_hours`) | BE |
| BR-C03 | Category correction requires `ai:classify` (reviewers only on assigned ideas), a reason ≥ 10 chars, and the idea must be pre-decision. History is kept; the report shows "categories changed after this evaluation" until re-run | BE |
| BR-C04 | Selection modes: AUTOMATIC (default, on every submission); HYBRID and MANUAL only on re-runs started by `ai:evaluate` users, or HYBRID when triggered by uncertainty or a HYBRID category | BE |
| BR-C05 | MANDATORY, baseline and coverage agents are never trimmed by the agent limit. If they alone exceed it, all run and the plan is flagged "limit exceeded to keep mandatory coverage" | BE |
| BR-C06 | Agent limits: automatic 1–12 (default 6, `selection.max_agents`), HYBRID/MANUAL 1–15 (default 10, `selection.max_agents_manual`); chosen by admins | BE |
| BR-C07 | No silent exclusion: every trimmed or removed agent is recorded with a reason and shown in the transparency view | BE |
| BR-C08 | In HYBRID/MANUAL, removing a MANDATORY or coverage agent requires `acknowledgeCoverageGaps = true` and a reason; the report is marked **Reduced scope** and lists uncovered criteria | BE |
| BR-C09 | An agent assigned by several matched categories runs once, listing all reasons | BE, DB (UNIQUE run-agent) |
| BR-C10 | Only ACTIVE agents whose current version has a compatible, available model chain are eligible | BE |
| BR-C11 | Employees cannot change selection, categories or any agent configuration | BE |

## 5. Agent execution and incomplete evaluations

| ID | Rule | Enforced by |
|---|---|---|
| BR-X01 | Agents run concurrently (max `orchestrator.concurrency` = 4) and independently; no agent sees another's output | BE |
| BR-X02 | Per attempt: timeout and retries from the agent version; then the next model in the fallback chain; each attempt is recorded with the model actually used | BE |
| BR-X03 | Run timeout 120 s (`orchestrator.run_timeout_ms`): unfinished agents are marked failed (timeout) | BE |
| BR-X04 | One agent failing never cancels others; successful results are always kept | BE |
| BR-X05 | Report status: COMPLETE only if every planned agent succeeded (fallback models allowed). PARTIAL if any planned agent failed, a mandatory criterion is uncovered or reduced scope was acknowledged. INSUFFICIENT if criterion coverage < 0.5 (overall score hidden). HEURISTIC if no evaluator succeeded | BE |
| BR-X06 | A PARTIAL, INSUFFICIENT or HEURISTIC report is **never** displayed as complete: it carries a status banner listing missing agents and criteria, and the owner and `ai:evaluate` users get `EVALUATION_PARTIAL` | BE, UI |
| BR-X07 | Failed agents can be retried by `ai:evaluate` users while the idea is pre-decision; the retry uses the same pinned agent version; success re-aggregates and creates a new current report | BE |
| BR-X08 | A PARTIAL or HEURISTIC evaluation does not block the workflow: the idea moves to AI_EVALUATED and can be reviewed; reviewers see the status prominently | BE |
| BR-X09 | Only one active (non-terminal) evaluation run per idea; starting another returns `409 EVALUATION_RUN_ACTIVE` | BE |

## 6. Re-runs

| ID | Rule | Enforced by |
|---|---|---|
| BR-R01 | Re-run requires `ai:evaluate`; reviewers only on assigned ideas; idea in AI_EVALUATED, UNDER_REVIEW, NEEDS_REVISION or COMMITTEE_REVIEW | BE |
| BR-R02 | Every re-run needs a reason code (`NEW_INFORMATION`, `INCORRECT_CATEGORY`, `AGENT_FAILURE`, `MISSING_PERSPECTIVE`, `SUSPECTED_AI_ERROR`, `OTHER`) and a written reason ≥ 20 chars (≥ 40 for `OTHER`, ADR-029); both are shown in run history to the owner, assigned reviewers and committee | BE |
| BR-R03 | Max 3 re-runs per reviewer per idea per day (`rerun.max_per_reviewer_per_idea_per_day`); committee and admins are not limited but are audit-logged | BE |
| BR-R04 | A re-run never changes idea status; its report becomes current on completion; earlier reports stay available for comparison | BE |

## 7. Duplicate detection, linking and merging

| ID | Rule | Enforced by |
|---|---|---|
| BR-D01 | Candidates: top 5 by cosine among non-draft, non-withdrawn, non-merged ideas at or above `duplicate.related_threshold` (0.45, provisional — see sample-data-analysis §4) | BE |
| BR-D02 | POTENTIAL_DUPLICATE requires both cosine ≥ 0.85 and an LLM verdict `SAME_IDEA`; otherwise RELATED at most | BE |
| BR-D03 | Lexical fallback: glossary-normalised TF-IDF with `duplicate.lexical_related_threshold` 0.20; matches are labelled "possibly related (lower-confidence)" and are never potential duplicates | BE |
| BR-D04 | Matches to ideas the user cannot see are restricted previews (reference code, title, department, status, similarity) — ADR-027 | BE |
| BR-D05 | Linking needs `ideas:link` and visibility of both ideas; dismissing a similarity needs a reason | BE |
| BR-D06 | Merging needs `ideas:merge` (committee, admin), a reason, and neither idea APPROVED or later; contributor credit is preserved on the surviving idea | BE |
| BR-D07 | Nothing is linked or merged automatically | BE |

## 8. Improvement suggestions

| ID | Rule | Enforced by |
|---|---|---|
| BR-I01 | Suggestions are generated after evaluation, using the consolidated report, the specialists' recommendations and overlaps; each names its source agents | BE |
| BR-I02 | The owner accepts or dismisses each suggestion; accepted suggestions can be applied to editable fields, which creates a new version and re-runs the pipeline (score delta shown) | BE |
| BR-I03 | Accepted `SUCCESS_METRIC` suggestions can pre-fill planned impact metrics at implementation time (source `AI_SUGGESTED_ACCEPTED`) | BE |

## 9. Review

| ID | Rule | Enforced by |
|---|---|---|
| BR-V01 | The owner sends an AI_EVALUATED idea to review; warning (not block) if `NEEDS_CLARIFICATION`, PARTIAL or open potential duplicates | BE, UI |
| BR-V02 | Required reviewers per idea: 1 (`review.required_reviewers`); committee or admin can add reviewers | BE |
| BR-V03 | Auto-assignment (`review.auto_assign`): eligible = REVIEWER role, active, not the submitter or a contributor; ranked by same/related department, then fewest open assignments, then user id | BE |
| BR-V04 | Review deadline: `review.sla_days` = 5 calendar days; reminder 24 h before; overdue flagged (not auto-reassigned) | BE |
| BR-V05 | A reviewer may decline an assignment with a reason; the next eligible reviewer is assigned automatically | BE |
| BR-V06 | A submitted review must have a recommendation (APPROVE, REJECT, PARK, NEEDS_REVISION) and feedback ≥ 20 chars; NEEDS_REVISION requires at least one specific revision request. Optional criterion ratings (1–5) | BE |
| BR-V07 | Blind review (`review.blind`, default on): a reviewer sees other reviewers' recommendations only after submitting their own | BE |
| BR-V08 | When the last required review is submitted: any NEEDS_REVISION and revision limit not reached → NEEDS_REVISION; otherwise → COMMITTEE_REVIEW | BE |
| BR-V09 | Reviews refer to the idea version they reviewed; a new version requires new reviews | BE |

## 10. Revision cycles

| ID | Rule | Enforced by |
|---|---|---|
| BR-RV01 | Max revisions: 3 (`workflow.max_revisions`). Self-refinement before review (AI_EVALUATED → SUBMITTED) does not count | BE |
| BR-RV02 | At the limit, reviewers can no longer request revision; the idea goes to the committee, which must approve, reject or park | BE |
| BR-RV03 | Revision requests are collated into a system comment visible to the owner | BE |
| BR-RV04 | There is no deadline for the owner to revise; ideas in NEEDS_REVISION for more than 30 days are listed as "stale" for the committee (no automatic change) | BE |

## 11. Committee decisions

| ID | Rule | Enforced by |
|---|---|---|
| BR-CD01 | Decisions (APPROVED, REJECTED, PARKED, NEEDS_REVISION) need `decisions:make`; admins do not have it (separation of duties) | BE |
| BR-CD02 | One committee member records the decision on behalf of the committee; rationale ≥ 20 chars; optional vote summary `{ for, against, abstain }` | BE, DB |
| BR-CD03 | A committee member who submitted or co-authored the idea cannot record its decision | BE |
| BR-CD04 | PARKED requires `revisit_on` (default today + 90 days, `park.default_revisit_days`); on that date the idea reappears in the committee queue | BE |
| BR-CD05 | APPROVED requires an implementation owner (set in the same action or before the project is created); approval may carry conditions | BE |
| BR-CD06 | The committee sees AI advisory recommendations and their distribution, but the decision form never pre-selects an option from AI output | UI, BE |

## 12. Implementation and impact

| ID | Rule | Enforced by |
|---|---|---|
| BR-P01 | A project can only be created for an APPROVED idea (`implementation:assign`); creating it moves the idea to IN_IMPLEMENTATION | BE |
| BR-P02 | The owner must hold the IMPLEMENTATION_OWNER role; one project per idea | BE, DB |
| BR-P03 | A project needs ≥ 1 milestone and ≥ 1 planned impact metric before it becomes ACTIVE | BE |
| BR-P04 | Milestones have weight 1–10; progress = Σ weight of DONE ÷ Σ weight of non-cancelled milestones; recomputed on every change | BE |
| BR-P05 | The owner posts status updates (progress, risk, blocker); health (ON_TRACK, AT_RISK, OFF_TRACK) is set by the owner; a BLOCKED milestone past due suggests AT_RISK in the UI | BE, UI |
| BR-P06 | COMPLETED requires every milestone DONE or CANCELLED | BE |
| BR-P07 | Each planned metric has name, type, unit, direction, aggregation (SUM or LATEST), baseline, planned value, target date and measurement method | BE |
| BR-P08 | Actual measurements are recorded by the owner (`impact:record`) with date and optional evidence; one per metric per date | BE, DB |
| BR-P09 | Realised value: SUM metrics = sum of measurements; LATEST = most recent. Attainment = (realised − baseline) ÷ (planned − baseline), direction-aware; computed, never stored | BE |
| BR-P10 | Measurements may continue after COMPLETED; metrics past their target date with no measurement are flagged | BE |
| BR-P11 | Planned values are commitments, not results: dashboards show planned and realised side by side and never sum planned values into "impact achieved" | BE, UI |

## 13. Visibility and comments

| ID | Rule | Enforced by |
|---|---|---|
| BR-A01 | Visibility policy per ADR-027 (own ideas by default; `ideas.employee_visibility` OWN / DEPARTMENT / ALL); invisible ideas return 404 | BE |
| BR-A02 | Comments: one level of replies; @mentions only of users who can see the idea; REVIEWERS_ONLY comments need `comments:reviewers_only` | BE |
| BR-A03 | Comment authors can edit within 15 minutes (marked edited) and soft-delete their own comments; DECISION_NOTE and SYSTEM comments cannot be edited | BE |

## 14. Agent, model and category administration

| ID | Rule | Enforced by |
|---|---|---|
| BR-M01 | Agent rules AG-01…AG-07 ([agent-specification.md §5](agent-specification.md)) | BE |
| BR-M02 | Model rules MC-01…MC-08 ([model-configuration-requirements.md §8](model-configuration-requirements.md)) | BE |
| BR-M03 | Category change rules ([category-mapping.md §6](category-mapping.md)) | BE |
| BR-M04 | Published agent versions are immutable; test before activation; archive instead of delete once executed | BE, DB |
| BR-M05 | All configuration changes are audit-logged with before/after values (credentials stripped) | BE |
