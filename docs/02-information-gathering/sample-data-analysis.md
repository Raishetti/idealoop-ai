# Sample Data Analysis

Phase 2 — Information Gathering · Draft for approval · 2026-12-08
Sources: `InnovateX_ProblemStatement26.pdf` (sample data section), [ai-architecture.md §5](../01-architecture/ai-architecture.md), [ai-orchestration-architecture.md §8](../01-architecture/ai-orchestration-architecture.md)

This document analyses the eight sample ideas supplied in the problem statement, calibrates duplicate detection against them, fixes their expected classification and agent routing, and defines the seed data strategy.

**What this document is not:** the expectations below are *test targets* for Phase 5, written by a human analyst. They are not AI results and must never be seeded as evaluations. Seeded AI results are produced by running the real pipeline at seed time (Phase 1 rule, [database-design.md §7](../01-architecture/database-design.md)).

---

## 1. Original sample data (restored wording)

The PDF's extracted text contains font-encoding artefacts ("Ytle", "descripYon", "Microso_", "hogixes", "Beler"). They are restored below. Restorations are limited to those artefacts; **no other word is changed**. The seed uses exactly this text.

| ID | Department | Title | Description | Expected impact |
|---|---|---|---|---|
| IDEA-001 | QA | Automated QA Environment Booking Bot | A Slack bot that lets QA engineers reserve staging servers in 2-hour blocks and auto-releases them if idle, preventing accidental overwrites during regression runs. | Saves ~5 hours/week of blocked testing across 4 squads. |
| IDEA-002 | Dev | Shared Staging Server Scheduler in Teams | Build a calendar booking tool inside Microsoft Teams so developers and testers can lock test environments before deploying branches and avoid clashing. | Eliminates deployment collisions before release sign-off. |
| IDEA-003 | DevOps | Smart Staging Lock & Auto-Teardown | Integrate CI/CD pipelines with a lightweight lock manager that blocks deployments to staging if active automated tests are running, and spins down idle containers at night. | Cuts cloud staging costs by 25% and stops mid-test deployment failures. |
| IDEA-004 | DBA | AI-Assisted Database Migration Reviewer | Scan SQL migration scripts in pull requests to flag missing indexes, table-locking ALTER statements, and rollback risks before DBA approval. | Reduces production hotfixes and speeds up PR review turnaround by 40%. |
| IDEA-005 | PMO | One-Click Client Holiday & Leave Sync | Parse outgoing OOO emails and calendar invites to flag mismatches between internal HRMS leave records and client billing sheets before month-end invoicing. | Prevents invoice disputes and saves 12 hours/month for Finance. |
| IDEA-006 | Admin | Free Coffee Machine on 3rd Floor | Install an espresso machine near the east wing pantry so people don't have to walk downstairs. | Better employee mood. |
| IDEA-007 | DBA | Automated PII Masking for Lower Environments | An automated data-sanitization pipeline that masks customer emails, phone numbers, and PAN/Aadhaar fields whenever production snapshots are cloned to QA. | 100% compliance with data privacy audits and faster QA data refresh. |
| IDEA-008 | Dev | App Idea | We should use AI to write unit tests automatically for old code. | Faster coding. |

Restorations: "Ytle" → title, "descripYon" → description, "prevenYng" → preventing, "tesYng" → testing, "Microso_" → Microsoft, "acYve" → active, "MigraYon" → Migration, "producYon" → production, "hogixes" → hotfixes, "Beler" → Better, "saniYzaYon" → sanitization, "automaYcally" → automatically. A line-broken "table-locking" is rejoined.

**Field mapping.** The samples have only `title`, `department`, `description` and `expected_impact`. The seed leaves `problem_statement`, `proposed_solution`, `target_users` and `estimated_effort` empty: inventing them would alter the dataset. The clarity gate and the agents must therefore work from the description alone, which is also the realistic case for a quick submission.

Department mapping to `departments.code`: QA → `QA`, Dev → `DEV`, DevOps → `DEVOPS`, DBA → `DBA`, PMO → `PMO`, Admin → `ADMIN`.

---

## 2. Idea-by-idea analysis

Ratings use the 1–5 anchors of [evaluation-criteria.md](evaluation-criteria.md). "Expected band" is the range a sensible evaluation should land in; Phase 5 checks that the consolidated report falls inside it (± 1 rating point).

### IDEA-001 — Automated QA Environment Booking Bot (QA)

| Aspect | Analysis |
|---|---|
| Problem | QA squads lose time when staging servers are overwritten mid-regression |
| Mechanism | Manual reservation via Slack in fixed 2-hour blocks; automatic release when idle |
| Clarity | Clear. Quantified impact (~5 h/week, 4 squads) |
| Strengths | Concrete, cheap (chat bot + state store), quantified time saving |
| Gaps / questions | How is "idle" detected? What happens when a regression run exceeds 2 hours? Who can override a booking? Does the organisation use Slack (IDEA-002 assumes Teams)? |
| Risks | Bookings ignored if not enforced at deploy time (no technical lock); idle detection releasing a server during a paused run |
| Expected band | Business impact 3–4 · Feasibility 4–5 · Cost/effort 4 · Strategic alignment 3–4 (engineering productivity) · Complexity 2 · Risk 2 |
| Related | IDEA-002 (overlapping), IDEA-003 (complementary) — §3 |

### IDEA-002 — Shared Staging Server Scheduler in Teams (Dev)

| Aspect | Analysis |
|---|---|
| Problem | Deployment collisions on shared test environments before release sign-off |
| Mechanism | Calendar booking inside Microsoft Teams; developers and testers lock environments before deploying branches |
| Clarity | Clear mechanism; impact **not quantified** ("eliminates collisions") |
| Strengths | Covers both developers and testers; calendar view gives visibility |
| Gaps / questions | How many collisions happen today? Is the lock advisory or enforced? Duration and release rules? |
| Risks | Advisory locks are bypassed under deadline pressure; stale bookings block others |
| Expected band | Business impact 3 · Feasibility 4–5 · Cost/effort 4 · Strategic alignment 3–4 · Complexity 2 · Risk 2 |
| Related | IDEA-001 (overlapping), IDEA-003 (complementary) |

### IDEA-003 — Smart Staging Lock & Auto-Teardown (DevOps)

| Aspect | Analysis |
|---|---|
| Problem | Deployments interrupting running automated tests; idle staging containers cost money overnight |
| Mechanism | CI/CD-integrated lock manager that **enforces** "no deploy while tests run"; scheduled night-time teardown |
| Clarity | Clear; two quantified claims (25% cost cut, stops mid-test failures). The 25% has no stated baseline |
| Strengths | Enforcement is automatic (fixes the weakness of 001/002); adds a cost-saving dimension |
| Gaps / questions | Baseline cloud spend for staging; teardown exceptions (long-running or overseas teams); how locks are released if a pipeline crashes |
| Risks | Deadlocks or orphaned locks blocking releases; teardown destroying state needed next morning |
| Expected band | Business impact 4 · Feasibility 4 · Cost/effort 3 · Strategic alignment 4–5 (productivity + cloud cost) · Complexity 3 · Risk 2–3 |
| Related | IDEA-001, IDEA-002 (complementary) |

### IDEA-004 — AI-Assisted Database Migration Reviewer (DBA)

| Aspect | Analysis |
|---|---|
| Problem | Risky SQL migrations reach production; DBA review is a bottleneck |
| Mechanism | Automated scan of migration scripts in pull requests for missing indexes, table-locking ALTERs and rollback risks, before DBA approval |
| Clarity | Clear; quantified (40% faster PR turnaround) plus a qualitative claim (fewer hotfixes) |
| Strengths | Shifts checks left; keeps the DBA as approver (assistive, not autonomous); rule-based linters already cover part of the scope, so an MVP is cheap |
| Gaps / questions | Which database engines? False-positive tolerance? How is "AI" used beyond rule checks? Baseline for the 40% |
| Risks | False negatives giving false confidence; sending schema or code to an external AI service (data handling); alert fatigue |
| Expected band | Business impact 4 · Feasibility 4 · Cost/effort 3–4 · Strategic alignment 4 · Complexity 3 · Risk 2–3 |
| Related | None. Shares the DBA department with IDEA-007 and "AI + code" with IDEA-008, but solves a different problem (must **not** be flagged) |
| Demo role | The enhancement request's own worked example; used for the live multi-agent demo (§6.3) |

### IDEA-005 — One-Click Client Holiday & Leave Sync (PMO)

| Aspect | Analysis |
|---|---|
| Problem | Mismatches between HRMS leave and client billing sheets cause invoice disputes |
| Mechanism | Parse outgoing out-of-office emails and calendar invites; compare with HRMS leave and billing sheets before month-end |
| Clarity | Clear; quantified (12 h/month for Finance) plus dispute prevention |
| Strengths | Direct financial impact; cross-functional (PMO, HR, Finance) |
| Gaps / questions | Access to mailboxes and calendars (consent, policy); which HRMS and billing formats; is "one-click" a correction or only a flag? |
| Risks | **Privacy**: reading employee email content; integration with three systems; parsing errors creating false mismatches |
| Expected band | Business impact 4 · Feasibility 3 · Cost/effort 3 · Strategic alignment 4 (client delivery excellence) · Complexity 3–4 · Risk 3–4 |
| Related | None |

### IDEA-006 — Free Coffee Machine on 3rd Floor (Admin)

| Aspect | Analysis |
|---|---|
| Problem | Inconvenience of walking downstairs for coffee |
| Mechanism | Install an espresso machine near the east-wing pantry |
| Clarity | **Clear** but trivial; impact unquantified ("better employee mood") |
| Strengths | Very easy, visible to employees |
| Gaps / questions | Cost (purchase, consumables, maintenance); how many people benefit; what "free" means (who pays) |
| Risks | Low (electrical/hygiene upkeep) |
| Expected band | Business impact 1–2 · Feasibility 5 · Cost/effort 4 · Strategic alignment 2 (employee experience, indirect) · Complexity 1 · Risk 1 |
| Clarity gate | Must **not** be flagged `NEEDS_CLARIFICATION`; it should get a confident, low-to-moderate score (ai-architecture §4.2) |

### IDEA-007 — Automated PII Masking for Lower Environments (DBA)

| Aspect | Analysis |
|---|---|
| Problem | Production snapshots cloned to QA expose customer PII (emails, phones, PAN, Aadhaar) |
| Mechanism | Automated sanitisation pipeline triggered on every clone |
| Clarity | Clear; impact partly quantified. "100% compliance" is an **overclaim**: masking supports audit readiness but cannot alone guarantee compliance. Agents should flag it |
| Strengths | High regulatory value (Indian data-protection obligations for PAN/Aadhaar); also speeds QA data refresh |
| Gaps / questions | Masking method (format-preserving? deterministic for referential integrity?); coverage of free-text columns; verification that masking succeeded |
| Risks | Incomplete masking (missed columns) is worse than none because it creates false assurance; broken referential integrity breaks tests |
| Expected band | Business impact 4–5 · Feasibility 4 · Cost/effort 3 · Strategic alignment 5 (data privacy & compliance) · Complexity 3 · Risk 3 (implementation risk; the idea itself *reduces* organisational risk — the rubric scores risk of doing it) |
| Related | None (shares department with IDEA-004 and "QA environment" with IDEA-001 — must not be flagged) |

### IDEA-008 — App Idea (Dev)

| Aspect | Analysis |
|---|---|
| Problem | Implied: legacy code lacks unit tests |
| Mechanism | "Use AI to write unit tests automatically" — no scope, language, codebase, tooling or validation approach |
| Clarity | **Unclear.** Generic title, 1-sentence description, vague impact ("faster coding") |
| Clarity gate | Expected `NEEDS_CLARIFICATION`; score shown as **provisional** with a wide range; clarification questions lead |
| Expected clarification questions | Which codebase(s) and languages? What coverage target? How will generated tests be reviewed for correctness? Is the goal coverage, regression safety or refactoring support? |
| Expected band | Not asserted (information insufficient); Phase 5 only checks the clarity flag and questions |
| Related | None. Must not be matched to IDEA-004 just because both involve AI and code |

### 2.1 Summary classification

| Group | Ideas | Note |
|---|---|---|
| Related cluster (staging environment contention) | 001, 002, 003 | Related, not duplicates (§3) |
| High impact | 003, 004, 005, 007 | Quantified or compliance-driven value |
| Low impact, clear | 006 | Confident low score, not a clarity case |
| Needs clarification | 008 | Clarity gate |
| Additional information advisable (not blocking) | 001 (Slack vs Teams standard), 002 (baseline collisions), 003 (cost baseline), 004 (DB engines, baseline), 005 (mailbox access consent), 007 (masking method; "100%" claim) | Become AI clarification questions / suggestions |
| Low feasibility | None outright; 005 is the lowest (privacy + 3 integrations) | |

---

## 3. Overlap analysis: IDEA-001, IDEA-002, IDEA-003

All three address **contention over shared staging/test environments**. They are related, but each takes a distinct approach that must be preserved. None should be auto-classified as a duplicate.

| Aspect | IDEA-001 | IDEA-002 | IDEA-003 |
|---|---|---|---|
| Problem | Overwrites during QA regression | Deployment collisions before release | Mid-test deployment failures **and** idle cost |
| Primary users | QA engineers | Developers and testers | CI/CD pipelines (DevOps) |
| Mechanism | Manual reservation, fixed 2-hour blocks | Manual calendar booking | Automatic lock driven by running tests |
| Enforcement | Advisory (social) | Advisory (social) | Enforced in the pipeline |
| Channel | Slack | Microsoft Teams | CI/CD integration (no chat UI) |
| Release rule | Auto-release when idle | Not stated | Lock lifts when tests finish |
| Extra scope | — | — | Nightly teardown of idle containers (cost) |
| Primary benefit | QA time (~5 h/week) | Fewer collisions | 25% cost cut + fewer failures |

| Pair | Verdict (`duplicate-adjudicator` expectation) | Recommended action | Reasoning |
|---|---|---|---|
| 001 ↔ 002 | `OVERLAPPING` → **RELATED** | `LINK` | Same problem and same kind of mechanism (human reservation), but different users, channel and release rule. A committee *may* decide to consolidate them into one reservation tool after choosing the organisation's chat platform. That is a human product decision, so the AI recommends LINK, not MERGE |
| 001 ↔ 003 | `COMPLEMENTARY` → **RELATED** | `LINK` | 003's automatic lock could enforce 001's bookings; idle release appears in both |
| 002 ↔ 003 | `COMPLEMENTARY` → **RELATED** | `LINK` | 003 enforces what 002 only schedules |

**Suggested consolidation (for the improvement-synthesizer to offer as a suggestion, not an action):** "A combined approach — a booking front end (001/002) backed by 003's pipeline-enforced lock — would fix the weakness of advisory bookings. Consider coordinating with the owners of IDEA-001/002/003." Under the restricted-visibility policy (ADR-027), an employee who cannot see the other ideas gets only reference code and title.

**Must-not-flag pairs:** 004 ↔ 007 (same department, different problems), 004 ↔ 008 (both "AI + code"), 001 ↔ 007 (both mention QA environments), 002 ↔ 005 (both mention calendars).

---

## 4. Duplicate-detection calibration

### 4.1 What was measured

The Phase 1 plan was to embed the 8 samples with the local MiniLM model and inspect the pairwise matrix. **The model files could not be downloaded in this workspace** (the network blocks the model hub). Real MiniLM calibration therefore moves to the start of Phase 4 (step 5 with embeddings). What was measured here is the **lexical fallback path** (ADR-012 / AI-08), which must work without any model. That is also the more fragile path. Script: `scripts/analysis/similarity.py` and `synonyms.py` (embedding text = title + description, expected impact excluded, per ai-architecture §5.1).

| Pair | TF-IDF words | TF-IDF char 3–5 | TF-IDF words + seeded glossary (41 groups) |
|---|---|---|---|
| 001–002 | 0.03 | 0.18 | **0.48** |
| 001–003 | 0.08 | 0.20 | **0.44** |
| 002–003 | 0.05 | 0.15 | **0.30** |
| 001–007 (must not flag) | 0.05 | 0.14 | 0.09 |
| 003–007 (must not flag) | 0.02 | 0.14 | 0.04 |
| 002–005 (must not flag) | 0.02 | 0.13 | 0.05 |
| 004–008 (must not flag) | 0.02 | 0.04 | 0.06 |
| All other pairs | ≤ 0.03 | ≤ 0.09 | ≤ 0.11 (highest: 005–007) |

### 4.2 Findings

1. **Plain lexical similarity cannot find the staging cluster.** The three ideas use different vocabulary for the same concept (Slack/Teams/CI-CD, reserve/book/lock, staging servers/test environments). At word level they score 0.03–0.08, the same as unrelated pairs. A lexical fallback without help would silently fail the PDF's duplicate requirement whenever embeddings are unavailable.
2. Character n-grams rank the cluster first but with **no margin**: 002–003 (0.15) vs 003–007 (0.14).
3. A small **domain glossary** that maps synonyms to canonical terms before TF-IDF (e.g. staging / test environment / QA environment → one term; reserve / book / lock / schedule → one term) separates the cluster cleanly: lowest related pair 0.30, highest unrelated pair 0.11 (margin 0.19). A first 7-group test version gave 0.27 vs 0.12; the final seeded glossary (`seed-spec/lexical-glossary.json`, 41 groups) was then measured.

### 4.3 Decisions

| Setting | Value | Basis |
|---|---|---|
| `duplicate.related_threshold` (embeddings) | **0.45** (was 0.60) | Provisional. Paraphrases across different products ("Slack bot" vs "Teams calendar") typically score well below 0.85 with small sentence-embedding models, and missing the cluster is the costly error. False positives are cheap: at most 5 candidates go to the LLM adjudicator, which discards unrelated pairs |
| `duplicate.potential_duplicate_threshold` (embeddings) | **0.85** (unchanged) | No sample pair is a duplicate; both the vector score and the LLM verdict must agree (ai-architecture §5.2) |
| `duplicate.lexical_related_threshold` (new) | **0.20** | Measured: about midway between 0.11 (highest unrelated pair) and 0.30 (lowest related pair) |
| Lexical domain glossary (new) | Seeded file `seed-spec/lexical-glossary.json`, 41 synonym groups for engineering, finance, HR and facilities vocabulary; admin-viewable, code-maintained | Measured improvement §4.1 |
| `duplicate.max_candidates` | 5 (unchanged) | |

**Overfitting caveat.** The glossary was built while looking at these 8 ideas, so its measured margin is optimistic. Mitigations: the glossary is generic engineering vocabulary (not idea-specific phrases), and in fallback mode the LLM adjudicator is also unavailable, so lexical matches are shown as **"possibly related (lower-confidence match)"** and never as potential duplicates.

**Architecture impact.** The new setting and glossary refine the existing lexical fallback (ADR-012). They are recorded as **ADR-030** (proposed in this phase) and the Phase 1 documents are updated (database-design §4.2 settings, ai-architecture §5.2).

### 4.4 Calibration procedure for Phase 4 (real embeddings)

Run once the embedding model is installed (Phase 4, step 5), and record results in `docs/04-development/`:

1. Embed the 8 samples (title + description).
2. Required outcome: all three cluster pairs ≥ `related_threshold`; the four must-not-flag pairs (§3) < `related_threshold`; no pair ≥ `potential_duplicate_threshold`.
3. If a cluster pair is below 0.45, lower the threshold to (lowest cluster pair − 0.03), provided no must-not-flag pair exceeds it; otherwise keep 0.45 and rely on the adjudicator. Record the matrix and the chosen value.
4. Add 6 paraphrase variants (one rewording per cluster idea, and three rewordings of unrelated ideas) to the AI test set to check stability.

---

## 5. Expected classification and agent routing

Routing comes from [category-mapping.md](category-mapping.md) and the selection algorithm (Phase 1 orchestration §4.2) with `selection.max_agents = 6`. Verified by simulation (`scripts/analysis/simulate_selection.py`). Categories and the order of primary/secondary are expectations; confidence values are test fixtures, not predictions.

| Idea | Expected categories (primary first) | Agents run (6 max) | Trimmed for capacity | Must hold |
|---|---|---|---|---|
| 001 | Infrastructure, Development | DevOps, FinOps, Developer, QA, Business Impact, Security | Solution Architect, Cloud Architect | QA included; 6 agents; all 6 criteria covered |
| 002 | Development, Infrastructure | Developer, QA, DevOps, FinOps, Business Impact, Security | Solution Architect, Cloud Architect | — |
| 003 | Infrastructure (Development possible) | DevOps, FinOps, Business Impact, Security, Cloud Architect | — (if Development matched: Cloud Architect, Solution Architect) | FinOps included in both cases (cost claim) |
| 004 | Database, Development | DBA, Security, Developer, QA, Business Impact, Solution Architect | Performance | Includes the request's example set (Development, Database, Security, Business Impact); Security runs once although mapped twice |
| 005 | Finance, HR | Financial Analyst, Compliance, HR Operations, Business Impact, Solution Architect (coverage: technical complexity), Risk | — | Compliance included; coverage fill adds a technical view for the 3-system integration |
| 006 | Administration | Operations, Cost Optimization, Business Impact, Employee Experience | — | No technical agents; 4 agents |
| 007 | Database, Security & Compliance, Development | DBA, Security, Compliance, Developer, QA, Business Impact | Risk, Solution Architect, Performance | 3 categories; Security runs once (3 mappings); exactly at the cap, no limit exceeded |
| 008 | Development (low confidence; may be `UNCERTAIN` → HYBRID) | Developer, QA, Business Impact, Security, Solution Architect | — | Clarity gate fires independently of classification |

**Changes from the Phase 1 routing table** (orchestration §8, which said it would be finalised here): QA joins all Development-category ideas because QA is now MANDATORY there; FinOps is MANDATORY for Infrastructure; IDEA-005 gains Solution Architect via coverage fill; Cloud Architect and Performance are trimmed at the default cap for 001/002/004. Orchestration §8 now points to this table.

**Worst case:** an idea matching Development + Infrastructure + Database has 7 protected agents. The run exceeds the cap to keep mandatory coverage and is flagged (Phase 1 rule). None of the samples hits this.

---

## 6. Sample data strategy (seed)

All data is fictional. Organisation name in the UI: **"Northwind Labs (fictional)"**. No real company, employee or client data.

### 6.1 Users and departments

Departments (8): QA, DEV, DEVOPS, DBA, PMO, ADMIN, FIN, HR.

| User (fictional) | Email | Department | Roles | Seed purpose |
|---|---|---|---|---|
| Asha Verma | asha.verma@northwind.demo | QA | Employee | Submitter of IDEA-001 |
| Rohan Mehta | rohan.mehta@northwind.demo | DEV | Employee | Submitter of IDEA-002, IDEA-008 |
| Kiran Rao | kiran.rao@northwind.demo | DEVOPS | Employee, Implementation Owner | Submitter of IDEA-003; owns its project |
| Neha Iyer | neha.iyer@northwind.demo | DBA | Employee | Submitter of IDEA-004 (live demo), IDEA-007 |
| Vikram Singh | vikram.singh@northwind.demo | PMO | Employee | Submitter of IDEA-005 |
| Meera Nair | meera.nair@northwind.demo | ADMIN | Employee | Submitter of IDEA-006 |
| Arjun Patel | arjun.patel@northwind.demo | DEV | Employee, Reviewer | Reviewer (engineering) |
| Sana Qureshi | sana.qureshi@northwind.demo | FIN | Employee, Reviewer | Reviewer (business/finance) |
| Dev Malhotra | dev.malhotra@northwind.demo | DEVOPS | Employee, Reviewer | Reviewer (infrastructure) |
| Priya Menon | priya.menon@northwind.demo | PMO | Employee, Committee | Committee chair |
| Farhan Ali | farhan.ali@northwind.demo | DEV | Employee, Committee | Committee |
| Lakshmi Das | lakshmi.das@northwind.demo | HR | Employee, Committee | Committee |
| Rahul Joshi | rahul.joshi@northwind.demo | DBA | Employee, Implementation Owner | Owns IDEA-007 project |
| Admin User | admin@northwind.demo | ADMIN | Employee, Admin | Administration |

Passwords: one demo password read from `SEED_DEMO_PASSWORD` (required when seeding; never committed). `DEMO_MODE=true` enables the role switcher on the login page.

### 6.2 Lifecycle placement

Each sample idea is placed at a different stage, so every screen has real content. Timestamps are back-dated relative to the seed date; seeded history rows carry `metadata.seed = true`.

| Idea | Seeded status | What is seeded | Demo use |
|---|---|---|---|
| 001 | UNDER_REVIEW | AI pipeline run; RELATED links proposed to 002/003 (status OPEN); reviewer Arjun assigned (due in 3 days); 1 question comment | Reviewer journey; duplicate comparison |
| 002 | AI_EVALUATED | AI pipeline run; overlap with 001/003 shown; two suggestions accepted | Employee journey: review AI output, link, send to review |
| 003 | IN_IMPLEMENTATION | Full history to approval; committee decision with rationale; project owned by Kiran (3 of 5 milestones done, health ON_TRACK); planned metric "Staging cloud cost" −25% vs baseline, 2 demo measurements | Owner journey; impact dashboard |
| 004 | DRAFT | Draft only, owned by Neha; **no AI results** | Live submission → live multi-agent run |
| 005 | COMMITTEE_REVIEW | AI run; 1 submitted review (APPROVE with conditions: consent for mailbox access); committee discussion thread (2 comments) | Committee journey (decide live) |
| 006 | PARKED | AI run (confident low score); review recommends PARK; committee parked with `revisit_on` = next facilities budget cycle | Shows PARKED and that AI does not decide |
| 007 | COMPLETED | Full history; project with all milestones DONE; metrics: "Unmasked PII fields in QA snapshots" (decrease, target 0) and "QA data refresh time" (decrease); demo measurements show partial attainment for refresh time | Planned vs. realised on the dashboard |
| 008 | NEEDS_REVISION | AI run with `NEEDS_CLARIFICATION`; reviewer requested revision with the clarification questions; `revision_count = 1` | Clarity gate and revision cycle |

REJECTED, MERGED and WITHDRAWN are not seeded, to avoid inventing ideas beyond the dataset. They are demonstrated live if needed and covered by automated tests.

### 6.3 AI results

- Generated **at seed time by running the actual pipeline** on each non-draft idea, in lifecycle order, with the configured models. If no LLM key is configured, the labelled heuristic fallback runs instead and the UI shows "Heuristic estimate". Nothing is hand-written.
- Seed runs are tagged `trigger = SUBMISSION` with `metadata.seed = true` and use the same agents and versions as live runs.
- The seed script fails loudly if a pipeline step fails, rather than inserting placeholders.
- `npm run demo:reset` restores this state (including re-running the pipeline). Option `--reuse-ai-results` restores the last generated AI results from a local snapshot, so a demo can be reset without new API calls.

### 6.4 Reviews, comments, decisions

Seeded human content (reviews, comments, committee rationales) is written as plausible fictional text and labelled in the UI with a small "Demo" marker in history. It never claims to be AI output.

### 6.5 Implementation and impact

- Projects only for IDEA-003 and IDEA-007 (the approved ones).
- Impact metrics: planned values come from the ideas' own claims where stated (003: −25% staging cost). Measurements are fictional, flagged `is_demo_data = true`, and shown with the "Demo data" badge on every chart.
- Currency: INR (`system_settings.currency`).

### 6.6 AI configuration seed

From [agent-specification.md](agent-specification.md), [category-mapping.md](category-mapping.md), [evaluation-criteria.md](evaluation-criteria.md) and [model-configuration-requirements.md](model-configuration-requirements.md). Machine-readable form: `seed-spec/ai-config.json`.
