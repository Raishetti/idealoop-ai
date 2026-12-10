# Requirements Document

Phase 2 — Information Gathering · Draft for approval · 2026-12-08
Sources: `InnovateX_ProblemStatement26.pdf`, project brief, Enhancement Request "Dynamic Multi-Agent and Multi-Model Evaluation System", Phase 1 [architecture-overview.md §2](../01-architecture/architecture-overview.md)

Phase 1 extracted the requirements and gave them IDs (FR, NFR, AI, MA). This document is the **authoritative, refined** requirement set for Phases 3–5: it keeps the Phase 1 IDs, adds the detail gathered in Phase 2, records new requirements found here, and traces every mandatory requirement to business rules, user stories and acceptance criteria. Where this document and Phase 1 differ, this document wins and the Phase 1 file is updated.

## 1. Scope

**In scope:** the full idea lifecycle (submission → AI evaluation → duplicate detection → AI suggestions → review and discussion → committee decision → implementation tracking → impact measurement), multi-agent multi-model evaluation with its admin modules, role-based access for five roles, dashboards, and a seeded demo on the 8 sample ideas.

**Out of scope:** SSO, real email delivery, HRMS/Slack/Teams integrations, mobile apps, multi-tenancy, multiple languages, autonomous tool-calling agents (MA-20, optional).

## 2. Glossary

| Term | Meaning |
|---|---|
| Idea version | Immutable snapshot of an idea at each submission |
| Agent | Configured AI specialist (instructions, criteria, context, schema, model chain); evaluators score, system agents do platform tasks |
| Model | A callable LLM registered under a provider |
| Category | Routing concept that decides which agents evaluate an idea |
| Evaluation run | One execution of classification, selection, agents and aggregation for an idea version |
| Consolidated report | The single evaluation shown to users (`idea_evaluations`), produced by aggregation |
| Coverage | Every weighted criterion assessed by at least one PRIMARY agent |
| Report status | COMPLETE / PARTIAL / INSUFFICIENT / HEURISTIC |
| Clarity gate | Rule that marks vague ideas `NEEDS_CLARIFICATION` instead of scoring them confidently |
| Restricted preview | Minimal view of a similar idea the user is not allowed to see |

## 3. The five mandatory capabilities (acceptance anchor)

| # | PDF min-have | Requirements | Stories | Final acceptance |
|---|---|---|---|---|
| 1 | AI-powered idea evaluation & scoring with concise rationale | FR-02, FR-03, FR-04, FR-26, AI-01, AI-02, AI-10, MA-01…MA-19 | US-10…US-14, US-37…US-48 | FA-1 |
| 2 | Duplicate & overlap detection, explain overlap, merge or link | FR-05, FR-06, FR-07, FR-24, AI-03, AI-04 | US-06, US-15…US-18 | FA-2 |
| 3 | AI-generated improvement suggestions | FR-08, FR-09, AI-05 | US-19, US-20 | FA-3 |
| 4 | Review workflow, comments & decisions, clear status transitions | FR-10…FR-13, FR-22 | US-21…US-29 | FA-4 |
| 5 | Implementation tracking & impact dashboard (planned vs. realised) | FR-14…FR-16 | US-30…US-36 | FA-5 |

FA-1…FA-5 are defined in [acceptance-criteria.md §14](acceptance-criteria.md).

## 4. Functional requirements (refined)

Priority: M mandatory · S should · O optional. Rules = [business-rules.md](business-rules.md). Stories = [user-stories.md](user-stories.md).

| ID | Requirement (Phase 2 detail in italics) | P | Rules | Stories |
|---|---|---|---|---|
| FR-01 | Create, save draft, edit, submit ideas. *Fields and limits per BR-S01; drafts private; optimistic locking* | M | BR-S01…S09 | US-05, US-07, US-09 |
| FR-02 | Evaluate every submitted idea on clear criteria. *Six criteria: the PDF's four plus technical complexity and risk (decision 5)* | M | BR-E01…E04 | US-10 |
| FR-03 | Per-criterion score and concise rationale, no black-box number. *Rationale cites evidence from the idea; calculation table shown* | M | BR-E03, BR-E08 | US-10 |
| FR-04 | Strengths, weaknesses (concerns), risks. *Risks carry domain, severity, likelihood, mitigation and source agents* | M | BR-E08 | US-10, US-11 |
| FR-05 | Similar ideas before and after submission. *Live check from 40 chars, debounced; after-submission adjudication* | M | BR-S04, BR-D01…D04 | US-06, US-15 |
| FR-06 | Explain overlap with a similarity score. *Shared concepts and differences across problem, users, mechanism, channel, benefit* | M | BR-D02 | US-15, US-16 |
| FR-07 | Link related ideas; merge duplicates with credit preserved | M | BR-D05…D07 | US-17, US-18 |
| FR-08 | Actionable improvements: problem statement, MVP scope, edge cases, risks, success metrics. *Attributed to source specialists* | M | BR-I01 | US-19 |
| FR-09 | Accept/dismiss suggestions and apply them to a new version | S | BR-I02, BR-I03 | US-20 |
| FR-10 | Threaded discussion with @mentions. *One reply level; reviewers-only comments; 15-min edit window* | M | BR-A02, BR-A03 | US-23 |
| FR-11 | Structured reviewer feedback and recommendation. *Blind review; optional criterion ratings; revision requests* | M | BR-V01…V09 | US-21, US-22, US-24 |
| FR-12 | Committee decision with recorded rationale | M | BR-CD01…CD06 | US-27, US-28, US-29 |
| FR-13 | Enforced status transitions with full history. *T1–T16 + T17 (project cancellation, Phase 2)* | M | BR-G02 | US-08, US-28 |
| FR-14 | Implementation project with owner, milestones, status updates | M | BR-P01…P06 | US-30, US-31, US-32 |
| FR-15 | Planned vs. realised impact per implementation | M | BR-P07…P11 | US-33 |
| FR-16 | Impact dashboard (submissions, approval rate, under review, implementation progress, department split, score distribution, planned vs. realised, trend) | M | BR-G04, BR-P11 | US-34, US-35 |
| FR-17 | Login, logout, forgot/reset password | M | — | US-01, US-02 |
| FR-18 | Role-based access for five roles | M | RL-01…RL-06 | US-01, US-04 |
| FR-19 | Admin manages users, roles, departments | M | RL-01…RL-05 | US-04 |
| FR-20 | Admin configures criteria weights, themes, thresholds. *Also agent limits, classification and duplicate settings* | S | BR-E02, BR-C06 | US-44 |
| FR-21 | In-app notifications | S | — | US-49 |
| FR-22 | Reviewer auto-assignment and deadlines | S | BR-V02…V05 | US-21 |
| FR-23 | Re-evaluation on revision with score comparison | S | BR-RV01…RV03 | US-14 |
| FR-24 | Side-by-side comparison | S | BR-D04 | US-16 |
| FR-25 | Idea list with search, filters, sorting | S | BR-A01 | US-08 |
| FR-26 | Clarity gate with questions | S | BR-E05 | US-12 |
| FR-27…FR-29 | CSV export, upvotes, committee briefing pack | O | — | — |
| **FR-30** (new) | **Employee dashboard**: my ideas by status, recent activity, AI recommendations awaiting action, my innovation statistics (brief §3.3) | M | BR-A01 | US-36 |
| **FR-31** (new) | **Project cancellation** by the committee returns the idea to APPROVED (T17) with rationale | S | — | US-30 |
| **FR-32** (new) | **Demo reset** command restoring the seeded state, optionally reusing the last AI results without new API calls | S | BR-G04 | — (operational; tested in E2E) |

## 5. Multi-agent requirements (refined)

| ID | Requirement (Phase 2 detail) | P | Spec | Stories |
|---|---|---|---|---|
| MA-01 | Category catalogue, up to 3 per idea. *8 categories seeded* | M | category-mapping §1 | US-43 |
| MA-02 | Classification with confidence, rationale, uncertainty fallback. *Rules CL-01…CL-08* | M | category-mapping §4 | US-11 |
| MA-03 | Manual category correction with history | M | BR-C03 | US-26 |
| MA-04 | Agent registry with immutable versions. *19 evaluators + 4 system agents seeded* | M | agent-specification | US-38 |
| MA-05 | Model registry with secure credentials. *Tiers REASONING / ECONOMICAL / FAKE* | M | model-configuration-requirements | US-41, US-42 |
| MA-06 | Independent agent/model configuration; fallback chains; compatibility validation | M | MC-01…MC-08 | US-38, US-42 |
| MA-07 | Category → agent mappings, baseline and coverage agents | M | category-mapping §2–3 | US-43 |
| MA-08 | AUTOMATIC / HYBRID / MANUAL selection; de-duplication; no silent exclusion | M | BR-C04…C11 | US-45 |
| MA-09 | Stored execution plan with estimate | M | Phase 1 orchestration §4.4 | US-45, US-47 |
| MA-10 | Concurrent execution, timeouts, retries, fallback models, validation | M | BR-X01…X03 | US-47 |
| MA-11 | Partial-failure handling and retry | M | BR-X04…X09 | US-13, US-46 |
| MA-12 | Transparent aggregation. *Worked example in evaluation-criteria §5* | M | evaluation-criteria §4 | US-10 |
| MA-13 | Consolidated report covering the request's seven aspects | M | Phase 1 orchestration §6.7 | US-10, US-11 |
| MA-14 | Execution transparency vs. employee view | M | user-roles-and-permissions §4 | US-47 |
| MA-15 | Test before activation; execution history | M | AG-04 | US-39, US-40 |
| MA-16 | Usage, cost, latency, failure tracking | M | model-configuration-requirements §6 | US-48 |
| MA-17 | Admin screens: agent dashboard, agent configuration, model management, category configuration | M | — (Phase 3) | US-37…US-43 |
| MA-18 | Reproducible history | M | BR-E04, MC-05 | US-38 |
| MA-19 | Agents advise only | M | BR-G01, BR-CD06 | US-28 |
| MA-20 | Autonomous tool loops | O | ADR-021 | — |

## 6. AI requirements (refined)

| ID | Requirement | P | Phase 2 detail |
|---|---|---|---|
| AI-01 … AI-10 | As Phase 1 | — | Rubrics finalised in evaluation-criteria §2 |
| AI-03 | Semantic similarity with explanation | M | Related threshold lowered to 0.45 (provisional, calibrate in Phase 4) |
| AI-04 | Related ≠ duplicate (IDEA-001/002/003) | M | Expected verdicts in sample-data-analysis §3 |
| AI-08 | Fallback when the provider is unavailable | M | Lexical fallback uses a domain glossary (threshold 0.20) — measured necessary, see sample-data-analysis §4 |
| **AI-11** (new) | Lexical fallback must detect the IDEA-001/002/003 cluster without any embedding model or LLM | M | ADR-030 |
| **AI-12** (new) | Seeded AI results are produced only by running the pipeline; the seed fails rather than inserting placeholders | M | sample-data-analysis §6.3 |

## 7. Non-functional requirements

Unchanged from Phase 1 (NFR-01…NFR-14). Phase 2 clarifications:

| ID | Clarification |
|---|---|
| NFR-03 | "Fully usable" without AI = every workflow step works; AI panels show labelled fallback output |
| NFR-05 | Applies to seeded human content too: reviews and comments in the seed carry a "Demo" marker |
| NFR-08 | The 45 s target is p95 for the **whole pipeline** with default settings (6 agents, concurrency 4); the 120 s run timeout is the hard stop. For the demo, quote "under a minute" |
| NFR-10 | Score colours always have a text label; charts have table alternatives |

## 8. Data requirements

| ID | Requirement |
|---|---|
| DR-01 | Only fictional data; organisation shown as "Northwind Labs (fictional)" |
| DR-02 | The 8 sample ideas are stored verbatim (artefacts restored only), `source = SAMPLE_DATASET`, original reference codes |
| DR-03 | Demo impact data flagged `is_demo_data` and badged |
| DR-04 | Raw model outputs kept 30 days, then removed |
| DR-05 | Audit log is append-only and excludes secrets |

## 9. Constraints and assumptions

- Phase 1 assumptions stand (single organisation, demo scale, INR, English, simulated email, AI key optional).
- **New:** the embedding model could not be downloaded in the Phase 2 workspace; duplicate thresholds are provisional until measured in Phase 4 (procedure in sample-data-analysis §4.4).
- **New:** model pricing is not seeded; admins enter it from provider price lists.

## 10. Changes made to Phase 1 documents in this phase

| Phase 1 file | Change | Reason |
|---|---|---|
| `database-design.md` §4.2 | `duplicate.related_threshold` 0.60 → 0.45; new `duplicate.lexical_related_threshold` 0.20; criteria code list shows all 6 codes | Calibration (sample-data-analysis §4); fixes a stale 4-code list |
| `ai-architecture.md` §5.2 | Threshold values and glossary-based lexical fallback | Same |
| `ai-orchestration-architecture.md` §8 | Points to the final routing in sample-data-analysis §5 | Phase 1 said routing would be finalised in Phase 2 |
| `system-workflow.md` §1.1 | Adds T17 (project cancelled → APPROVED) | Gap found while defining the project lifecycle |
| `architecture-decisions.md` | Adds ADR-030 (glossary-based lexical fallback) | New decision |
| `architecture-overview.md` §2 | Adds FR-30…FR-32, AI-11, AI-12 | New requirements |
