# Idea Lifecycle

Phase 2 — Information Gathering · Draft for approval · 2026-12-08
Builds on: [system-workflow.md §1–2](../01-architecture/system-workflow.md) (technical state machine and transitions T1–T16), [business-rules.md](business-rules.md)

The Phase 1 state machine is unchanged. This document adds the business view: what each status means to users, who may act, how long things take, and the related lifecycles (evaluation run, review assignment, implementation project).

## 1. Lifecycle overview

```mermaid
flowchart LR
    D[Draft] -->|submit| S[Submitted]
    S -->|AI pipeline done| E[AI Evaluated]
    E -->|refine & resubmit| S
    E -->|send to review| R[Under Review]
    R -->|revision requested| N[Needs Revision]
    N -->|revise & resubmit| S
    R -->|reviews complete| C[Committee Review]
    C -->|approve| A[Approved]
    C -->|reject| X[Rejected]
    C -->|park| P[Parked]
    C -->|request revision| N
    P -->|reopen / revisit date| C
    A -->|project created| I[In Implementation]
    I -->|all milestones done| F[Completed]
```

Also terminal: **Merged** (into another idea, by committee/admin) and **Withdrawn** (by the owner) — see Phase 1 T15/T16.

The brief's suggested flow "Draft → Submitted → AI Evaluated → Under Review → Needs Revision / Approved / Rejected / Parked → Implementation → Completed" maps onto this with one addition: **Committee Review** separates reviewers' recommendations from the committee's decision (PDF min-have 4: "reviewer/committee feedback").

## 2. Status meanings

| Status | Meaning for the employee (label in UI) | Who acts next | Typical duration |
|---|---|---|---|
| DRAFT | "Draft — only you can see this" | Owner | Unlimited |
| SUBMITTED | "AI is evaluating your idea" (live per-agent progress) | System | Seconds to ~1 min (p95 ≤ 45 s); up to 24 h if a HYBRID run waits for agent confirmation |
| AI_EVALUATED | "Evaluation ready — review the feedback, then send to review" | Owner | Owner's choice |
| UNDER_REVIEW | "With reviewers" (+ reviewer due date) | Reviewer(s) | ≤ 5 days per review (SLA) |
| NEEDS_REVISION | "Changes requested" (+ the requests) | Owner | No deadline; stale flag after 30 days |
| COMMITTEE_REVIEW | "With the innovation committee" | Committee | No SLA; committee queue shows age |
| APPROVED | "Approved" (+ conditions, rationale) | Committee/admin creates the project | Target ≤ 7 days to project creation (shown as age in queue) |
| REJECTED | "Not taken forward" (+ rationale) | — (terminal) | — |
| PARKED | "Parked until <date>" (+ rationale) | Committee on revisit date | Default 90 days |
| IN_IMPLEMENTATION | "Being implemented" (+ progress %) | Implementation owner | Per project plan |
| COMPLETED | "Implemented" (+ realised impact) | Owner keeps recording impact | — |
| MERGED | "Merged into IDEA-xxx" (credit kept) | — | — |
| WITHDRAWN | "Withdrawn by you" | — | — |

## 3. Actions by status and role

✓ = allowed; (a) = only if assigned to the idea; (o) = only the owner.

| Status | Employee (owner) | Reviewer | Committee | Implementation owner | Admin |
|---|---|---|---|---|---|
| DRAFT | edit, submit, delete (o) | — | — | — | — |
| SUBMITTED | view progress (o) | — | view | — | view |
| AI_EVALUATED | edit + resubmit, accept/dismiss/apply suggestions, link, send to review, withdraw (o) | re-run, correct categories (a) | re-run, correct categories, merge | — | re-run, merge |
| UNDER_REVIEW | comment, withdraw (o) | review, comment, decline, re-run, correct categories, link (a) | add reviewers, comment, re-run, merge | — | reassign, re-run, merge |
| NEEDS_REVISION | edit + resubmit, withdraw (o) | comment (a) | comment, re-run, merge | — | re-run, merge |
| COMMITTEE_REVIEW | comment (o) | comment (a) | decide, comment, re-run, merge | — | merge |
| APPROVED | view | view (a) | create project | — | create project |
| PARKED | view | view (a) | reopen | — | view |
| IN_IMPLEMENTATION | view, comment | view (a) | view | manage milestones, post updates, record impact | manage |
| COMPLETED | view | view (a) | view | record impact | manage |

Every user is also an employee for their own ideas. The backend computes these as `allowedActions` per request.

## 4. Revision cycle

1. A reviewer (or the committee) requests revision with specific asks → NEEDS_REVISION; `revision_count + 1` happens when the owner resubmits.
2. The owner edits and resubmits → new version → full AI pipeline (new AUTOMATIC run, active manual category overrides respected) → AI_EVALUATED → owner sends to review again.
3. Reviews are per version: previous reviewers are re-assigned by default (continuity), falling back to auto-assignment if they are unavailable.
4. After 3 revisions (`workflow.max_revisions`), reviewers can no longer request revision; the idea goes to the committee.
5. The idea page shows the version timeline with the score delta between versions.

## 5. Evaluation run lifecycle (multi-agent)

Phase 1 state machine (orchestration §5.4), business view:

| Run status | What users see | Next |
|---|---|---|
| PLANNED | "Preparing specialists" | RUNNING (automatic) or AWAITING_SELECTION |
| AWAITING_SELECTION | Owner: "Specialist selection is being confirmed". `ai:evaluate` users: notification + selection dialog | Started by a user, or auto-start after 24 h |
| RUNNING | Live chips per agent ("Security Agent ✓ 6.2 s", "DBA Agent …") | AGGREGATING when all agents finish |
| AGGREGATING | "Combining findings" | COMPLETED / PARTIAL / FAILED |
| COMPLETED | Report, status COMPLETE | — |
| PARTIAL | Report with "Partial" banner and the missing specialists | Retry failed agents → re-aggregation |
| FAILED | "No specialist evaluation yet — heuristic estimate shown" | Retry |
| CANCELLED | "Run cancelled" (user or timeout) | New run |

The idea status moves to AI_EVALUATED when the pipeline finishes, whether the run is COMPLETED, PARTIAL or FAILED (heuristic) — the evaluation's status is shown separately, so incompleteness is never hidden and never blocks the workflow.

## 6. Review assignment lifecycle

`ASSIGNED → IN_PROGRESS (first save) → SUBMITTED`; side exits `DECLINED` (reviewer declines → auto-reassign) and `EXPIRED` (idea merged or withdrawn). Overdue is a flag (`due_at` passed), not a status.

## 7. Implementation project lifecycle

```mermaid
stateDiagram-v2
    direction LR
    [*] --> PLANNED : project created (idea → IN_IMPLEMENTATION)
    PLANNED --> ACTIVE : ≥ 1 milestone and ≥ 1 metric
    ACTIVE --> ON_HOLD : owner / committee
    ON_HOLD --> ACTIVE
    ACTIVE --> COMPLETED : all milestones done/cancelled (idea → COMPLETED)
    PLANNED --> CANCELLED : committee
    ACTIVE --> CANCELLED : committee
    ON_HOLD --> CANCELLED : committee
```

Cancelling a project (committee, with rationale) moves the idea back to **APPROVED** with a history entry, so the decision record is preserved; a new project can be created later. This is a Phase 2 addition to the Phase 1 transition table (new transition **T17: IN_IMPLEMENTATION → APPROVED**, actor `implementation:assign`, precondition project cancelled, side effects: history, notify submitter and owner). Recorded in the Phase 1 system-workflow document.

Milestones: `NOT_STARTED → IN_PROGRESS → DONE`, with `BLOCKED` and `CANCELLED` side states. Impact measurements continue after COMPLETED.

## 8. Timers and scheduled checks

| Timer | Value | Effect |
|---|---|---|
| Review due | assigned + 5 days | Reminder 24 h before; overdue flag |
| HYBRID auto-start | 24 h | Recommended plan starts |
| Parked revisit | `revisit_on` (default +90 days) | Back in committee queue; committee notified |
| Stale revision | 30 days in NEEDS_REVISION | Listed for committee |
| Approved without project | > 7 days | Highlighted in committee queue |
| Milestone due | 3 days before | `MILESTONE_DUE` notification |
| Metric without measurement | target date passed | Flag on dashboard |
