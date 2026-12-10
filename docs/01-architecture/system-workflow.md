# System Workflow

Phase 1 — Architecture · Draft for approval · 2026-12-08

The full business-rule detail (deadlines, SLAs, revision policy) is refined in Phase 2 (`idea-lifecycle.md`, `business-rules.md`). This document fixes the technical state machine and the main interaction sequences that the architecture must support.

## 1. Idea state machine

```mermaid
stateDiagram-v2
    [*] --> DRAFT : create
    DRAFT --> SUBMITTED : submit (owner)
    DRAFT --> [*] : delete draft (owner)
    SUBMITTED --> AI_EVALUATED : AI pipeline done (system)
    AI_EVALUATED --> SUBMITTED : edit + resubmit (owner)
    AI_EVALUATED --> UNDER_REVIEW : send to review (owner)
    UNDER_REVIEW --> NEEDS_REVISION : reviews request revision (system, on last review)
    UNDER_REVIEW --> COMMITTEE_REVIEW : reviews complete (system)
    NEEDS_REVISION --> SUBMITTED : revise + resubmit (owner)
    COMMITTEE_REVIEW --> APPROVED : approve (committee)
    COMMITTEE_REVIEW --> REJECTED : reject (committee)
    COMMITTEE_REVIEW --> PARKED : park (committee)
    COMMITTEE_REVIEW --> NEEDS_REVISION : request revision (committee)
    PARKED --> COMMITTEE_REVIEW : reopen (committee)
    APPROVED --> IN_IMPLEMENTATION : project created (committee / admin)
    IN_IMPLEMENTATION --> APPROVED : project cancelled (committee)
    IN_IMPLEMENTATION --> COMPLETED : complete project (owner)
    REJECTED --> [*]
    COMPLETED --> [*]

    MERGED --> [*]
    WITHDRAWN --> [*]
    note right of UNDER_REVIEW
        MERGED (committee/admin) from SUBMITTED,
        AI_EVALUATED, UNDER_REVIEW, NEEDS_REVISION,
        COMMITTEE_REVIEW. WITHDRAWN (owner) from
        AI_EVALUATED, UNDER_REVIEW, NEEDS_REVISION.
    end note
```

`MERGED` and `WITHDRAWN` are terminal and reachable from several states, so they are shown in the note and the table rather than as arrows from every state.

### 1.1 Transition table

This table is implemented as a single data structure in `IdeasWorkflowService` (`TRANSITIONS: Record<IdeaStatus, TransitionRule[]>`). Controllers and other modules never set `status` directly.

| # | From | To | Actor (permission / relation) | Preconditions | Side effects (same transaction unless noted) |
|---|---|---|---|---|---|
| T1 | DRAFT | SUBMITTED | Owner | Required fields valid | `idea_versions` snapshot; `submitted_at`; history; `ai_jobs` row; **after commit** emit `idea.submitted` |
| T2 | SUBMITTED | AI_EVALUATED | System | AI job `SUCCEEDED` or `PARTIAL` | Results persisted; history (`changed_by = null`); notify owner `AI_EVALUATION_READY`; notify owner `DUPLICATE_FOUND` if potential duplicates |
| T3 | AI_EVALUATED | SUBMITTED | Owner | Content changed since last version | New version; `revision_count` unchanged (self-refinement is free); new AI job |
| T4 | AI_EVALUATED | UNDER_REVIEW | Owner | — (warning shown if `NEEDS_CLARIFICATION` or open potential duplicates, not a block) | Auto-assign reviewers; notify reviewers `REVIEW_ASSIGNED` |
| T5 | UNDER_REVIEW | NEEDS_REVISION | System (on last required review submitted) | ≥ 1 submitted review recommends `NEEDS_REVISION` and `revision_count < max_revisions` | Collate revision requests into a system comment; notify owner `REVISION_REQUESTED` |
| T6 | UNDER_REVIEW | COMMITTEE_REVIEW | System (on last required review submitted) | No revision request, or revision limit reached | Notify committee members |
| T7 | NEEDS_REVISION | SUBMITTED | Owner | Content changed | `revision_count + 1`; new version; new AI job |
| T8 | COMMITTEE_REVIEW | APPROVED | Committee (`decisions:make`, not submitter) | Rationale | `idea_approvals`; `decided_at`; decision comment; notify owner, reviewers, implementation owner if set |
| T9 | COMMITTEE_REVIEW | REJECTED | Committee | Rationale | as T8 |
| T10 | COMMITTEE_REVIEW | PARKED | Committee | Rationale + `revisit_on` | as T8 |
| T11 | COMMITTEE_REVIEW | NEEDS_REVISION | Committee | Rationale; `revision_count < max_revisions` | as T8 + `REVISION_REQUESTED` |
| T12 | PARKED | COMMITTEE_REVIEW | Committee | — | History; notify owner |
| T13 | APPROVED | IN_IMPLEMENTATION | `implementation:assign` | Owner with `IMPLEMENTATION_OWNER` role | `implementation_projects` + milestones + metrics; notify owner `IMPLEMENTATION_ASSIGNED` |
| T14 | IN_IMPLEMENTATION | COMPLETED | Implementation owner | All milestones `DONE`/`CANCELLED` | Project `COMPLETED`, `actual_end_date`; notify submitter & committee |
| T15 | SUBMITTED, AI_EVALUATED, UNDER_REVIEW, NEEDS_REVISION, COMMITTEE_REVIEW | MERGED | `ideas:merge` | Target idea not `MERGED`/`WITHDRAWN`/`REJECTED`; neither idea APPROVED or later | `merged_into_id`; `MERGED_INTO` link; `MERGED_FROM` contributor on target; open reviews → `DECLINED`; notify both owners |
| T16 | AI_EVALUATED, UNDER_REVIEW, NEEDS_REVISION | WITHDRAWN | Owner | Reason | Open reviews → `DECLINED`; notify assigned reviewers |
| T17 | IN_IMPLEMENTATION | APPROVED | `implementation:assign` (committee) | Project cancelled with rationale (added in Phase 2, [idea-lifecycle.md §7](../02-information-gathering/idea-lifecycle.md)) | Project `CANCELLED`; history; notify submitter and implementation owner; a new project can be created later |

Any other transition → `409 IDEA_INVALID_TRANSITION`. Every transition writes `idea_status_history` (from, to, actor, reason, metadata) and an `audit_logs` row.

`SUBMITTED` cannot be withdrawn because the AI job is in flight; it reaches `AI_EVALUATED` within seconds, after which withdrawal is allowed.

### 1.2 Allowed actions in responses

`GET /ideas/:id` returns `allowedActions` computed from the same transition table plus the caller's permissions and relation (owner, assigned reviewer…). The frontend renders buttons from this list, so UI and backend rules cannot drift.

## 2. Sequence: submission and AI pipeline

```mermaid
sequenceDiagram
    autonumber
    actor Emp as Employee
    participant FE as Frontend
    participant API as Ideas API
    participant WF as IdeasWorkflowService
    participant DB as PostgreSQL
    participant PIPE as AiPipelineOrchestrator
    participant EMB as EmbeddingProvider
    participant MA as Multi-agent evaluation
    participant SYS as System agents (via ModelRegistry)
    participant NOT as Notifications

    Emp->>FE: Types draft (optional category hints)
    FE->>API: POST /ideas/similar-check (debounced)
    API->>EMB: embed(draft text)
    API->>DB: cosine top-K
    API-->>FE: similar ideas (inline warning)
    Emp->>FE: Submit
    FE->>API: POST /ideas/:id/submit
    API->>WF: transition(DRAFT→SUBMITTED)
    WF->>DB: tx: version snapshot, status, history, ai_job
    WF-->>API: committed
    API-->>FE: 202 { aiJob }
    WF--)PIPE: event idea.submitted (after commit)
    loop every 2 s until done
        FE->>API: GET /ideas/:id/ai-status (+ evaluation run per-agent status)
    end
    PIPE->>EMB: embed idea version
    par Duplicates
        PIPE->>DB: vector search candidates
        PIPE->>SYS: duplicate-adjudicator (structured)
    and Evaluation
        PIPE->>MA: classify → select → plan
        alt AUTOMATIC
            MA->>MA: execute agents concurrently, aggregate, synthesise
        else HYBRID (uncertain classification or category setting)
            MA->>NOT: AGENT_SELECTION_REQUIRED (users with ai:evaluate)
            Note over MA: waits until started or auto-start (24 h)
            MA->>MA: execute, aggregate, synthesise
        end
    end
    PIPE->>SYS: improvement-synthesizer (report + agent recommendations + overlaps)
    Note over PIPE,SYS: Failed agents → fallback models → partial report, never presented as complete
    PIPE->>DB: tx: results, is_current, step status
    PIPE->>WF: transition(SUBMITTED→AI_EVALUATED, system)
    WF->>NOT: AI_EVALUATION_READY (+ DUPLICATE_FOUND, EVALUATION_PARTIAL)
    FE-->>Emp: Consolidated evaluation, specialist findings, similar ideas, suggestions
```

The evaluation branch (classification, selection, execution, aggregation) is specified step by step in [ai-orchestration-architecture.md §7](ai-orchestration-architecture.md).

### 2.1 Evaluation re-runs, retries and category corrections

| Action | Who | Allowed when | Effect on idea status |
|---|---|---|---|
| Re-run evaluation (any mode) | `ai:evaluate` (reviewers only on assigned ideas) | AI_EVALUATED, UNDER_REVIEW, NEEDS_REVISION, COMMITTEE_REVIEW | None. **Requires a reason code and a written reason**, limited to 3 per reviewer per idea per day. New run; on completion its report becomes current; earlier reports stay available for comparison; owner, assigned reviewers and committee see the reason in the run history |
| Retry failed agent | `ai:evaluate` | Run PARTIAL/FAILED and idea pre-decision | None. Re-aggregation creates a new current report |
| Correct categories | `ai:classify` | Pre-decision | None. Optional `CATEGORY_CHANGE` re-run |
| Start / adjust HYBRID run | `ai:evaluate` | Run AWAITING_SELECTION | On completion the pipeline continues; T2 fires as usual |

Resubmission by the owner (T3, T7) always starts a new pipeline with a fresh AUTOMATIC run. Active MANUAL category overrides are respected. After a final decision (APPROVED, REJECTED, PARKED with no reopen), evaluations are read-only, so the evidence behind a decision cannot change afterwards.

## 3. Sequence: refinement and review

```mermaid
sequenceDiagram
    autonumber
    actor Emp as Employee
    actor Rev as Reviewer
    participant API as Backend
    participant WF as IdeasWorkflowService
    participant AS as ReviewAssignmentService
    participant NOT as Notifications

    Emp->>API: PATCH /suggestions/:id (accept / dismiss)
    opt Apply suggestions
        Emp->>API: POST /ideas/:id/apply-suggestions → PATCH → submit
        Note over API: T3 → new version → AI pipeline re-runs, score delta shown
    end
    Emp->>API: POST /ideas/:id/send-to-review
    API->>WF: T4 AI_EVALUATED→UNDER_REVIEW
    WF->>AS: assign(required_reviewers)
    AS->>AS: eligible = REVIEWER role, active, not the submitter,<br/>prefer same/related department, then lowest open load
    AS->>NOT: REVIEW_ASSIGNED
    Rev->>API: GET /reviews/queue
    Rev->>API: GET /ideas/:id (+ evaluation, similarities, comments)
    Rev->>API: POST /ideas/:id/comments (questions)
    API->>NOT: COMMENT_REPLY / MENTION to owner
    Rev->>API: POST /reviews/:id/submit (recommendation)
    alt last required review and any NEEDS_REVISION
        API->>WF: T5 → NEEDS_REVISION
        WF->>NOT: REVISION_REQUESTED → owner
    else
        API->>WF: T6 → COMMITTEE_REVIEW
        WF->>NOT: committee members
    end
```

### 3.1 Reviewer assignment and deadlines

- Auto-assignment runs when T4 happens (if `review.auto_assign`). Algorithm: eligible reviewers ranked by (same department as idea or listed as related department) then by fewest open assignments, ties broken deterministically by user id so tests are reproducible.
- If no eligible reviewer exists, the idea stays `UNDER_REVIEW` with no assignment; it appears in the committee/admin "Unassigned" view and admins are notified.
- `due_at = assigned_at + review.sla_days`. A scheduled job (`@nestjs/schedule`, hourly) sends `REVIEW_DUE_SOON` 24 h before and marks assignments overdue after `due_at` (shown in queues and analytics). Overdue assignments are not auto-reassigned; the committee can reassign.
- Declined assignments trigger automatic reassignment to the next eligible reviewer.

## 4. Sequence: committee decision to implementation and impact

```mermaid
sequenceDiagram
    autonumber
    actor Com as Committee member
    actor Own as Implementation owner
    participant API as Backend
    participant WF as IdeasWorkflowService
    participant IMP as ImplementationService
    participant IMPACT as ImpactService
    participant AN as AnalyticsService

    Com->>API: GET /committee/queue
    Com->>API: GET /ideas/:id (AI eval, reviews, similar ideas, discussion)
    Com->>API: POST /ideas/:id/comments (discussion)
    Com->>API: POST /ideas/:id/decision {APPROVED, rationale, ownerId}
    API->>WF: T8 → APPROVED (approval row, decision note)
    Com->>API: POST /ideas/:id/implementation {owner, milestones, metrics}
    API->>IMP: create project
    IMP->>WF: T13 → IN_IMPLEMENTATION
    Note over IMP: Planned metrics may be pre-filled from<br/>accepted SUCCESS_METRIC suggestions
    loop during delivery
        Own->>API: PATCH /implementation/milestones/:id (status)
        API->>IMP: recompute progress_pct, auto MILESTONE update
        Own->>API: POST /implementation/projects/:id/updates (health, notes)
        Own->>API: POST /impact/metrics/:id/measurements (actual)
    end
    Own->>API: POST /implementation/projects/:id/complete
    IMP->>WF: T14 → COMPLETED
    AN->>IMPACT: planned vs realised (direction & aggregation aware)
```

Realised impact can continue to be recorded after `COMPLETED` (benefits often materialise later); the dashboard shows attainment against `planned_value` and flags metrics with no measurement past `target_date`.

## 5. Sequence: link and merge

```mermaid
sequenceDiagram
    autonumber
    actor U as Owner / Reviewer
    actor C as Committee / Admin
    participant API as Backend
    participant WF as IdeasWorkflowService

    U->>API: GET /ideas/compare?a=…&b=…
    alt related, different approaches
        U->>API: POST /ideas/:id/links {RELATED, similarityId}
        API->>API: similarity.status = LINKED
    else not actually related
        U->>API: PATCH /similarities/:id {DISMISSED, reason}
    else true duplicate
        U->>API: POST /ideas/:id/comments ("propose merge into IDEA-x")
        C->>API: POST /ideas/:id/merge-into {targetIdeaId, reason}
        API->>WF: T15 → MERGED (link, contributors, similarity MERGED)
    end
```

The surviving idea shows merged ideas' submitters as contributors, so merging never erases anyone's credit — an important factor for employee motivation.

## 6. Notification triggers

| Event | Recipients | Type |
|---|---|---|
| AI pipeline finished | Owner | `AI_EVALUATION_READY` |
| Potential duplicate found | Owner (+ owner of the other idea) | `DUPLICATE_FOUND` |
| Reviewer assigned | Reviewer | `REVIEW_ASSIGNED` |
| Review due in 24 h | Reviewer | `REVIEW_DUE_SOON` |
| Revision requested | Owner | `REVISION_REQUESTED` |
| Any status change | Owner | `STATUS_CHANGED` |
| Committee decision | Owner, reviewers, implementation owner | `DECISION_MADE` |
| Reply to my comment | Parent comment author | `COMMENT_REPLY` |
| @mention | Mentioned user | `MENTION` |
| Project assigned | Implementation owner | `IMPLEMENTATION_ASSIGNED` |
| Milestone due in 3 days | Project/milestone owner | `MILESTONE_DUE` |
| Actual impact recorded | Submitter | `IMPACT_RECORDED` |
| HYBRID run awaiting agent selection | Assigned reviewers, committee (users with `ai:evaluate`) | `AGENT_SELECTION_REQUIRED` |
| Evaluation finished as PARTIAL / INSUFFICIENT / HEURISTIC | Owner; users with `ai:evaluate` on the idea | `EVALUATION_PARTIAL` |

Notifications are created by listeners on domain events (`@OnEvent`) after the triggering transaction commits, so a failed transaction never sends a notification. In-app delivery; email is written to the simulated mail log.

## 7. Background jobs

| Job | Schedule | Purpose |
|---|---|---|
| AI job recovery | On boot | Re-queue stuck `PENDING`/`RUNNING` jobs |
| Review deadline check | Hourly | Due-soon notifications, overdue flags |
| Milestone due check | Daily | `MILESTONE_DUE` notifications |
| Parked idea revisit | Daily | Surface parked ideas whose `revisit_on` has passed in the committee queue; notify committee |
| Token cleanup | Daily | Delete expired refresh/reset tokens |
| Hybrid auto-start | Every 5 min | Start `AWAITING_SELECTION` runs whose `autostart_at` has passed, with the recommended plan |
| Evaluation run recovery | On boot | Re-queue `PENDING` run-agent entries of interrupted runs (max 3 attempts) |
| Model health checks | Every 10 min | Health-check models referenced by active agent versions; update `availability` |
| Raw output retention | Daily | Null `ai_agent_executions.raw_output` older than 30 days |
