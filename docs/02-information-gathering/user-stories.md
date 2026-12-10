# User Stories

Phase 2 — Information Gathering · Draft for approval · 2026-12-08

Format: *As a ⟨role⟩, I want ⟨capability⟩, so that ⟨benefit⟩.* Each story lists its priority (M/S/O), requirement IDs and main business rules. Acceptance criteria with the same number are in [acceptance-criteria.md](acceptance-criteria.md) (US-07 → AC-07.x).

## E1 — Access

| ID | Story | P | Req | Rules |
|---|---|---|---|---|
| US-01 | As any user, I want to log in with email and password and land on my role's home screen, so that I can start work quickly. | M | FR-17, FR-18 | RL-04 |
| US-02 | As any user, I want to reset a forgotten password via a time-limited link, so that I can regain access without an admin. | M | FR-17 | — |
| US-03 | As a demo presenter, I want a role switcher on the login page in demo mode, so that I can show every role in one session. | S | Demo | — |
| US-04 | As an administrator, I want to create, deactivate and assign roles to users and manage departments, so that access matches responsibilities. | M | FR-18, FR-19 | RL-01…RL-05 |

## E2 — Idea submission and tracking

| ID | Story | P | Req | Rules |
|---|---|---|---|---|
| US-05 | As an employee, I want to save an idea as a private draft, so that I can finish it later. | M | FR-01 | BR-S01, BR-S02 |
| US-06 | As an employee, I want to see similar existing ideas while I type, so that I can avoid duplicating someone else's work. | M | FR-05 | BR-S04, BR-D04 |
| US-07 | As an employee, I want to submit my idea and see the AI specialists evaluating it live, so that I know it is being processed. | M | FR-01, MA-10 | BR-S05, BR-E01 |
| US-08 | As an employee, I want to list my ideas with status, score and next step, and open each idea's history, so that I can track progress. | M | FR-13, FR-25 | BR-A01, BR-G02 |
| US-09 | As an employee, I want to edit and resubmit my idea after feedback, or withdraw it, so that I can improve it or stop it. | M | FR-01, FR-23 | BR-S06, BR-RV01 |

## E3 — AI evaluation (min-have 1)

| ID | Story | P | Req | Rules |
|---|---|---|---|---|
| US-10 | As an employee, I want a consolidated evaluation with an overall score, per-criterion scores and plain-language rationale, so that I understand how my idea was judged. | M | FR-02, FR-03, MA-12, MA-13 | BR-E03, BR-E08 |
| US-11 | As an employee, I want to see which categories my idea was placed in, which specialists evaluated it and why, and each specialist's findings, so that the evaluation is explainable. | M | FR-04, MA-02, MA-13 | BR-E08 |
| US-12 | As an employee with a vague idea, I want specific clarification questions instead of a falsely precise score, so that I know what to add. | S | FR-26 | BR-E05 |
| US-13 | As an employee or reviewer, I want an incomplete evaluation clearly marked with what is missing, so that I never mistake it for a complete one. | M | MA-11 | BR-X05, BR-X06 |
| US-14 | As an employee, I want to compare evaluations between versions of my idea, so that I can see whether my changes helped. | S | FR-23 | BR-E04 |

## E4 — Duplicate and overlap detection (min-have 2)

| ID | Story | P | Req | Rules |
|---|---|---|---|---|
| US-15 | As an employee or reviewer, I want similar ideas listed with a similarity score, the shared concepts, the differences and a recommended action, so that I can judge overlap. | M | FR-05, FR-06, AI-03, AI-04 | BR-D01…D04 |
| US-16 | As a reviewer, I want to compare two ideas side by side, so that I can decide whether they are related or the same. | S | FR-24 | BR-D04 |
| US-17 | As an idea owner or reviewer, I want to link related ideas or dismiss a false match with a reason, so that related work is connected. | M | FR-07 | BR-D05, BR-D07 |
| US-18 | As a committee member, I want to merge a true duplicate into another idea while keeping the contributor's credit, so that effort is consolidated fairly. | M | FR-07 | BR-D06 |

## E5 — Improvement suggestions (min-have 3)

| ID | Story | P | Req | Rules |
|---|---|---|---|---|
| US-19 | As an employee, I want actionable suggestions (sharper problem statement, MVP scope, edge cases, risks, success metrics), each showing which specialist raised it, so that I can strengthen my idea. | M | FR-08, AI-05 | BR-I01 |
| US-20 | As an employee, I want to accept or dismiss each suggestion and apply accepted ones to my idea, so that improving it takes little effort. | S | FR-09 | BR-I02 |

## E6 — Review and discussion (min-have 4)

| ID | Story | P | Req | Rules |
|---|---|---|---|---|
| US-21 | As a reviewer, I want a queue of ideas assigned to me with due dates and AI status, so that I can prioritise my reviews. | M | FR-11, FR-22 | BR-V02…V05 |
| US-22 | As a reviewer, I want to submit structured feedback, optional criterion ratings and a recommendation, so that the committee gets a clear assessment. | M | FR-11 | BR-V06, BR-V07 |
| US-23 | As any participant, I want threaded comments with @mentions and reviewers-only notes, so that discussion stays in one place. | M | FR-10 | BR-A02, BR-A03 |
| US-24 | As a reviewer, I want to request specific revisions, so that the owner knows exactly what to change. | M | FR-11 | BR-V06, BR-V08, BR-RV01 |
| US-25 | As an assigned reviewer, I want to re-run the AI evaluation with a stated reason (e.g. missing perspective), so that I can get a better assessment without bypassing accountability. | S | MA-08 | BR-R01…R04 |
| US-26 | As an assigned reviewer, I want to correct an idea's categories with a reason, so that the right specialists evaluate it. | M | MA-03 | BR-C03 |

## E7 — Committee decisions (min-have 4)

| ID | Story | P | Req | Rules |
|---|---|---|---|---|
| US-27 | As a committee member, I want a queue of reviewed ideas with AI summary, reviews and discussion in one view, so that we can decide efficiently. | M | FR-12 | BR-CD06 |
| US-28 | As a committee member, I want to approve, reject, park or request revision with a recorded rationale, so that decisions are transparent. | M | FR-12, FR-13, MA-19 | BR-CD01…CD05 |
| US-29 | As a committee member, I want parked ideas to return to our queue on their revisit date, so that good ideas are not forgotten. | S | FR-12 | BR-CD04 |

## E8 — Implementation and impact (min-have 5)

| ID | Story | P | Req | Rules |
|---|---|---|---|---|
| US-30 | As a committee member, I want to create an implementation project for an approved idea with an owner, milestones and planned impact metrics, so that delivery is accountable. | M | FR-14, FR-31 | BR-P01…P03, BR-I03 |
| US-31 | As an implementation owner, I want to update milestone status and see progress update automatically, so that status is always current. | M | FR-14 | BR-P04, BR-P06 |
| US-32 | As an implementation owner, I want to post status updates with health (on track / at risk / off track), so that stakeholders see risks early. | M | FR-14 | BR-P05 |
| US-33 | As an implementation owner, I want to record actual measurements against planned metrics, so that realised impact can be compared with the plan. | M | FR-15 | BR-P07…P10 |

## E9 — Dashboards (min-have 5)

| ID | Story | P | Req | Rules |
|---|---|---|---|---|
| US-34 | As a committee member or admin, I want an analytics dashboard (submissions, approval rate, under review, implementation progress, departments, score distribution, planned vs. realised impact, trend), so that I can see the programme's health. | M | FR-16 | BR-G04, BR-P11 |
| US-35 | As a dashboard user, I want to filter by date range and department, so that I can focus on what matters to me. | M | FR-16 | — |
| US-36 | As an employee, I want my own dashboard with my ideas by status, recent activity, AI suggestions awaiting action and my statistics, so that I know what to do next. | M | FR-30 | BR-A01 |

## E10 — Multi-agent and model administration

| ID | Story | P | Req | Rules |
|---|---|---|---|---|
| US-37 | As an admin, I want an agent dashboard (total/active/inactive agents, categories covered, executions, average response time, failure rate), so that I can monitor the AI system. | M | MA-16, MA-17 | — |
| US-38 | As an admin, I want to create and edit agents (responsibilities, instructions, criteria, context, schema, model chain, execution settings) with versioned changes, so that improvements never alter past evaluations. | M | MA-04, MA-06, MA-18 | BR-M04, AG-01…AG-05 |
| US-39 | As an admin, I want to test an agent on a sample idea before activating it, so that broken configurations never reach users. | M | MA-15 | AG-04 |
| US-40 | As an admin, I want to activate, deactivate or archive agents and see their execution history, so that I control which specialists run. | M | MA-15 | BR-M04 |
| US-41 | As an admin, I want to register providers and set credentials securely, so that agents can call models without exposing keys. | M | MA-05 | MC-01, model-config §7 |
| US-42 | As an admin, I want to register and enable/disable models, edit capabilities and pricing, and see availability and usage, so that I can choose and swap models safely. | M | MA-05, MA-06 | MC-01…MC-08 |
| US-43 | As an admin, I want to create categories, assign agents as mandatory/default/optional and see a coverage matrix, so that routing is configurable without code. | M | MA-01, MA-07 | category-mapping §6 |
| US-44 | As an admin, I want to configure criteria weights, agent limits and AI thresholds and see the effect on cost and latency, so that I can balance depth against cost. | S | FR-20 | BR-E02, BR-C06 |
| US-45 | As a committee member or assigned reviewer, I want to preview the recommended agents and add or remove agents before a run (HYBRID/MANUAL), so that the evaluation fits the idea. | M | MA-08, MA-09 | BR-C04, BR-C08 |
| US-46 | As a committee member or assigned reviewer, I want to retry a failed agent, so that a temporary failure does not leave the evaluation incomplete. | M | MA-11 | BR-X07 |
| US-47 | As a reviewer or admin, I want an execution-transparency view (agents selected and why, models used, timestamps, retries, failures), so that I can trust and audit the evaluation. | M | MA-09, MA-10, MA-14 | user-roles §4 |
| US-48 | As an admin, I want token usage, estimated cost, latency and failure rates per model, agent and provider, so that I can control spend and reliability. | M | MA-16 | model-config §6 |

## E11 — Notifications and resilience

| ID | Story | P | Req | Rules |
|---|---|---|---|---|
| US-49 | As any user, I want in-app notifications for assignments, status changes, mentions, decisions, partial evaluations and selection requests, so that I don't miss what needs me. | S | FR-21 | — |
| US-50 | As any user, I want the platform to keep working when the AI provider is down, with clearly labelled fallback results, so that the process never stops. | M | NFR-03, AI-08, AI-11 | BR-X05, BR-D03 |

## Story map to the golden-path demo (input for Phase 3)

| Demo step | Stories |
|---|---|
| Employee submits IDEA-004 live, watches specialists run | US-06, US-07 |
| Consolidated report, specialist findings, transparency tab | US-10, US-11, US-47 |
| Similar ideas: 001/002/003 cluster on IDEA-002 | US-15, US-16, US-17 |
| Suggestions accepted and applied | US-19, US-20 |
| Reviewer reviews IDEA-001, comments, recommends | US-21…US-24 |
| Committee decides IDEA-005 | US-27, US-28 |
| Owner updates IDEA-003 milestones and impact | US-31…US-33 |
| Dashboard planned vs. realised (IDEA-003, IDEA-007) | US-34, US-35 |
| Admin: agent dashboard, change a model, test agent | US-37, US-39, US-42 |
