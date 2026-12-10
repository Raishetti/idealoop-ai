# IdeaLoop AI — Architecture Overview

| | |
|---|---|
| Phase | 1 — Architecture |
| Status | Draft for approval |
| Source | `InnovateX_ProblemStatement26.pdf` (InnovateX 2026 challenge announcement); Enhancement Request "Dynamic Multi-Agent and Multi-Model Evaluation System" (2026-12-08) |
| Last updated | 2026-12-08 |

Related documents: [technical-stack.md](technical-stack.md) · [database-design.md](database-design.md) · [api-design.md](api-design.md) · [ai-architecture.md](ai-architecture.md) · [ai-orchestration-architecture.md](ai-orchestration-architecture.md) · [agent-model-management.md](agent-model-management.md) · [system-workflow.md](system-workflow.md) · [architecture-decisions.md](architecture-decisions.md) · [implementation-roadmap.md](implementation-roadmap.md)

---

## 1. Problem summary

The PDF asks for an end-to-end platform that takes an employee idea "from raw submission through evaluation, refinement, discussion, approval, and measurable business impact — not just an AI chatbot that scores ideas." It defines five mandatory capabilities ("min-haves") that must be demonstrated on the provided 8-idea sample dataset, gives full technology freedom, allows mock data and simulated integrations, and rewards smart UX, clever architecture and original product ideas beyond the baseline.

The workspace was inspected before writing this document: it is empty (greenfield). No code, dependencies or prior docs exist. Local tooling available: Node 22, npm 10, PostgreSQL 16 client, Docker 29. The pgvector extension is **not** installed locally, so the database will run from the `pgvector/pgvector:pg16` Docker image (see ADR-004 for the fallback).

---

## 2. Requirement analysis

Each requirement has an ID used across all later phases. **Source** shows where it comes from:
`PDF` = problem statement, `BRIEF` = the project brief (the user's instructions), `ARCH` = derived by this architecture to satisfy the others.

Priority: **M** = mandatory (needed for acceptance), **S** = should (expected for a credible demo), **O** = optional enhancement (brownie points; only if time allows).

### 2.1 Functional requirements

| ID | Requirement | Source | Priority |
|---|---|---|---|
| FR-01 | Employees create, save as draft, edit and submit ideas (title, problem, proposed solution, expected impact, department, tags) | PDF, BRIEF | M |
| FR-02 | Every submitted idea is evaluated across clear criteria: feasibility, business impact, cost/effort, strategic alignment | PDF min-have 1 | M |
| FR-03 | Each evaluation shows per-criterion score **and** concise rationale — no black-box number | PDF min-have 1 | M |
| FR-04 | Evaluation also returns strengths, weaknesses and risks | BRIEF 4.3A | M |
| FR-05 | Similar/overlapping ideas are surfaced **before** submission (live check while drafting) and **after** submission | PDF min-have 2 | M |
| FR-06 | Overlap is explained (shared concepts, differences) with a similarity score | PDF min-have 2 | M |
| FR-07 | Users can link related ideas, and authorised users can merge duplicates (with contributor credit preserved) | PDF min-have 2 | M |
| FR-08 | AI generates actionable improvements: improved problem statement, MVP scope, edge cases, risks, success metrics | PDF min-have 3 | M |
| FR-09 | Employee can accept/dismiss individual suggestions and apply them to a new idea version | ARCH (makes FR-08 actionable) | S |
| FR-10 | Structured threaded discussion (comments, replies, @mentions) on each idea | PDF min-have 4 | M |
| FR-11 | Reviewers give structured feedback and a recommendation (approve / reject / park / needs revision) | PDF min-have 4 | M |
| FR-12 | Committee makes the final decision (approve / reject / park / needs revision) with a recorded rationale | PDF min-have 4, BRIEF 2.4 | M |
| FR-13 | Clear, enforced status transitions with full history (who, when, why) | PDF min-have 4 | M |
| FR-14 | Approved ideas get an implementation project with an owner, milestones and status updates | PDF min-have 5 | M |
| FR-15 | Planned vs. realised business impact metrics per implementation | PDF min-have 5 | M |
| FR-16 | Impact dashboard: submissions, approval rate, under review, implementation progress, department split, score distribution, planned vs. realised impact, submission trend | PDF min-have 5, BRIEF 3.3/4.6 | M |
| FR-17 | Authentication (login, logout, forgot/reset password) | BRIEF 3.3 | M |
| FR-18 | Role-based access for Employee, Reviewer, Committee, Admin, Implementation Owner | BRIEF 2.2 | M |
| FR-19 | Admin manages users, roles, departments | BRIEF 2.2 | M |
| FR-20 | Admin configures evaluation criteria weights, strategic themes and duplicate thresholds | BRIEF 2.2 | S |
| FR-21 | In-app notifications for assignments, status changes, mentions, decisions | BRIEF 1.3 | S |
| FR-22 | Reviewer assignment (automatic by department/load, manual override) and review deadlines | BRIEF 2.4 | S |
| FR-23 | Re-evaluation on revision, with version-to-version comparison of scores | ARCH | S |
| FR-24 | Side-by-side comparison of two ideas from the duplicate view | BRIEF 3.3 | S |
| FR-25 | Idea listing with search, filters (status, department, score, theme) and sorting | BRIEF 3.3 | S |
| FR-26 | "Clarity gate": ideas too vague to evaluate (e.g. IDEA-008) are flagged as needing clarification with specific questions, instead of receiving a confident score | ARCH (from sample data) | S |
| FR-27 | Export dashboard / idea list to CSV | ARCH | O |
| FR-28 | Upvotes / "+1, I have this problem too" from colleagues as a demand signal (only meaningful if an admin sets idea visibility to `DEPARTMENT` or `ALL`) | ARCH | O |
| FR-29 | AI-generated committee briefing pack (one-page summary of shortlisted ideas) | ARCH | O |
| FR-30 | Employee dashboard: my ideas by status, recent activity, AI suggestions awaiting action, my statistics (added in Phase 2) | BRIEF 3.3 | M |
| FR-31 | Committee can cancel an implementation project; the idea returns to APPROVED (T17, added in Phase 2) | ARCH | S |
| FR-32 | Demo reset command, optionally reusing the last AI results (added in Phase 2) | ARCH | S |

### 2.2 Non-functional requirements

| ID | Requirement | Priority |
|---|---|---|
| NFR-01 | **Explainability** — every AI output stores its rationale, provider, model, prompt version and timestamp | M |
| NFR-02 | **Human authority** — AI never changes a decision status; only humans approve, reject, park or merge | M |
| NFR-03 | **Resilience** — the platform remains fully usable when the AI provider is down (deterministic fallback, clearly labelled) | M |
| NFR-04 | **Security** — JWT auth, hashed passwords (argon2id), backend-enforced RBAC, input validation, no secrets in code | M |
| NFR-05 | **Data honesty** — no fabricated AI results or business metrics; demo/seed data is flagged and labelled in the UI | M |
| NFR-06 | **Runs locally** with one documented command (`docker compose up`) plus seed | M |
| NFR-07 | **Auditability** — status history and audit log for every state-changing action | M |
| NFR-08 | **Performance** — non-AI API p95 < 300 ms at demo scale; AI pipeline (incl. multi-agent evaluation, ≤ 6 agents) p95 ≤ 45 s per idea; UI never blocks on AI (async with live per-agent progress) | S |
| NFR-09 | **Maintainability** — modular NestJS backend, feature-based frontend, typed end to end, consistent API envelope | M |
| NFR-10 | **Accessibility** — keyboard navigable, WCAG 2.1 AA colour contrast, labelled form controls | S |
| NFR-11 | **Responsiveness** — usable from 1280 px desktop down to tablet (768 px); mobile is read-mostly | S |
| NFR-12 | **Testability** — AI provider is mockable; deterministic fallback makes tests reproducible | M |
| NFR-13 | **Observability** — structured JSON logs (Winston) with request IDs; AI call latency and failures logged | S |
| NFR-14 | **Scalability path** — design must not block moving AI work to a queue or embeddings to an ANN index later | S |

### 2.3 User roles and permissions (summary)

Full matrix is a Phase 2 deliverable (`user-roles-and-permissions.md`). A user can hold several roles (e.g. a Reviewer is also an Employee).

| Role | Core abilities |
|---|---|
| Employee | Submit/edit own ideas, view AI evaluation & suggestions on own ideas, see similar ideas, comment, link ideas, track status, view public ideas |
| Reviewer | Everything an Employee can, plus: review assigned ideas, give structured feedback, request revision, recommend decision, propose links/merges |
| Committee | Review committee queue, discuss, approve / reject / park / request revision, confirm merges, assign implementation owner |
| Implementation Owner | Manage assigned implementation projects: milestones, status updates, record actual impact |
| Administrator | Manage users, roles, departments, evaluation config, strategic themes, thresholds; view all analytics and audit log |

### 2.4 Business workflows

1. **Submission** — draft → live duplicate check → submit.
2. **AI pipeline** (async) — embed → duplicate detection → evaluation → improvement suggestions → status `AI_EVALUATED`.
3. **Refinement** — employee reviews AI output, optionally applies suggestions (new version, re-evaluated), then sends for review.
4. **Review** — reviewer(s) assigned → structured review → recommendation → committee, or back for revision.
5. **Decision** — committee approves / rejects / parks / requests revision, with rationale.
6. **Implementation** — owner assigned → project with milestones & planned impact → status updates.
7. **Impact** — actual measurements recorded against planned metrics → dashboards.
8. **Linking/merging** — at any pre-decision stage, related ideas are linked; duplicates are merged on human confirmation.

Detailed sequences and the state machine are in [system-workflow.md](system-workflow.md).

### 2.5 AI requirements

| ID | Requirement | Priority |
|---|---|---|
| AI-01 | Multi-criterion evaluation with rubric-anchored ratings and evidence | M |
| AI-02 | Overall score computed **deterministically** from criterion scores × configurable weights (not invented by the LLM) | M |
| AI-03 | Semantic similarity via embeddings; LLM explains overlap and recommends link / merge / keep separate | M |
| AI-04 | Related ≠ duplicate: distinct approaches must be preserved (explicit test: IDEA-001/002/003) | M |
| AI-05 | Improvement suggestions (MVP, edge cases, risks, metrics, refined problem statement) | M |
| AI-06 | All LLM output is JSON validated against a schema before storage; one repair retry; else fallback | M |
| AI-07 | Provider-neutral model layer; providers and models registered in the database (environment variables bootstrap the first provider/model and hold credentials) | M |
| AI-08 | Fallback when provider unavailable: heuristic evaluator + local/lexical similarity, labelled as such | M |
| AI-09 | Versioned prompts and agent configurations; the agent version and model are stored with every result | M |
| AI-10 | Confidence and "insufficient information" signals | S |
| AI-11 | Lexical fallback detects the IDEA-001/002/003 cluster without any embedding model or LLM (added in Phase 2, ADR-030) | M |
| AI-12 | Seeded AI results come only from running the pipeline; the seed fails rather than inserting placeholders (added in Phase 2) | M |

### 2.6 Reporting and analytics requirements

Total submissions; approval rate; ideas under review; implementation progress (milestone completion); department-wise distribution; evaluation score distribution; average score; status distribution; submission trend over time; planned vs. realised impact (by metric type and by idea); dashboard filters (date range, department). Seeded demo metrics are flagged `is_demo_data` and shown with a "Demo data" badge.

### 2.7 Integration requirements

The PDF states no production integrations are required. Decisions:

| Integration | Approach |
|---|---|
| LLM providers | Real APIs registered in the model registry (seeded: Anthropic Claude from bootstrap env vars; OpenAI-compatible adapter for OpenAI/Azure/local servers); each agent picks its model and fallbacks; deterministic fallback when none is reachable |
| Embeddings | Configurable provider; default local model (no key needed) with lexical fallback |
| Email (password reset, notifications) | **Simulated** — dev mail log + in-app notification; reset link printed to server log in demo mode |
| SSO / HRMS / Slack / Teams | Out of scope; architecture leaves an auth-provider seam. Documented as future work |

### 2.8 Demo requirements

- All five min-haves shown live on the 8 sample ideas (PDF requirement).
- Pre-seeded accounts for each role with a quick role switcher on the login page (demo mode only).
- Seed includes ideas at every lifecycle stage, so every screen has meaningful content.
- A scripted "golden path" demo (≈8 minutes) is a Phase 3 deliverable within `user-journeys.md`.
- Works offline from AI (fallback) so a network failure cannot kill the demo.

### 2.9 Multi-agent and multi-model evaluation requirements (enhancement)

Added by the enhancement request. They **extend** min-have 1 (evaluation): the consolidated multi-agent report is the evaluation that the five mandatory capabilities rely on, so none of them is weakened. Priority follows the request's "core capability" framing.

| ID | Requirement | Priority |
|---|---|---|
| MA-01 | Idea category catalogue, admin-configurable; an idea can have up to 3 categories | M |
| MA-02 | Category classification engine with multi-category output, confidence, rationale and an uncertainty fallback | M |
| MA-03 | Manual category correction and override by authorised users (reviewers on assigned ideas, committee, admin), with history | M |
| MA-04 | Agent registry: specialised agents with responsibilities, instructions, criteria, context sources (tools), output schema and execution settings; unique id + immutable versions | M |
| MA-05 | Model registry: providers, models, capabilities, pricing, enable/disable, availability; secure credentials never sent to the frontend | M |
| MA-06 | Agents and models independently configurable; primary model + ordered fallback models per agent version; capability compatibility validation | M |
| MA-07 | Configurable category → agent mappings (MANDATORY / DEFAULT / OPTIONAL), baseline agents, per-criterion coverage agents | M |
| MA-08 | Agent selection engine with AUTOMATIC (default), HYBRID and MANUAL modes; de-duplication of agents across categories; no silent exclusion of dimensions | M |
| MA-09 | Execution plan generated and stored before execution (agents, reasons, pinned versions, models, estimate) | M |
| MA-10 | Orchestrator: concurrent independent execution, timeouts, retries, fallback models, structured-output validation, per-attempt records | M |
| MA-11 | Partial-failure handling: successful results kept, failures recorded, manual retry of failed agents, reports marked partial | M |
| MA-12 | Aggregation engine: central criteria, configurable weights, per-criterion consolidation without double-counting, conflict detection, completeness, confidence, score range, calculation explanation | M |
| MA-13 | Consolidated report covering feasibility, business impact, technical complexity, cost/effort, risks, strategic alignment and recommendations, with per-agent findings preserved | M |
| MA-14 | Execution transparency (agents, reasons, models, timestamps, retries) for reviewers/admins; employee view without technical detail | M |
| MA-15 | Agent testing before activation; agent execution history | M |
| MA-16 | Token usage, estimated cost, latency and failure-rate tracking per model/agent/provider | M |
| MA-17 | Admin screens: agent dashboard, agent configuration, model management, category configuration | M |
| MA-18 | Historical evaluations reproducible: pinned agent versions, model ids, weights snapshot, price snapshot | M |
| MA-19 | AI agents only advise; they never approve, reject, link or merge | M |
| MA-20 | Real tool-calling agents (autonomous tool loops) | O (context sources cover the demo; ADR-021) |

### 2.10 Mandatory vs. optional — summary

**Mandatory**: FR-01…FR-08, FR-10…FR-19, FR-30, all NFR marked M, AI-01…AI-09, AI-11, AI-12, MA-01…MA-19.
**Should** (planned in scope, cut last): FR-09, FR-20…FR-26, FR-31, FR-32, NFR-08/10/11/13/14, AI-10.
**Optional** (only after acceptance criteria pass): FR-27, FR-28, FR-29, MA-20, real-time push, SSO.

---

## 3. System context

```mermaid
flowchart LR
    subgraph Users
        E[Employee]
        R[Reviewer]
        C[Committee]
        O[Implementation Owner]
        A[Administrator]
    end
    FE["Frontend SPA<br/>React + Vite"]
    BE["Backend API<br/>NestJS"]
    DB[("PostgreSQL 16<br/>+ pgvector")]
    LLM["LLM providers (registered)<br/>Claude · OpenAI-compatible · others via adapters"]
    EMB["Embedding provider<br/>(local model / API)"]
    MAIL["Mail log<br/>(simulated)"]

    E & R & C & O & A --> FE
    FE -- "REST /api/v1 (JWT)" --> BE
    BE --> DB
    BE -- "structured JSON, per-agent model" --> LLM
    BE --> EMB
    BE --> MAIL
```

## 4. Logical architecture

```mermaid
flowchart TB
    subgraph Frontend
        Pages[Feature pages] --> Hooks["Query hooks<br/>(TanStack Query)"] --> ApiClient[Typed API client]
    end
    subgraph Backend["Backend (NestJS modular monolith)"]
        direction TB
        Guards["JWT guard → Permissions guard → Validation pipe"]
        subgraph Domain
            Auth & Users & Departments & Ideas & Reviews & Comments & Implementation & Analytics & Notifications & Admin
        end
        subgraph AI["AI layer"]
            Orchestrator[AI pipeline orchestrator]
            subgraph MultiAgent["Multi-agent evaluation"]
                Cls[Category classification]
                Sel[Agent selection]
                EvalOrc[Evaluation orchestrator]
                Agg[Aggregation engine]
            end
            DupSvc[Duplicate detection service]
            SugSvc[Suggestion service]
            Registry["Agent · Category registry"]
            Providers["Model registry + provider adapters<br/>Embeddings · Fallback"]
        end
        Events[(Domain events)]
        Prisma[Prisma data access]
    end
    ApiClient --> Guards --> Domain
    Ideas -- "idea.submitted" --> Events --> Orchestrator
    Orchestrator --> Cls --> Sel --> EvalOrc --> Agg
    Orchestrator --> DupSvc & SugSvc
    Sel & EvalOrc --> Registry
    EvalOrc & DupSvc & SugSvc & Cls --> Providers
    Domain --> Prisma
    AI --> Prisma
    Events --> Notifications
```

**Style**: a modular monolith. One deployable backend, with modules that talk through injected services and in-process domain events (`@nestjs/event-emitter`). This keeps the demo simple to run while keeping module boundaries clean enough to extract the AI layer into a worker later (ADR-002, ADR-006).

---

## 5. Modules and responsibilities

| # | Module | Responsibilities | Owns tables |
|---|---|---|---|
| 1 | **Auth** | Login, logout, JWT access + refresh rotation, forgot/reset password, current-user endpoint, `JwtAuthGuard`, `PermissionsGuard`, `@RequirePermissions()` decorator | `refresh_tokens`, `password_reset_tokens` |
| 2 | **Users** | User CRUD (admin), profile, role assignment, activation/deactivation | `users`, `user_roles` |
| 2b | **Roles & Permissions** | Role catalogue, permission catalogue, role→permission mapping (seeded; admin editable) | `roles`, `permissions`, `role_permissions` |
| 3 | **Departments** | Department CRUD, department head, used for routing and analytics | `departments` |
| 4 | **Ideas** | Idea CRUD, drafts, versions, submission, withdrawal, listing/search/filter, status machine (single source of truth for transitions), links, merges, contributors, status history | `ideas`, `idea_versions`, `idea_status_history`, `idea_links`, `idea_contributors`, `idea_tags` |
| 5 | **AI Evaluation (consolidated report)** | Owns the consolidated evaluation record consumed by the rest of the platform: clarity gate, current-evaluation pointer, evaluation history and comparison. Results are produced by modules 18–21 | `idea_evaluations`, `evaluation_criterion_scores` |
| 6 | **Duplicate Detection** | Embedding generation, similarity search, pre-submission check, pairwise overlap explanation, link/merge recommendation | `idea_embeddings`, `idea_similarities` |
| 7 | **AI Suggestions** | Improvement generation, accept/dismiss, apply to new version | `idea_suggestions` |
| — | **AI Core** (shared) | Framing templates and output-schema registry, JSON schema validation, repair/retry, circuit breakers, rate limiting, fallback evaluators, pipeline job tracking, embeddings | `ai_jobs`, `idea_embeddings` (shared with module 6) |
| 8 | **Reviews & Approvals** | Reviewer assignment, review deadlines, structured reviews, recommendations, committee decisions | `idea_reviews`, `idea_approvals` |
| 9 | **Comments** | Threaded comments, replies, @mentions, comment types (question, feedback, decision note) | `idea_comments` |
| 10 | **Implementation** | Projects, owner assignment, milestones, status updates, completion | `implementation_projects`, `implementation_milestones`, `implementation_updates` |
| 11 | **Impact & Analytics** | Planned impact metrics, actual measurements, aggregations for dashboards | `impact_metrics`, `impact_measurements` |
| 12 | **Notifications** | Event-driven in-app notifications, read/unread, simulated email log | `notifications` |
| 13 | **Dashboard & Reporting** | Role-specific dashboard endpoints (employee, reviewer, committee, owner, admin), CSV export | (read-only over others) |
| 14 | **Admin / Config** | Evaluation criteria & weights, strategic themes, duplicate thresholds, workflow settings (max revisions, review SLA) | `evaluation_criteria`, `strategic_themes`, `system_settings` |
| 15 | **Audit** | Append-only audit log written by an interceptor for all mutating requests | `audit_logs` |
| 16 | **Model Management** | Provider and model registry, provider adapters behind `ModelClient`, credential resolution (server-side only), capability compatibility checks, health/availability, usage and cost logging | `ai_providers`, `ai_models`, `ai_model_usage_logs` |
| 17 | **Agent Management** | Agent registry, immutable versions, criteria per version, publish/activate/archive lifecycle, agent testing, execution history | `ai_agents`, `ai_agent_versions`, `ai_agent_evaluation_criteria` |
| 18 | **Category Management & Classification** | Category catalogue, category → agent mappings, classification engine, manual overrides and history | `idea_categories`, `ai_agent_categories`, `idea_category_assignments` |
| 19 | **Agent Selection** | Builds the execution plan: category mappings, baseline and coverage agents, de-duplication, capacity trim, mode handling (AUTOMATIC/HYBRID/MANUAL), coverage validation | `ai_evaluation_run_agents` (writes plan entries; owned jointly with module 20) |
| 20 | **Evaluation Orchestrator** | Run lifecycle, concurrent execution, timeouts, retries, fallback models, validation, attempt/result storage, manual retry, hybrid auto-start | `ai_evaluation_runs`, `ai_agent_executions`, `ai_agent_results` |
| 21 | **Aggregation Engine** | Pure consolidation function (per-criterion, conflicts, completeness, confidence, range, calculation) + synthesis narrative; writes the consolidated report through module 5's service | (none — writes via module 5) |
| 22 | **AI Monitoring** | Agent dashboard metrics, usage/cost/latency/failure aggregation, AI health endpoint | (read-only over 16, 17, 20) |

Module dependency rule: domain modules may depend on `Ideas` (read) and on shared infrastructure; the AI modules depend on `AI Core` and `Ideas`; the multi-agent modules depend downward only (Orchestrator → Selection → Agent/Category/Model registries → AI Core), so the registries can be built and tested first; **no module writes another module's tables directly** — it calls that module's service. The status machine lives only in `IdeasWorkflowService`; Reviews, AI and Implementation call it to transition.

---

## 6. Repository structure (target)

```text
idealoop-ai/
├── frontend/
│   ├── src/
│   │   ├── app/              # router, providers, layout shell, route guards
│   │   ├── components/ui/    # design-system primitives (Button, Badge, Card, Modal…)
│   │   ├── features/
│   │   │   ├── auth/  ideas/  ai-insights/  duplicates/  reviews/
│   │   │   ├── implementation/  analytics/  notifications/  admin/  ai-admin/
│   │   │   └── <feature>/{api,components,hooks,pages,types}.ts
│   │   ├── lib/              # api client, query client, formatters, permissions helper
│   │   └── styles/
│   └── tests/
├── backend/
│   ├── src/
│   │   ├── common/           # envelope interceptor, exception filter, guards, decorators, pagination
│   │   ├── config/           # typed env config (validated with Zod at boot)
│   │   ├── prisma/           # PrismaService
│   │   ├── modules/
│   │   │   ├── auth/ users/ roles/ departments/ ideas/ reviews/ comments/
│   │   │   ├── implementation/ impact/ analytics/ notifications/ admin/ audit/
│   │   │   └── ai/
│   │   │       ├── core/          # ModelClient, adapters, framing templates, schema registry, validation, resilience, jobs, embeddings, fallbacks
│   │   │       ├── models/        # provider & model registry, credentials, usage logging (module 16)
│   │   │       ├── agents/        # agent registry, versions, testing (module 17)
│   │   │       ├── categories/    # categories, mappings, classification (module 18)
│   │   │       ├── orchestration/ # selection, orchestrator, aggregation (modules 19–21)
│   │   │       ├── evaluation/    # consolidated report service (module 5)
│   │   │       ├── duplicates/
│   │   │       ├── suggestions/
│   │   │       └── monitoring/    # module 22
│   │   └── main.ts
│   ├── prisma/{schema.prisma, migrations/, seed/}
│   └── test/{unit, integration}
├── docker/ (postgres init sql, Dockerfiles)
├── scripts/ (seed, reset-demo, smoke-test)
├── docs/
├── docker-compose.yml
├── .env.example
└── README.md
```

---

## 7. Cross-cutting concerns

| Concern | Approach |
|---|---|
| API envelope | `{ success, data, meta?, error? }` via a global interceptor + exception filter ([api-design.md §2](api-design.md)) |
| Validation | `class-validator` DTOs with global `ValidationPipe({ whitelist, forbidNonWhitelisted, transform })`; Zod for AI outputs and env config |
| Authorization | Permission-based (`reviews:perform`, `decisions:make`…), checked in `PermissionsGuard`; **ownership/assignment checks in services** (e.g. a reviewer may only review ideas assigned to them) |
| Transactions | `prisma.$transaction` for every status change (status update + history row + side effects in one unit) |
| Concurrency | Optimistic locking on `ideas.version_number` for edits; status transitions use `UPDATE … WHERE status = :expected` |
| Logging | Winston JSON logs, request-ID middleware, AI call logs (provider, model, latency, tokens, outcome) without idea content at `info` level |
| Errors | Domain exceptions mapped to HTTP codes and stable error codes (`IDEA_INVALID_TRANSITION`, `AI_PROVIDER_UNAVAILABLE`…) |
| Security | Helmet, CORS allow-list, rate limit on auth endpoints (`@nestjs/throttler`), argon2id, React escaping + no `dangerouslySetInnerHTML`; markdown in comments rendered through a sanitiser |
| Config | All secrets and provider choices via env; `.env.example` committed; boot fails fast on invalid config |
| Demo flags | `is_demo_data` on seeded impact data; `DEMO_MODE=true` enables role switcher and logs reset links |

## 8. Deployment view (local / demo)

```mermaid
flowchart LR
    subgraph docker-compose
        web["frontend<br/>Vite build served by nginx :5173"]
        api["backend<br/>NestJS :3000<br/>/api/docs Swagger"]
        db[("postgres:16 + pgvector<br/>:5432")]
    end
    web --> api --> db
    api -. "HTTPS (optional)" .-> llm[LLM API]
```

For development, frontend and backend run with hot reload on the host, with only Postgres in Docker.

## 9. Assumptions

1. Single organisation (no multi-tenancy). Recorded in ADR-010.
2. Demo scale: < 50 users, < 1,000 ideas. Exact vector search is sufficient; no ANN index needed.
3. Currency for cost metrics is configurable; default INR (sample data includes PAN/Aadhaar context, which suggests an Indian organisation). All amounts are fictional.
4. An LLM API key may or may not be present at demo time; the app must work either way.
5. Email delivery is simulated.
6. English only.

## 10. Decisions taken (2026-12-08)

| # | Question | Decision | Where it is reflected |
|---|---|---|---|
| 1 | Default LLM provider | **Anthropic Claude** (OpenAI-compatible adapter remains available) | agent-model-management §4.1, technical-stack |
| 2 | Blind review | **Yes** — a reviewer sees other reviewers' recommendations only after submitting their own; setting `review.blind` (default true) | api-design §3.5, database-design §4.2 |
| 3 | All employees see all submitted ideas? | **No** — employees see their own ideas (plus contributions); reviewers see assigned and related ideas; committee and admins see all. Admin setting `ideas.employee_visibility` (`OWN` default, `DEPARTMENT`, `ALL`). Duplicate detection still runs across all ideas and shows restricted previews (ADR-027) | api-design §1.2 |
| 4 | Security & Compliance category | **Yes** — 8 categories | ai-orchestration §8, database-design §4.9 |
| 5 | Technical complexity and risk in the score | **Included** — weights BI 30, Feasibility 20, Cost/effort 15, Strategic alignment 15, Complexity 10, Risk 10 (complexity and risk inverted); rubrics separated to limit double-counting | ai-orchestration §6.1, ai-architecture §4.1 |
| 6 | Agent cap | **Admin chooses** the number of agents (automatic 1–12, default 6; manual 1–15, default 10); mandatory and coverage agents are never trimmed | ai-orchestration §4.2, api-design §3.10 |
| 7 | Reviewer re-runs | **Allowed on assigned ideas with a valid reason** — reason code + written reason (≥ 20 chars), audit-logged, visible in history, limited to 3 per reviewer per idea per day; earlier reports kept | api-design §3.15, system-workflow §2.1 |
