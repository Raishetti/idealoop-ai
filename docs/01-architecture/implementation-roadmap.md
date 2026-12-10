# Implementation Roadmap (Phases 2–5)

Phase 1 — Architecture · Draft for approval · 2026-12-08

This is the updated plan for the remaining phases, now including the multi-agent / multi-model evaluation capability. It does not repeat specifications; it says **what is produced when, in what order, and what could go wrong**. The five-phase protocol is unchanged: each phase ends with a completion report and waits for approval.

## 1. Where the enhancement fits

```mermaid
flowchart LR
    subgraph Original["Original platform (unchanged behaviour)"]
        SUB[Submission] --> DUP[Duplicate detection]
        REP[Consolidated evaluation report] --> SUG[Improvement suggestions]
        REP --> REV[Review & committee] --> IMP[Implementation & impact] --> DASH[Dashboards]
    end
    subgraph New["Multi-agent capability (new)"]
        CLS[Classification] --> SEL[Agent selection] --> ORC[Orchestrator] --> AGG[Aggregation]
        REG[(Agent · Model · Category registries)]
    end
    SUB --> CLS
    AGG --> REP
    ORC --> REG
    SEL --> REG
```

The multi-agent system **replaces only the internals of the evaluation step**. Its output is the same consolidated report that the five mandatory capabilities already consume. The new registries and admin screens are additions.

### 1.1 Impact map

| Area | Changed | New |
|---|---|---|
| Modules | Ideas (category hints), AI Evaluation (now consolidated report owner), AI Core (model client, framing), Duplicates and Suggestions (use system agents), Notifications (2 types), Analytics (category split optional), Admin | Model Management, Agent Management, Category Management & Classification, Agent Selection, Evaluation Orchestrator, Aggregation Engine, AI Monitoring |
| Tables | `ideas`, `ai_jobs`, `idea_evaluations`, `evaluation_criterion_scores`, `evaluation_criteria`, `idea_similarities`, `idea_suggestions`, `system_settings` keys | `ai_providers`, `ai_models`, `ai_agents`, `ai_agent_versions`, `ai_agent_evaluation_criteria`, `idea_categories`, `ai_agent_categories`, `idea_category_assignments`, `ai_evaluation_runs`, `ai_evaluation_run_agents`, `ai_agent_executions`, `ai_agent_results`, `ai_model_usage_logs` |
| APIs | `GET /ideas/:id/evaluations/current` (additive fields), `/ideas/:id/ai/rerun` (now `ai:evaluate`), permission catalogue | §3.12–3.16 of api-design: providers/models, agents, categories & classification, evaluation runs, AI monitoring |
| Screens | Idea details (evaluation tab), review details, admin area, analytics | Agent dashboard, agent configuration (+ test panel, version history), model management, category configuration (+ coverage matrix), evaluation run view (live agents), individual agent results, execution transparency, HYBRID/MANUAL selection dialog, category correction dialog |

### 1.2 Suggested-table disposition

| Suggested by the request | Decision |
|---|---|
| `ai_providers`, `ai_models`, `ai_agents`, `ai_agent_versions`, `ai_agent_categories`, `ai_agent_evaluation_criteria`, `ai_evaluation_runs`, `ai_evaluation_run_agents`, `ai_agent_executions`, `ai_agent_results`, `ai_model_usage_logs` | Adopted |
| `idea_categories` | Adopted as the **category catalogue**; idea↔category links in the additional `idea_category_assignments` table |
| `ai_evaluation_aggregations` | **Not created**: the existing `idea_evaluations` is extended instead, to avoid two evaluation records (ADR-023) |

## 2. Phase plan

### Phase 2 — Information Gathering

Original deliverables, updated to cover the enhancement: `requirements-document.md`, `user-roles-and-permissions.md` (+ AI permissions), `business-rules.md` (+ selection, execution, fallback and incomplete-evaluation rules), `idea-lifecycle.md` (+ evaluation run lifecycle), `sample-data-analysis.md` (+ classification and routing per sample idea, duplicate-threshold calibration with real MiniLM embeddings), `user-stories.md`, `acceptance-criteria.md`.

New deliverables:

| File | Content |
|---|---|
| `agent-specification.md` | ≈19 evaluator agents + 4 system agents: responsibilities, instruction drafts, criteria with PRIMARY/SUPPORTING roles, context sources, custom fields, default model tier, timeouts/retries, baseline flags, priorities |
| `category-mapping.md` | 8 categories (descriptions, keywords, department priors, selection mode, mandatory criteria), agent mappings with roles, coverage matrix, expected routing of the 8 sample ideas |
| `model-configuration-requirements.md` | Required capabilities per agent kind, model tiers (reasoning vs. economical), fallback chains, pricing inputs, rate limits, compatibility rules |
| `evaluation-criteria.md` | 6 criteria with rubric anchors, weights, direction, coverage agents, aggregation parameters, worked aggregation example on one sample idea |

### Phase 3 — Design

Original deliverables (`design-system.md`, `screen-inventory.md`, `user-journeys.md`, `navigation-flow.md`, `ui-component-specification.md`) are updated with the new screens from §1.1. New deliverables: `agent-management-wireframes.md` and `model-management-wireframes.md` (category screens included in the former). New design-system components: agent status chip, per-agent progress row, score-with-range display, completeness meter, conflict callout, coverage matrix, version diff view, "Demo / Estimated" badges. The golden-path demo script gains a multi-agent segment (submit IDEA-004 → watch agents run live → consolidated report → open the Security agent's findings → show the transparency tab).

### Phase 4 — Development (merged build order)

The request's 13-step order is merged into the original module order. Registries come before the logic that uses them, and the evaluation engine is completed before features that consume evaluations.

| # | Step | Includes | Depends on |
|---|---|---|---|
| 1 | Project initialisation | Repo, TS, lint, Docker (pgvector image), env validation, logging, Swagger, Prisma | — |
| 2 | Auth & authorization | JWT, refresh rotation, permissions guard, seed roles (incl. AI permissions) | 1 |
| 3 | Users & departments | | 2 |
| 4 | Ideas | CRUD, versions, state machine, links/merge skeleton, category hints | 3 |
| 5 | **Provider abstraction layer** | `ModelClient`, adapters (Anthropic, OpenAI-compatible, Fake), credential resolver, resilience, usage logger, framing templates, schema registry, structured-output validation | 1 |
| 6 | **Model registry & model configuration** | Providers/models CRUD, compatibility checks, health checks, admin APIs | 5 |
| 7 | **Agent registry & agent configuration** | Agents, immutable versions, criteria per version, publish/activate/archive, test endpoint, execution history | 6 |
| 8 | **Category management** | Categories, mappings, coverage matrix API | 7 |
| 9 | **Category classification** | Signals stage, classifier system agent, assignments, manual override | 8, embeddings |
| 10 | **Agent selection** | Plan builder, modes, de-duplication, coverage, capacity trim, preview endpoint | 9 |
| 11 | **Agent execution engine** | Runs, concurrency, retries, fallback chains, attempts/results, retry/cancel, hybrid auto-start, recovery | 10 |
| 12 | **Evaluation aggregation** | Pure aggregation function, synthesis agent, consolidated report via module 5, clarity gate, heuristic fallback | 11 |
| 13 | **Execution history & AI monitoring** | Dashboard and usage endpoints | 11 |
| 14 | **Integration with idea submission** | Pipeline orchestrator (embed → classify ‖ duplicates → evaluate → suggestions → finalise) | 4, 12 |
| 15 | Duplicate detection | Similar-check, duplicate-adjudicator system agent | 14 |
| 16 | Improvement suggestions | Improvement-synthesizer system agent using agent recommendations | 12, 15 |
| 17 | Review & approval workflow | | 14 |
| 18 | Comments & discussions | | 4 |
| 19 | Implementation tracking | | 17 |
| 20 | Business impact analytics | | 19 |
| 21 | Notifications | incl. `AGENT_SELECTION_REQUIRED`, `EVALUATION_PARTIAL` | 14, 17 |
| 22 | Dashboard APIs | | 20 |
| 23 | **Frontend integration** | Core screens in parallel from step 4; AI admin screens after 13; evaluation views after 12 | per screen |
| 24 | Seed & demo data | Agents/categories from Phase 2 specs; pipeline actually run on the 8 sample ideas | 16, 22 |

After each step: review, integration check, relevant tests, documentation and `PROJECT_STATUS.md` update (unchanged protocol).

### Phase 5 — Testing

The original test reports are kept. The enhancement adds these test areas, distributed across the existing reports (mainly `ai-test-report.md`, `integration-test-report.md` and `security-test-report.md`):

| Area | Key cases |
|---|---|
| Classification accuracy | §8 routing table of the orchestration doc on all 8 samples; uncertain → HYBRID upgrade |
| Multi-category | IDEA-007 → ≥ 2 categories; Security runs once (UNIQUE run-agent) |
| Selection correctness | Mandatory/default/baseline/coverage inclusion; capacity trim keeps mandatory; exclusions recorded |
| Manual and hybrid selection | Coverage-gap acknowledgement required; reduced-scope label; auto-start after timeout; permission checks (assigned reviewer only) |
| Agent configuration validation | Immutable published versions; one draft; test-before-activate; system agent locked fields |
| Model compatibility | Each compatibility rule; capability edit reports newly incompatible versions |
| Provider failures & fallback models | Timeouts, 429, 5xx, invalid output → retry → next model; circuit breaker |
| Concurrent execution | Concurrency limit respected; rate limiter; run timeout cancels stragglers |
| Partial failures | Successful results preserved; PARTIAL never shown as complete; retry re-aggregates and creates a new sequence |
| Invalid structured responses | Schema and semantic violations, ungrounded evidence, repair path |
| Aggregation consistency | Table-driven pure-function tests: no double counting, conservative risk, uncovered criteria excluded, range bounds, determinism |
| Conflicting assessments | Spread ≥ 2, risk disagreement and advisory disagreement are flagged and displayed |
| Evaluation versioning | Changing an agent or model after a run leaves the old report and its rendering unchanged |
| API security | New endpoints' RBAC; credentials never present in any response (snapshot test across all admin endpoints); employee view excludes technical fields |
| Token usage & cost | Usage rows per call; cost uses the price snapshot; dashboards sum correctly |

## 3. Dependencies

| Dependency | Needed by | Mitigation if unavailable |
|---|---|---|
| LLM API key(s) | Real agent runs, demo quality | Fake adapter + heuristic fallback; demo can still show the full flow, labelled |
| `pgvector/pgvector:pg16` image | Embedding storage | `float8[]` + in-app cosine flag (ADR-004) |
| MiniLM model files at build time | Classification signals, duplicates | TF-IDF lexical fallback |
| Phase 2 agent specifications | Seeding (step 24) and realistic tests | Seed blocked until written — Phase 2 is the critical path for demo quality |
| Model pricing data | Cost estimates | Admin-entered; shown as "estimated"; missing pricing → cost shown as "n/a" |

## 4. Risks

| # | Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|---|
| R1 | **Latency** of 5–8 LLM calls makes the live demo slow | Medium | High | Concurrency 4, admin-chosen agent limit (default 6), economical models for system agents, live per-agent progress UI, pre-run seeded results, 120 s run timeout |
| R2 | **Cost** grows with agents × re-runs | Medium | Medium | Cap, plan cost preview, usage dashboard, rate limits on re-runs |
| R3 | **Scope / over-engineering** — the enhancement roughly doubles the AI surface | High | High | Deliberate simplifications (context sources, code-registered schemas, no framework, no queue); build order puts the registries first so partial delivery still works; MA-20 optional |
| R4 | **Inconsistent agent outputs** across models | Medium | Medium | Shared framing template, anchored rubrics, low temperature, grounding checks, consistency tests |
| R5 | **Misclassification** routes to the wrong specialists | Medium | Medium | Two-stage classification, baseline + coverage agents, HYBRID on uncertainty, easy manual correction |
| R6 | **Configuration sprawl** confuses admins | Medium | Low | Sensible seeded defaults, coverage matrix, compatibility checks, test-before-activate |
| R7 | **Credential leakage** through new admin APIs | Low | High | Allow-list serialisation, write-only credential endpoint, snapshot tests, no logging of secrets |
| R8 | **Mandatory capabilities regress** while the evaluation internals change | Low | High | Consolidated report keeps the original contract; min-have acceptance tests run from step 14 onwards |
| R9 | **Provider rate limits** during parallel runs | Medium | Medium | Per-provider token bucket, retry with backoff, cross-provider fallback chains |
| R10 | **Timeline**: Phase 4 grows by ~9 steps | High | Medium | Steps 5–13 are independent of review/implementation work and can proceed in parallel with frontend core screens |
