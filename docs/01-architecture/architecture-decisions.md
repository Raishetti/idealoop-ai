# Architecture Decision Records

Phase 1 — Architecture · 2026-12-08

Format: context → decision → consequences. Status is **Proposed** until the user approves Phase 1, then **Accepted**. Later changes add a new ADR that supersedes the old one; ADRs are not edited after acceptance.

| ADR | Title | Status |
|---|---|---|
| 001 | Modular monolith with separate SPA | Proposed |
| 002 | Event-driven AI pipeline inside the monolith | Proposed |
| 003 | Prisma over TypeORM | Proposed |
| 004 | pgvector in the primary database | Proposed |
| 005 | Hybrid scoring: LLM ratings + deterministic aggregation | Proposed — amended by ADR-020 |
| 006 | No Redis / queue for the demo | Proposed |
| 007 | Prompts versioned in code | Superseded by ADR-019 |
| 008 | TanStack Query instead of Redux Toolkit | Proposed |
| 009 | Permission-based RBAC with service-level resource checks | Proposed |
| 010 | Single-tenant, simulated external integrations | Proposed |
| 011 | Explicit committee stage after review | Proposed |
| 012 | Local embedding model as default | Proposed |
| 013 | Immutable idea versions for evaluation and review | Proposed |
| 014 | AI never acts; humans confirm links, merges and decisions | Proposed |
| 015 | Polling instead of WebSockets | Proposed |
| 016 | Agents and models as separate, database-managed entities with immutable agent versions | Proposed |
| 017 | Category-based agent selection with baseline and coverage agents | Proposed |
| 018 | Platform AI tasks implemented as system agents | Proposed |
| 019 | Two-layer prompts: code framing template + versioned agent instructions | Proposed |
| 020 | Authority-weighted per-criterion consolidation, conservative risk rule, score ranges | Proposed |
| 021 | Agent tools as declared context sources, not autonomous tool loops | Proposed |
| 022 | Output schemas registered in code with bounded custom fields | Proposed |
| 023 | Consolidated report kept in `idea_evaluations`; no separate aggregation table | Proposed |
| 024 | Credentials by environment reference, optional encrypted storage | Proposed |
| 025 | Bounded agent fan-out: cap, concurrency and run timeout | Proposed |
| 026 | HYBRID runs auto-start after a timeout | Proposed |
| 027 | Restricted idea visibility with server-wide duplicate detection | Proposed |
| 028 | Blind review | Proposed |
| 029 | Reviewer re-runs require a coded, written reason and are rate-limited | Proposed |

---

### ADR-001 — Modular monolith with separate SPA
**Context.** The demo must run locally with one command and be built incrementally by a small team, while looking credible as enterprise architecture.
**Decision.** One NestJS backend with strict module boundaries (each module owns its tables, exposes a service; cross-module writes go through services) plus a separate React SPA.
**Consequences.** + Simple to run, debug and test; transactions span modules where needed (e.g. decision + status change). + Clear seams to extract the AI layer later. − One deployable unit: scaling is all or nothing (acceptable at demo scale).

### ADR-002 — Event-driven AI pipeline inside the monolith
**Context.** AI processing takes several seconds and can fail; submission must stay fast, and the AI layer should not be tangled with idea CRUD.
**Decision.** `IdeasWorkflowService` emits `idea.submitted` after the transaction commits; `AiPipelineOrchestrator` listens, runs steps, persists progress in `ai_jobs`, then asks the workflow service to transition to `AI_EVALUATED`.
**Consequences.** + Submit returns immediately (202); UI polls progress. + The AI layer depends on Ideas, not the other way round. − In-process events are lost on crash, mitigated by `ai_jobs` boot recovery.

### ADR-003 — Prisma over TypeORM
**Context.** Both are suggested. Neither supports pgvector natively.
**Decision.** Prisma 5, with hand-written SQL in migrations for extensions/constraints and `$queryRaw` for vector search.
**Consequences.** + Generated types end to end, reliable migrations, readable schema. − Raw SQL for similarity queries must be carefully parameterised (always tagged-template `$queryRaw`, never `$queryRawUnsafe`).

### ADR-004 — pgvector in the primary database
**Context.** Need semantic similarity over at most thousands of ideas.
**Decision.** Store embeddings in `idea_embeddings.embedding vector`; exact cosine search; no ANN index at demo scale. Use the `pgvector/pgvector:pg16` image (the local machine lacks the extension). If the extension cannot be created, a feature flag switches to `float8[]` storage with in-app cosine.
**Consequences.** + One datastore, transactional consistency between ideas and vectors. + HNSW index is a one-line migration later. − Dimension-less column means queries must always filter by model.

### ADR-005 — Hybrid scoring: LLM ratings + deterministic aggregation
**Context.** The PDF demands "concise rationale rather than a black-box number"; the brief says to avoid relying exclusively on arbitrary LLM scores.
**Decision.** LLM gives 1–5 ratings per criterion against written rubric anchors, with evidence quotes and rationale. Code validates grounding, derives confidence from rule-based completeness signals, and computes the overall score from admin-configured weights, storing a weights snapshot.
**Consequences.** + Scores are explainable, reproducible and tunable without prompt changes. + Fallback evaluator produces the same shape. − Coarse 5-point scale (deliberate: LLMs are more consistent on anchored coarse scales than on 0–100).
**Amended by ADR-020**: ratings now come from several specialist agents and are consolidated per criterion before the weighted overall score.

### ADR-006 — No Redis / queue for the demo
**Context.** Brief: add Redis only if needed for caching or async processing.
**Decision.** No Redis. Async work via in-process events + DB job table; no caching layer (Postgres aggregates are fast at this scale).
**Consequences.** + One fewer service. − No distributed workers. Upgrade path: replace `AiJobRunner` implementation with BullMQ; no other code changes.

### ADR-007 — Prompts versioned in code
**Context.** Need prompt management and traceability.
**Decision.** Prompt modules with explicit version identifiers in the repository, resolved by `PromptRegistry`; version stored on each AI result.
**Consequences.** + Reviewed, tested and deployed with the parsing code. − Admins cannot edit prompts at runtime (they can edit rubrics, weights and themes, which cover the business-tunable parts).
**Superseded by ADR-019** (the enhancement requires admin-configurable agent instructions).

### ADR-008 — TanStack Query instead of Redux Toolkit
**Context.** Brief suggests Redux Toolkit "or an appropriate state management solution".
**Decision.** TanStack Query for server state; React Context for session; URL params for filters.
**Consequences.** + Less boilerplate, built-in caching/polling/optimistic updates. − Team members expecting Redux need a short orientation (documented in Phase 4).

### ADR-009 — Permission-based RBAC with service-level resource checks
**Context.** Five roles with overlapping abilities; users may hold several roles; authorization must be enforced on the backend.
**Decision.** Roles map to permission codes (`module:action`) in the database; JWT carries permissions; `PermissionsGuard` checks them per route; services check ownership/assignment (`+own`, `+assigned`). Admins lack `decisions:make` (separation of duties).
**Consequences.** + Fine-grained and admin-configurable. − Permission changes take effect at next token refresh (≤ 15 min); role changes revoke refresh tokens for immediate effect.

### ADR-010 — Single-tenant, simulated external integrations
**Context.** PDF: no production integrations required; mock workflows acceptable.
**Decision.** Single organisation; email simulated (mail log + in-app); no SSO/Slack/Teams/HRMS. The LLM and embedding providers are the only real external calls, and they are optional.
**Consequences.** + Demo is self-contained. − SSO and chat integrations are future work (auth module keeps a provider seam).

### ADR-011 — Explicit committee stage after review
**Context.** Brief separates reviewers (recommend) from committee (decide), and requires that human committee members retain authority.
**Decision.** Add `COMMITTEE_REVIEW` status between `UNDER_REVIEW` and the decision statuses. Reviewers can send an idea back for revision, but only the committee can approve, reject or park.
**Consequences.** + Clear accountability; matches the PDF's "reviewer/committee feedback". − One more step; for small orgs `review.required_reviewers = 0` could skip straight to committee (a setting, documented in Phase 2).

### ADR-012 — Local embedding model as default
**Context.** Duplicate detection must work in a live demo without depending on an API key or network.
**Decision.** Default `EMBEDDING_PROVIDER=local` with all-MiniLM-L6-v2 via transformers.js; model files baked into the backend image at build time. OpenAI embeddings optional; TF-IDF as last resort.
**Consequences.** + Deterministic, free, offline. − Lower quality than large API embeddings, mitigated by LLM adjudication of candidates; thresholds are per-model and calibrated in Phase 2.

### ADR-013 — Immutable idea versions for evaluation and review
**Context.** Ideas change during refinement and revision; evaluations and reviews must stay meaningful.
**Decision.** Each submission writes an immutable `idea_versions` snapshot; evaluations, suggestions, embeddings and reviews reference `idea_version_number`.
**Consequences.** + Score history and "what changed" comparisons; reviewers know which version they judged. − Slight storage overhead (negligible).

### ADR-014 — AI never acts; humans confirm links, merges and decisions
**Context.** Brief: AI recommendations must not automatically approve or reject ideas.
**Decision.** AI outputs are stored as recommendations only. The only automatic status change caused by AI is `SUBMITTED → AI_EVALUATED` (a processing milestone, not a judgement). Links, merges, dismissals and all decisions require a human action, recorded with actor and reason.
**Consequences.** + Trust and auditability. − More clicks for obvious duplicates (mitigated by one-click "Link" / "Propose merge" in the UI).

### ADR-015 — Polling instead of WebSockets
**Context.** UI needs AI progress and notification badges.
**Decision.** Poll `ai-status` every 2 s while a job runs and `unread-count` every 30 s.
**Consequences.** + No socket infrastructure, works through any proxy. − Slight latency; SSE is the upgrade path if needed.

---

## Multi-agent enhancement (2026-12-08)

### ADR-016 — Agents and models as separate, database-managed entities with immutable agent versions
**Context.** The enhancement requires agents and models to be independently configurable, new providers to be addable without touching orchestration, and historical evaluations to stay traceable to the configuration used.
**Decision.** Four registries in the database: providers, models, agents and agent versions. An agent version is immutable once published and contains everything that affects output, including its model chain. Runs pin `agent_version_id`; executions record the actual `model_id`.
**Consequences.** + Reproducible history without copying configuration into results. + Same agent can move to another model by publishing a version. − Admins must publish a new version for any change (the UI makes this a single "Save as new version" action).

### ADR-017 — Category-based agent selection with baseline and coverage agents
**Context.** Selection must be category-driven and configurable, support multi-category ideas, avoid running an agent twice, and never silently drop an important evaluation dimension.
**Decision.** Category mappings with roles (MANDATORY/DEFAULT/OPTIONAL), plus `is_baseline` agents that always run, plus a coverage agent per weighted criterion that is added when no selected agent covers it. Plan entries are unique per agent per run. Every exclusion is recorded with a reason; removing mandatory coverage needs an explicit acknowledgement.
**Consequences.** + Every report covers the four PDF criteria, even with poor classification. − Coverage rules add configuration that admins must understand (the category screen shows a coverage matrix).

### ADR-018 — Platform AI tasks implemented as system agents
**Context.** Classification, synthesis, duplicate adjudication and suggestions also call LLMs and need model choice, fallbacks and usage tracking.
**Decision.** Model them as `SYSTEM` agents in the same registry, with locked output schemas.
**Consequences.** + One mechanism for model assignment, fallback, versioning, history and cost. − Slightly more seeded configuration.

### ADR-019 — Two-layer prompts: code framing template + versioned agent instructions
**Context.** Admins must configure agent system instructions; the platform still needs guaranteed output formats and prompt-injection defences.
**Decision.** The code owns a versioned framing template (safety wrapper, delimiters, schema/format instructions, rubric and context rendering). The database owns agent instructions inside immutable agent versions. Supersedes ADR-007.
**Consequences.** + Runtime configurability without risking parsing or safety. − Two places to look when debugging a prompt (both are referenced by every execution).

### ADR-020 — Authority-weighted per-criterion consolidation, conservative risk rule, score ranges
**Context.** "Do not blindly average", avoid double-counting, surface conflicts, and communicate uncertainty rather than manufacture precision.
**Decision.** Each central criterion is consolidated once across its contributors, weighted by declared authority (PRIMARY 1.0 / SUPPORTING 0.5) and evidence grounding. Risk uses max-of-primaries. All six criteria are weighted (BI 30, Feasibility 20, Cost/effort 15, Strategic alignment 15, Technical complexity 10, Risk 10). Complexity and risk are inverted, and the rubrics separate feasibility, complexity and cost to limit double-counting (decision 5). The overall score excludes uncovered criteria and comes with a low/high range. Conflicts (rating spread ≥ 2, risk disagreement, advisory disagreement) are flagged, not averaged away.
**Consequences.** + Transparent, testable pure function; explanation table per report. − Ranges and partial labels make the UI slightly richer (designed in Phase 3).

### ADR-021 — Agent tools as declared context sources, not autonomous tool loops
**Context.** Agents need "available tools" and least-privilege access; autonomous tool-calling adds latency, cost, nondeterminism and attack surface.
**Decision.** "Tools" are declared context sources that the orchestrator fetches and injects. Agents cannot call anything themselves.
**Consequences.** + Deterministic inputs, cheaper, easier to test and audit. − No dynamic lookups by agents; true tool calling is an optional future extension (MA-20) that the `context_sources` field can grow into.

### ADR-022 — Output schemas registered in code with bounded custom fields
**Context.** Admins should configure expected output schemas, but aggregation depends on a stable structure.
**Decision.** Schemas (e.g. `agent-evaluation.v1`) are registered in code and selected per agent version. Admins may add up to 5 typed custom findings fields, which are validated and displayed but never scored.
**Consequences.** + Aggregation stays reliable. − Schema evolution needs a code release (expected to be rare).

### ADR-023 — Consolidated report kept in `idea_evaluations`; no separate aggregation table
**Context.** The enhancement suggests an `ai_evaluation_aggregations` table; the platform already has `idea_evaluations` as the evaluation record used by reviews, listings and analytics (min-have 1).
**Decision.** Extend `idea_evaluations` (run reference, aggregation sequence, report status, completeness, range, conflicts, calculation) instead of adding a parallel table. Agent-level outputs stay in `ai_agent_results`. All other suggested tables are adopted. The category catalogue is `idea_categories`, and idea↔category links use a separate `idea_category_assignments` table.
**Consequences.** + No duplicated evaluation data; existing APIs and screens keep working. − `idea_evaluations` grows wider (acceptable).

### ADR-024 — Credentials by environment reference, optional encrypted storage
**Context.** Admins must configure provider credentials securely; keys must never reach the frontend.
**Decision.** Default: the provider row names an environment variable. Optional: write-only endpoint storing AES-256-GCM ciphertext with a key from `SECRETS_ENCRYPTION_KEY`. Responses expose only `credentialConfigured`.
**Consequences.** + No secrets in the database by default; UI configuration still possible. − Encrypted storage depends on protecting one master key (documented; disabled if absent).

### ADR-025 — Bounded agent fan-out: cap, concurrency and run timeout
**Context.** More agents means more cost and latency; the live demo needs predictable timing.
**Decision.** The agent limit is **chosen by the admin** (decision 6): automatic runs 1–12 (default 6), manual/hybrid 1–15 (default 10). MANDATORY, coverage and baseline agents are never trimmed. Also: concurrency 4, per-provider rate limits, 120 s run timeout, cheaper models for system agents. All are system settings.
**Consequences.** + Admins trade depth against cost and latency themselves; with defaults, the p95 ≤ 45 s target is achievable. − High limits can exceed the latency target (the settings screen shows the estimated effect). Low-priority DEFAULT agents may be trimmed (recorded and shown as "capacity limit").

### ADR-026 — HYBRID runs auto-start after a timeout
**Context.** HYBRID mode waits for a human, which could block an employee's idea indefinitely.
**Decision.** HYBRID runs auto-start with the recommended plan after `selection.hybrid_autostart_hours` (default 24) unless started or cancelled earlier.
**Consequences.** + Human oversight without dead ends. − Some HYBRID runs proceed without human adjustment (labelled in the transparency view).

---

## Decisions of 2026-12-08 (user answers to the Phase 1 open questions)

### ADR-027 — Restricted idea visibility with server-wide duplicate detection
**Context.** The user decided that submitted ideas must not be visible to all employees. Duplicate and overlap detection (PDF min-have 2) still needs to compare each idea against all others.
**Decision.** An `IdeaAccessPolicy` limits employees to their own ideas and contributions (configurable to `DEPARTMENT` or `ALL` via `ideas.employee_visibility`). Reviewers see assigned ideas and ideas similar to them; implementation owners see their projects; committee and admins see everything. Similarity search runs over all ideas server-side. Matches the caller cannot see are returned as restricted previews (code, title, department, status, similarity). Agent and suggestion context respects the same level.
**Consequences.** + Confidentiality between teams; min-have 2 intact; reviewers and the committee resolve cross-team overlaps. − Employees cannot self-serve links to other teams' ideas (they flag them instead). Titles in previews can be switched off if they are considered sensitive.

### ADR-028 — Blind review
**Context.** Several reviewers seeing each other's recommendations early tend to anchor on the first one.
**Decision.** A reviewer sees other reviewers' recommendations and feedback only after submitting their own; committee always sees all reviews. Setting `review.blind` (default true). Comments remain a shared discussion channel.
**Consequences.** + Independent opinions; real disagreements reach the committee. − Reviewers cannot build on each other's formal reviews while drafting.

### ADR-029 — Reviewer re-runs require a coded, written reason and are rate-limited
**Context.** The user wants assigned reviewers to be able to re-run evaluations (they may spot AI mistakes) but only with a valid reason, since reviewers can make mistakes too.
**Decision.** Every manual re-run requires a reason code and a written reason (≥ 20 chars; ≥ 40 for `OTHER`). It is audit-logged and visible to the committee and the owner, limited to 3 per reviewer per idea per day, and never deletes earlier reports.
**Consequences.** + Accountability and an audit trail; mistaken re-runs are visible and reversible by comparison. − Slight friction for legitimate re-runs.

## Decisions of Phase 2 (2026-12-08)

### ADR-030 — Glossary-normalised lexical fallback for duplicate detection
**Status.** Proposed (Phase 2). Refines ADR-012's "TF-IDF as last resort".
**Context.** Phase 2 measured the lexical fallback on the 8 sample ideas. Plain TF-IDF scores the IDEA-001/002/003 cluster at 0.03–0.08, indistinguishable from unrelated pairs, because the ideas describe one problem in different words (Slack/Teams/CI-CD, reserve/book/lock). Without help, duplicate detection would silently fail whenever embeddings are unavailable.
**Decision.** Before TF-IDF, normalise text with a seeded domain glossary (41 synonym groups of generic engineering, finance, HR and facilities vocabulary, file `lexical-glossary.json`, code-maintained, admin-viewable). Use a separate setting `duplicate.lexical_related_threshold` (0.20). Lexical matches are labelled "possibly related (lower-confidence)" and never become potential duplicates.
**Consequences.** + Measured separation: related pairs 0.30–0.48 vs. unrelated ≤ 0.11. + No new dependency. − The glossary was drafted against the sample set, so the margin is optimistic; it must stay generic and is re-checked with paraphrase variants in Phase 5. − One more file to maintain.


## Decisions of Phase 4 (2026-12-08)

### ADR-031 — TypeORM with a hand-written SQL migration instead of Prisma
**Status.** Accepted (Phase 4). Supersedes the ORM choice in technical-stack.md.
**Context.** Prisma downloads its query engine binary at install time. That download is blocked in the build environment (HTTP 403), so Prisma could not generate a client or run migrations. The schema also relies on PostgreSQL features Prisma models poorly: pgvector columns, partial unique indexes, check constraints and an immutability trigger on published agent versions.
**Decision.** The schema is one reviewed SQL file (`backend/src/database/migrations/sql/0001_init.sql`) run by a TypeORM migration; later changes are small TypeORM migrations (0002–0004). Services use parameterised SQL through a tiny `Where` builder; lean TypeORM entities exist for repository use. All values are bound, never interpolated.
**Consequences.** + No binary download; full use of PostgreSQL features; the SQL is the readable source of truth. − No generated query types: response shapes are typed by hand and covered by integration tests. − Migrations are written by hand.

### ADR-032 — Validated two-colour chart palette
**Status.** Accepted (Phase 4). Amends design-system §2.4.
**Context.** The Phase 3 categorical palette (six colours) failed an automated palette check: three colours read as grey (chroma floor) and pine vs. slate blue are too close even for full colour vision (ΔE 12.9 < 15).
**Decision.** No chart needs more than two categorical series. Charts use teal `#008a6e` and violet `#6a4ce2`, which pass lightness, chroma, colour-blind separation and contrast checks on white. Planned values stay an outlined, dashed bar; every chart keeps its table view.
**Consequences.** + Charts are readable for colour-blind users without relying on texture. − The chart teal differs slightly from the pine used for actions.
