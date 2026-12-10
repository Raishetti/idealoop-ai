# User Journeys

Phase 3 — Design · Draft for approval · 2026-12-08
Based on the Phase 5 E2E journeys in the brief and the stories in [user-stories.md](../02-information-gathering/user-stories.md). Screen IDs: [screen-inventory.md](screen-inventory.md). All people and data are fictional (seed in sample-data-analysis §6).

## J1 — Employee: submit, understand, improve (Neha Iyer, DBA)

| # | Step | Screen | What the user sees | Design intent |
|---|---|---|---|---|
| 1 | Logs in | S-01 → S-04 | Dashboard: IDEA-007 completed with realised impact; draft IDEA-004 under "Needs your attention" | Start from what needs action |
| 2 | Opens the draft, completes it | S-10 | As she types the description, the similar-ideas hint stays quiet (no real match) | Duplicate check is ambient, not a gate |
| 3 | Submits | S-12 | "Idea submitted". Steps light up: categories found (Database, Development, with reasons); six specialist chips start; each turns ✓ with its time | The wait itself shows the multi-agent capability |
| 4 | Reads the evaluation | S-14 | Overall score with range and confidence; Feasibility conflict flagged; risk register; specialists and why each was chosen | Reasoning before number |
| 5 | Opens the Security specialist | AgentResultDrawer | Findings about sending schema to an external AI service, recommendation to run on-premises | Each perspective preserved |
| 6 | Reviews suggestions, accepts two, applies | S-16 → S-11 → S-12 | Diff of changes; new version; re-run; score delta "+4" in the version timeline | Improvement is low effort and visible |
| 7 | Sends to review | S-13 | DecisionColumn: "Send to review"; LoopRail moves to Under review with due date | Always clear who acts next |
| 8 | Tracks status | S-04, notifications | Status changes and reviewer questions arrive as notifications | — |

Failure paths designed: AI unavailable (heuristic banner, journey continues); partial evaluation (banner; reviewer can retry); validation errors (inline + summary); stale edit (reload prompt).

## J2 — Reviewer: assess and recommend (Arjun Patel, DEV)

| # | Step | Screen | Sees / does |
|---|---|---|---|
| 1 | Notification "Review assigned: IDEA-001" | S-17 | Queue with due date (day 2 of 5), AI score and status |
| 2 | Opens the review | S-18 | Split view: idea + evaluation summary left, review form right |
| 3 | Checks overlap | S-15 → S-15a | IDEA-002 and IDEA-003 related; compare shows Slack vs Teams vs CI/CD enforcement |
| 4 | Links IDEA-001 to IDEA-003 | S-15 | Link created; both owners notified |
| 5 | Asks a question | Discussion | "How is idle detected?" with @Asha |
| 6 | Optionally re-runs with reason "Missing perspective" adding Cloud Architect (HYBRID) | S-14b | Coverage check, cost estimate, reason required, "2 re-runs left today" |
| 7 | Submits recommendation | S-18 | Needs revision with two specific requests, or Approve; sets criterion ratings, then sees AI ratings beside his |

## J3 — Committee: decide (Priya Menon, PMO)

| # | Step | Screen | Sees / does |
|---|---|---|---|
| 1 | Opens committee queue | S-19 | IDEA-005 waiting 2 days; review: approve with conditions |
| 2 | Reads the idea | S-13 | Evaluation (Finance + HR; Compliance flags mailbox-access consent), review summary, discussion |
| 3 | Discusses | Discussion | Committee comments (reviewers-only where needed) |
| 4 | Records decision | S-20 | Approve with condition "Consent and data-minimisation review before pilot", owner, rationale. AI advisory distribution shown only as "For context" |
| 5 | Creates the project | S-22 | Milestones; planned metric "Finance hours saved / month: 12" pre-filled from the accepted success-metric suggestion |

## J4 — Implementation owner: deliver and measure (Kiran Rao, DEVOPS)

| # | Step | Screen | Sees / does |
|---|---|---|---|
| 1 | Home | S-07 | IDEA-003 project, 60% progress, next milestone due in 3 days |
| 2 | Updates milestone "Nightly teardown in staging" → Done | S-23 | Progress recomputes to 80%; automatic milestone update in feed |
| 3 | Posts an update | S-23 | Health On track, note |
| 4 | Records a measurement | S-23 | Staging cost this month; attainment bar updates; "Demo data" badge on seeded points, none on the new one |

## J5 — Administrator: manage and configure (Admin User)

| # | Step | Screen | Sees / does |
|---|---|---|---|
| 1 | Manages users | S-25 | Adds a reviewer role to a user |
| 2 | Configures permissions | S-26 | Views the role matrix (no changes needed) |
| 3 | Checks AI health | S-30 | 19 evaluators active, failure rate, Performance agent trimmed often by the agent limit |
| 4 | Switches the Security agent to a different model | S-32 | Draft v2 → model chain → compatibility ✓ → test on IDEA-007 → publish with change note |
| 5 | Reviews categories | S-35 | Coverage matrix shows no gaps |
| 6 | Views analytics | S-24 | Programme dashboard |

## J6 — Multi-agent transparency (reviewer or admin)

1. Opens S-14 → Transparency: plan with reasons ("Database: mandatory", "coverage: technical complexity"), trimmed agents ("capacity limit"), models per attempt, retries.
2. Sees one agent retried on a fallback model ("Security agent · fallback model · 2 attempts").
3. If an agent failed: banner → "Retry agent" → row returns to running → report regenerates; history keeps both reports.

## Golden-path demo script (≈ 8 minutes)

Pre-demo: `npm run demo:reset --reuse-ai-results`; LLM key configured; browser at the login page in demo mode.

| Time | Presenter does | Audience sees | Capability |
|---|---|---|---|
| 0:00 | Login page: "Every role in one session" | Role switcher | — |
| 0:20 | As **Neha** (employee): dashboard, open draft IDEA-004, submit | Form, similar-ideas hint | Submission |
| 0:50 | Live run | Categories Database + Development with reasons; 6 specialist chips finishing one by one; score bar fills | **Min-have 1 + multi-agent** |
| 1:50 | Evaluation tab | Score 7x with range, criteria with rationale, Feasibility conflict, risk register | Explainability |
| 2:30 | Open Security specialist; Transparency tab | Independent perspective; models and reasons | Multi-agent, multi-model |
| 3:00 | Suggestions: accept MVP scope and a success metric | Attributed suggestions | **Min-have 3** |
| 3:30 | Switch to **Rohan**; open IDEA-002 → Similar ideas → Compare with IDEA-001 | Related, not duplicates; differences table | **Min-have 2** |
| 4:30 | Switch to **Arjun** (reviewer): IDEA-001 review, comment, recommend | Blind review, structured form | **Min-have 4** |
| 5:30 | Switch to **Priya** (committee): IDEA-005 decision with rationale | AI shown only "for context"; LoopRail moves to Approved | **Min-have 4** |
| 6:15 | Switch to **Kiran** (owner): IDEA-003 milestone done, record measurement | Progress and attainment update | **Min-have 5** |
| 7:00 | Analytics | Funnel, planned vs. realised (IDEA-003, IDEA-007), Demo data badges | **Min-have 5** |
| 7:30 | **Admin**: agent dashboard, Security agent versions | Configurable agents and models | Enhancement |
| 8:00 | Close: "AI advises, people decide" — point at the marigold vs. pine colour split | | — |

Fallback if the network fails: the same script runs on the heuristic fallback; the presenter points out the labelled "AI unavailable" banner as a resilience feature.
