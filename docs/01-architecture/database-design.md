# Database Design

Phase 1 — Architecture · Draft for approval · 2026-12-08

PostgreSQL 16 + pgvector, accessed through Prisma 5. Migrations are Prisma SQL migrations; anything Prisma cannot express (the `vector` extension, CHECK constraints, partial indexes) is added as hand-written SQL in the same migration files.

## 1. Conventions

| Convention | Rule |
|---|---|
| Primary keys | `uuid` (`gen_random_uuid()`), except `audit_logs` (`bigserial`, high write volume) and pure join tables (composite PK) |
| Human-readable IDs | `ideas.reference_code` (`IDEA-001`…), generated from a sequence; the 8 sample ideas keep their original codes |
| Naming | `snake_case` tables (plural) and columns; Prisma models in PascalCase mapped with `@@map` |
| Timestamps | `created_at`, `updated_at` as `timestamptz`, default `now()` |
| Soft delete | Only on `idea_comments` (`deleted_at`) and `users` (`is_active`). Ideas are never deleted after submission (`WITHDRAWN` status instead); drafts may be hard-deleted |
| Enums | PostgreSQL enums via Prisma `enum` |
| Money | `numeric(14,2)` with currency from `system_settings.currency` |
| Scores | `numeric(5,2)` in range 0–100; ratings `smallint` 1–5 |
| AI provenance | Every AI-produced row carries `method`, `agent_version_id` (FK → `ai_agent_versions`, the evaluator or system agent that produced it) and `model_id` (FK → `ai_models`, the model actually used), plus `created_at`. Both FKs are NULL only for deterministic fallback output (`method` = `HEURISTIC_FALLBACK` / `LEXICAL_FALLBACK` / `TEMPLATE_FALLBACK`). Provider, model key and prompt version are reached through these FKs rather than copied as text (no duplication; history is preserved because versions are immutable and models are never deleted) |
| Versioned configuration | Agent configuration lives in immutable `ai_agent_versions` rows; anything that produced a result references the exact version |
| Demo data | `is_demo_data boolean` on impact tables; `ideas.source` distinguishes `SAMPLE_DATASET` from `USER` |

## 2. Enumerations

| Enum | Values |
|---|---|
| `IdeaStatus` | `DRAFT`, `SUBMITTED`, `AI_EVALUATED`, `UNDER_REVIEW`, `NEEDS_REVISION`, `COMMITTEE_REVIEW`, `APPROVED`, `REJECTED`, `PARKED`, `IN_IMPLEMENTATION`, `COMPLETED`, `MERGED`, `WITHDRAWN` |
| `IdeaSource` | `USER`, `SAMPLE_DATASET` |
| `RoleCode` (seeded rows, not an enum) | `EMPLOYEE`, `REVIEWER`, `COMMITTEE`, `IMPLEMENTATION_OWNER`, `ADMIN` |
| `AiMethod` | `LLM`, `MULTI_AGENT`, `HEURISTIC_FALLBACK`, `EMBEDDING`, `LEXICAL_FALLBACK`, `TEMPLATE_FALLBACK`, `SIGNALS_ONLY` |
| `AiJobStatus` | `PENDING`, `RUNNING`, `SUCCEEDED`, `PARTIAL`, `FAILED` |
| `AiJobType` | `FULL_PIPELINE`, `EVALUATION`, `DUPLICATES`, `SUGGESTIONS` |
| `ProviderAdapterType` | `ANTHROPIC`, `OPENAI_COMPATIBLE`, `FAKE` |
| `CredentialSource` | `ENV`, `ENCRYPTED_DB` |
| `ModelStatus` | `ENABLED`, `DISABLED` |
| `ModelAvailability` | `UP`, `DEGRADED`, `DOWN`, `UNKNOWN` |
| `AgentKind` | `EVALUATOR`, `SYSTEM` |
| `AgentStatus` | `DRAFT`, `ACTIVE`, `INACTIVE`, `ARCHIVED` |
| `AgentVersionStatus` | `DRAFT`, `PUBLISHED`, `SUPERSEDED` |
| `CriterionRole` | `PRIMARY`, `SUPPORTING` |
| `CategoryAgentRole` | `MANDATORY`, `DEFAULT`, `OPTIONAL` |
| `SelectionMode` | `AUTOMATIC`, `HYBRID`, `MANUAL` |
| `CategoryAssignmentSource` | `AI`, `MANUAL` |
| `ClassificationStatus` | `CONFIDENT`, `UNCERTAIN`, `MANUAL` |
| `EvaluationRunStatus` | `PLANNED`, `AWAITING_SELECTION`, `RUNNING`, `AGGREGATING`, `COMPLETED`, `PARTIAL`, `FAILED`, `CANCELLED` |
| `RunTrigger` | `SUBMISSION`, `RESUBMISSION`, `MANUAL_RERUN`, `CATEGORY_CHANGE` |
| `RunAgentStatus` | `PENDING`, `RUNNING`, `SUCCEEDED`, `FAILED`, `CANCELLED` |
| `ExecutionOutcome` | `SUCCEEDED`, `INVALID_OUTPUT`, `TIMEOUT`, `RATE_LIMITED`, `PROVIDER_ERROR`, `MODEL_UNAVAILABLE`, `CANCELLED` |
| `ExecutionPurpose` | `EVALUATION`, `TEST` |
| `UsagePurpose` | `CLASSIFICATION`, `AGENT_EVALUATION`, `SYNTHESIS`, `DUPLICATE_ADJUDICATION`, `SUGGESTIONS`, `AGENT_TEST` |
| `ReportStatus` | `COMPLETE`, `PARTIAL`, `INSUFFICIENT`, `HEURISTIC` |
| `AdvisoryRecommendation` | `PROCEED`, `PROCEED_WITH_CHANGES`, `NEEDS_MORE_INFO`, `NOT_RECOMMENDED` |
| `RerunReasonCode` | `NEW_INFORMATION`, `INCORRECT_CATEGORY`, `AGENT_FAILURE`, `MISSING_PERSPECTIVE`, `SUSPECTED_AI_ERROR`, `OTHER` |
| `Confidence` | `LOW`, `MEDIUM`, `HIGH` |
| `ClarityStatus` | `CLEAR`, `NEEDS_CLARIFICATION` |
| `SimilarityRelationship` | `POTENTIAL_DUPLICATE`, `RELATED` |
| `SimilarityAction` | `MERGE`, `LINK`, `KEEP_SEPARATE` |
| `SimilarityStatus` | `OPEN`, `LINKED`, `MERGED`, `DISMISSED` |
| `LinkType` | `RELATED`, `DEPENDS_ON`, `DUPLICATE_OF`, `MERGED_INTO` |
| `ContributionType` | `SUBMITTER`, `CO_AUTHOR`, `MERGED_FROM` |
| `SuggestionCategory` | `PROBLEM_STATEMENT`, `MVP_SCOPE`, `EDGE_CASE`, `RISK`, `SUCCESS_METRIC`, `REFINEMENT`, `CLARIFICATION_QUESTION` |
| `SuggestionStatus` | `PROPOSED`, `ACCEPTED`, `DISMISSED`, `APPLIED` |
| `Priority` | `HIGH`, `MEDIUM`, `LOW` |
| `ReviewStage` | `REVIEW`, `COMMITTEE` |
| `ReviewStatus` | `ASSIGNED`, `IN_PROGRESS`, `SUBMITTED`, `DECLINED`, `EXPIRED` |
| `Recommendation` | `APPROVE`, `REJECT`, `PARK`, `NEEDS_REVISION` |
| `Decision` | `APPROVED`, `REJECTED`, `PARKED`, `NEEDS_REVISION` |
| `CommentType` | `GENERAL`, `QUESTION`, `FEEDBACK`, `DECISION_NOTE`, `SYSTEM` |
| `CommentVisibility` | `PUBLIC`, `REVIEWERS_ONLY` |
| `ProjectStatus` | `PLANNED`, `ACTIVE`, `ON_HOLD`, `COMPLETED`, `CANCELLED` |
| `ProjectHealth` | `ON_TRACK`, `AT_RISK`, `OFF_TRACK` |
| `MilestoneStatus` | `NOT_STARTED`, `IN_PROGRESS`, `DONE`, `BLOCKED`, `CANCELLED` |
| `UpdateType` | `PROGRESS`, `RISK`, `BLOCKER`, `MILESTONE`, `STATUS_CHANGE` |
| `MetricType` | `TIME_SAVED`, `COST_SAVED`, `REVENUE`, `ERROR_REDUCTION`, `COMPLIANCE`, `SATISFACTION`, `OTHER` |
| `MetricDirection` | `INCREASE`, `DECREASE` |
| `MetricAggregation` | `SUM` (cumulative, e.g. hours saved per month) , `LATEST` (point-in-time, e.g. compliance %) |
| `MetricSource` | `MANUAL`, `AI_SUGGESTED_ACCEPTED` |
| `NotificationType` | `IDEA_SUBMITTED`, `AI_EVALUATION_READY`, `DUPLICATE_FOUND`, `REVIEW_ASSIGNED`, `REVIEW_DUE_SOON`, `REVISION_REQUESTED`, `STATUS_CHANGED`, `DECISION_MADE`, `COMMENT_REPLY`, `MENTION`, `IMPLEMENTATION_ASSIGNED`, `MILESTONE_DUE`, `IMPACT_RECORDED`, `AGENT_SELECTION_REQUIRED`, `EVALUATION_PARTIAL` |

## 3. Entity–relationship diagrams

Split into four views for readability. Column lists are abbreviated; the full definitions are in §4. View 3.3 (multi-agent configuration and execution) was added by the multi-agent enhancement.

### 3.1 Identity, organisation and configuration

```mermaid
erDiagram
    USERS ||--o{ USER_ROLES : has
    ROLES ||--o{ USER_ROLES : "granted via"
    ROLES ||--o{ ROLE_PERMISSIONS : has
    PERMISSIONS ||--o{ ROLE_PERMISSIONS : "granted via"
    DEPARTMENTS ||--o{ USERS : employs
    USERS |o--o{ DEPARTMENTS : heads
    USERS ||--o{ REFRESH_TOKENS : owns
    USERS ||--o{ PASSWORD_RESET_TOKENS : requests
    USERS ||--o{ NOTIFICATIONS : receives
    USERS ||--o{ AUDIT_LOGS : performs

    USERS {
        uuid id PK
        citext email UK
        text password_hash
        text full_name
        uuid department_id FK
        boolean is_active
    }
    ROLES {
        uuid id PK
        text code UK
        text name
    }
    PERMISSIONS {
        uuid id PK
        text code UK
        text module
    }
    USER_ROLES {
        uuid user_id PK,FK
        uuid role_id PK,FK
    }
    ROLE_PERMISSIONS {
        uuid role_id PK,FK
        uuid permission_id PK,FK
    }
    DEPARTMENTS {
        uuid id PK
        text code UK
        text name UK
        uuid head_user_id FK
    }
    REFRESH_TOKENS {
        uuid id PK
        uuid user_id FK
        text token_hash UK
        timestamptz expires_at
    }
    PASSWORD_RESET_TOKENS {
        uuid id PK
        uuid user_id FK
        text token_hash UK
    }
    NOTIFICATIONS {
        uuid id PK
        uuid user_id FK
        text type
        timestamptz read_at
    }
    AUDIT_LOGS {
        bigint id PK
        uuid actor_id FK
        text action
        text entity_type
    }
    EVALUATION_CRITERIA {
        uuid id PK
        text code UK
        numeric weight
        jsonb rubric
    }
    STRATEGIC_THEMES {
        uuid id PK
        text name UK
        boolean is_active
    }
    SYSTEM_SETTINGS {
        text key PK
        jsonb value
    }
```

### 3.2 Ideas and AI

```mermaid
erDiagram
    USERS ||--o{ IDEAS : submits
    DEPARTMENTS ||--o{ IDEAS : "belongs to"
    IDEAS ||--o{ IDEA_VERSIONS : "versioned as"
    IDEAS ||--o{ IDEA_TAGS : tagged
    IDEAS ||--o{ IDEA_STATUS_HISTORY : "transitions"
    IDEAS ||--o{ IDEA_CONTRIBUTORS : credits
    IDEAS |o--o{ IDEAS : "merged into"
    IDEAS ||--o{ IDEA_LINKS : "source of"
    IDEAS ||--o{ AI_JOBS : "processed by"
    IDEAS ||--o{ IDEA_EVALUATIONS : evaluated
    IDEA_EVALUATIONS ||--|{ EVALUATION_CRITERION_SCORES : contains
    IDEAS ||--o{ IDEA_EMBEDDINGS : embedded
    IDEAS ||--o{ IDEA_SIMILARITIES : "pair member"
    IDEA_SIMILARITIES |o--o{ IDEA_LINKS : "resolved as"
    IDEAS ||--o{ IDEA_SUGGESTIONS : improved
    AI_JOBS ||--o{ IDEA_EVALUATIONS : produces
    AI_JOBS ||--o{ IDEA_SUGGESTIONS : produces

    IDEAS {
        uuid id PK
        text reference_code UK
        text title
        text description
        text expected_impact
        IdeaStatus status
        uuid submitter_id FK
        uuid department_id FK
        uuid merged_into_id FK
        int current_version
        numeric latest_overall_score
    }
    IDEA_VERSIONS {
        uuid id PK
        uuid idea_id FK
        int version_number
        text title
        text description
    }
    IDEA_TAGS {
        uuid idea_id PK,FK
        text tag PK
    }
    IDEA_STATUS_HISTORY {
        uuid id PK
        uuid idea_id FK
        IdeaStatus from_status
        IdeaStatus to_status
        uuid changed_by FK
        text reason
    }
    IDEA_CONTRIBUTORS {
        uuid idea_id PK,FK
        uuid user_id PK,FK
        ContributionType contribution_type PK
    }
    IDEA_LINKS {
        uuid id PK
        uuid source_idea_id FK
        uuid target_idea_id FK
        LinkType link_type
        uuid similarity_id FK
    }
    AI_JOBS {
        uuid id PK
        uuid idea_id FK
        AiJobType job_type
        AiJobStatus status
        jsonb steps
    }
    IDEA_EVALUATIONS {
        uuid id PK
        uuid idea_id FK
        uuid ai_job_id FK
        numeric overall_score
        Confidence confidence
        ClarityStatus clarity_status
        AiMethod method
        uuid evaluation_run_id FK
        ReportStatus report_status
        numeric score_low
        numeric score_high
        boolean is_current
    }
    EVALUATION_CRITERION_SCORES {
        uuid id PK
        uuid evaluation_id FK
        text criterion_code
        smallint rating
        numeric weight
        text rationale
    }
    IDEA_EMBEDDINGS {
        uuid id PK
        uuid idea_id FK
        text model
        vector embedding
        text content_hash
    }
    IDEA_SIMILARITIES {
        uuid id PK
        uuid idea_a_id FK
        uuid idea_b_id FK
        numeric cosine_similarity
        SimilarityRelationship relationship
        SimilarityAction recommended_action
        SimilarityStatus status
    }
    IDEA_SUGGESTIONS {
        uuid id PK
        uuid idea_id FK
        uuid ai_job_id FK
        SuggestionCategory category
        SuggestionStatus status
        text body
    }
```

### 3.3 Multi-agent configuration and execution

```mermaid
erDiagram
    AI_PROVIDERS ||--o{ AI_MODELS : offers
    AI_AGENTS ||--|{ AI_AGENT_VERSIONS : "versioned as"
    AI_MODELS ||--o{ AI_AGENT_VERSIONS : "primary model of"
    AI_AGENT_VERSIONS ||--|{ AI_AGENT_EVALUATION_CRITERIA : scores
    EVALUATION_CRITERIA ||--o{ AI_AGENT_EVALUATION_CRITERIA : "assessed by"
    AI_AGENTS |o--o{ EVALUATION_CRITERIA : "coverage agent for"
    AI_AGENTS ||--o{ AI_AGENT_CATEGORIES : "mapped to"
    IDEA_CATEGORIES ||--o{ AI_AGENT_CATEGORIES : maps
    IDEA_CATEGORIES ||--o{ IDEA_CATEGORY_ASSIGNMENTS : "assigned via"
    IDEAS ||--o{ IDEA_CATEGORY_ASSIGNMENTS : classified
    IDEAS ||--o{ AI_EVALUATION_RUNS : evaluated
    AI_JOBS |o--o{ AI_EVALUATION_RUNS : "includes"
    AI_EVALUATION_RUNS ||--|{ AI_EVALUATION_RUN_AGENTS : plans
    AI_AGENT_VERSIONS ||--o{ AI_EVALUATION_RUN_AGENTS : "pinned in"
    AI_EVALUATION_RUN_AGENTS ||--o{ AI_AGENT_EXECUTIONS : attempts
    AI_AGENT_VERSIONS ||--o{ AI_AGENT_EXECUTIONS : "tested via"
    AI_MODELS ||--o{ AI_AGENT_EXECUTIONS : "served by"
    AI_EVALUATION_RUN_AGENTS ||--o| AI_AGENT_RESULTS : yields
    AI_AGENT_EXECUTIONS ||--o| AI_AGENT_RESULTS : "accepted from"
    AI_EVALUATION_RUNS ||--o{ IDEA_EVALUATIONS : "aggregated into"
    AI_MODELS ||--o{ AI_MODEL_USAGE_LOGS : logs
    AI_AGENT_EXECUTIONS |o--o{ AI_MODEL_USAGE_LOGS : "billed as"

    AI_PROVIDERS {
        uuid id PK
        text key UK
        ProviderAdapterType adapter_type
        CredentialSource credential_source
        text credential_env_var
        boolean is_enabled
    }
    AI_MODELS {
        uuid id PK
        uuid provider_id FK
        text model_key
        jsonb capabilities
        jsonb pricing
        ModelStatus status
        ModelAvailability availability
    }
    AI_AGENTS {
        uuid id PK
        text slug UK
        AgentKind kind
        AgentStatus status
        boolean is_baseline
        smallint priority
        uuid current_version_id FK
    }
    AI_AGENT_VERSIONS {
        uuid id PK
        uuid agent_id FK
        int version_number
        AgentVersionStatus status
        text system_instructions
        text output_schema_key
        uuid primary_model_id FK
        uuid_array fallback_model_ids
        jsonb model_params
    }
    AI_AGENT_EVALUATION_CRITERIA {
        uuid agent_version_id PK,FK
        text criterion_code PK,FK
        CriterionRole role
    }
    IDEA_CATEGORIES {
        uuid id PK
        text code UK
        SelectionMode selection_mode
        text_array mandatory_criteria
        boolean is_active
    }
    AI_AGENT_CATEGORIES {
        uuid category_id PK,FK
        uuid agent_id PK,FK
        CategoryAgentRole role
    }
    IDEA_CATEGORY_ASSIGNMENTS {
        uuid id PK
        uuid idea_id FK
        uuid category_id FK
        CategoryAssignmentSource source
        numeric confidence
        boolean is_active
    }
    AI_EVALUATION_RUNS {
        uuid id PK
        uuid idea_id FK
        uuid ai_job_id FK
        SelectionMode mode
        EvaluationRunStatus status
        ClassificationStatus classification_status
    }
    AI_EVALUATION_RUN_AGENTS {
        uuid id PK
        uuid run_id FK
        uuid agent_version_id FK
        jsonb selection_reasons
        RunAgentStatus status
    }
    AI_AGENT_EXECUTIONS {
        uuid id PK
        uuid run_agent_id FK
        uuid agent_version_id FK
        uuid model_id FK
        int attempt_number
        ExecutionOutcome outcome
    }
    AI_AGENT_RESULTS {
        uuid id PK
        uuid run_agent_id FK,UK
        uuid execution_id FK,UK
        jsonb criterion_assessments
        AdvisoryRecommendation advisory_recommendation
    }
    AI_MODEL_USAGE_LOGS {
        uuid id PK
        uuid model_id FK
        UsagePurpose purpose
        int input_tokens
        int output_tokens
        numeric estimated_cost
        int latency_ms
    }
```

`uuid_array` / `text_array` stand for PostgreSQL `uuid[]` / `text[]` (Mermaid attribute types cannot contain brackets).

### 3.4 Review, decision, implementation and impact

```mermaid
erDiagram
    IDEAS ||--o{ IDEA_REVIEWS : reviewed
    USERS ||--o{ IDEA_REVIEWS : performs
    IDEAS ||--o{ IDEA_APPROVALS : decided
    USERS ||--o{ IDEA_APPROVALS : records
    IDEAS ||--o{ IDEA_COMMENTS : discussed
    IDEA_COMMENTS |o--o{ IDEA_COMMENTS : "reply to"
    USERS ||--o{ IDEA_COMMENTS : writes
    IDEAS ||--o| IMPLEMENTATION_PROJECTS : "implemented by"
    USERS ||--o{ IMPLEMENTATION_PROJECTS : owns
    IMPLEMENTATION_PROJECTS ||--o{ IMPLEMENTATION_MILESTONES : has
    IMPLEMENTATION_PROJECTS ||--o{ IMPLEMENTATION_UPDATES : logs
    IMPLEMENTATION_PROJECTS ||--o{ IMPACT_METRICS : targets
    IMPACT_METRICS ||--o{ IMPACT_MEASUREMENTS : "measured by"

    IDEA_REVIEWS {
        uuid id PK
        uuid idea_id FK
        uuid reviewer_id FK
        ReviewStage stage
        ReviewStatus status
        Recommendation recommendation
        timestamptz due_at
    }
    IDEA_APPROVALS {
        uuid id PK
        uuid idea_id FK
        Decision decision
        text rationale
        uuid decided_by FK
    }
    IDEA_COMMENTS {
        uuid id PK
        uuid idea_id FK
        uuid parent_id FK
        uuid author_id FK
        CommentType comment_type
        text body
    }
    IMPLEMENTATION_PROJECTS {
        uuid id PK
        uuid idea_id FK,UK
        uuid owner_id FK
        ProjectStatus status
        ProjectHealth health
        date target_end_date
    }
    IMPLEMENTATION_MILESTONES {
        uuid id PK
        uuid project_id FK
        text title
        MilestoneStatus status
        date due_date
    }
    IMPLEMENTATION_UPDATES {
        uuid id PK
        uuid project_id FK
        uuid author_id FK
        UpdateType update_type
    }
    IMPACT_METRICS {
        uuid id PK
        uuid project_id FK
        MetricType metric_type
        numeric baseline_value
        numeric planned_value
        MetricAggregation aggregation
        boolean is_demo_data
    }
    IMPACT_MEASUREMENTS {
        uuid id PK
        uuid metric_id FK
        date measured_on
        numeric actual_value
        boolean is_demo_data
    }
```

## 4. Table definitions

`NN` = NOT NULL. Defaults shown where meaningful.

### 4.1 Identity and access

**users**
| Column | Type | Constraints |
|---|---|---|
| id | uuid | PK |
| email | citext | NN, UNIQUE |
| password_hash | text | NN (argon2id) |
| full_name | text | NN, 2–120 chars |
| job_title | text | |
| department_id | uuid | FK → departments.id, NN |
| avatar_url | text | |
| is_active | boolean | NN, default true |
| last_login_at | timestamptz | |
| failed_login_count | int | NN, default 0 (lockout after 5) |
| locked_until | timestamptz | |
| created_at, updated_at | timestamptz | NN |

**roles** — id PK; code text UNIQUE NN; name NN; description; is_system boolean NN default true (system roles cannot be deleted).

**permissions** — id PK; code text UNIQUE NN (format `module:action`, e.g. `ideas:create`, `reviews:perform`, `decisions:make`, `implementation:manage`, `admin:users`); module text NN; description.

**role_permissions** — (role_id FK, permission_id FK) composite PK; both ON DELETE CASCADE.

**user_roles** — (user_id FK, role_id FK) composite PK; assigned_by FK → users; assigned_at NN. Every user has at least `EMPLOYEE` (enforced in UsersService).

**refresh_tokens** — id PK; user_id FK NN ON DELETE CASCADE; token_hash text UNIQUE NN (SHA-256 of opaque token); family_id uuid NN (rotation family — reuse of a revoked token revokes the whole family); expires_at NN; revoked_at; replaced_by_id FK self; user_agent; ip; created_at.

**password_reset_tokens** — id PK; user_id FK NN; token_hash UNIQUE NN; expires_at NN (30 min); used_at; created_at.

### 4.2 Organisation and configuration

**departments** — id PK; code text UNIQUE NN (`QA`, `DEV`, `DEVOPS`, `DBA`, `PMO`, `ADMIN`, `FIN`, `HR`); name UNIQUE NN; description; head_user_id FK → users NULL; is_active NN default true; timestamps.

**evaluation_criteria**
| Column | Type | Constraints |
|---|---|---|
| id | uuid | PK |
| code | text | UNIQUE NN (`FEASIBILITY`, `BUSINESS_IMPACT`, `COST_EFFORT`, `STRATEGIC_ALIGNMENT`, `TECHNICAL_COMPLEXITY`, `RISK_LEVEL`) |
| name | text | NN |
| description | text | NN — shown to users and inserted into the prompt |
| rubric | jsonb | NN — anchors for ratings 1–5 |
| weight | numeric(5,2) | NN, CHECK 0–100 |
| is_active | boolean | NN default true |
| higher_is_better | boolean | NN default true |
| coverage_agent_id | uuid | FK → ai_agents NULL — agent added by the selection engine when no selected agent covers this criterion as PRIMARY |
| display_order | smallint | NN |
| updated_by | uuid | FK → users |

Rule: active weights of weighted criteria must total 100 — enforced in `AdminConfigService` inside a transaction (cross-row constraint). Seeded criteria: Business impact 30, Feasibility 20, Cost/effort 15, Strategic alignment 15 (`higher_is_better = true`; `COST_EFFORT` 5 = low cost and effort), Technical complexity 10 and Risk level 10 (`higher_is_better = false`, inverted in the score). Rubrics separate feasibility, complexity and cost to limit double-counting ([ai-orchestration-architecture.md §6.1](ai-orchestration-architecture.md)). A weighted criterion must have a `coverage_agent_id`.

**strategic_themes** — id PK; name UNIQUE NN; description NN (fed to the alignment rubric); is_active; display_order. Seed: Engineering productivity, Cloud cost optimisation, Data privacy & compliance, Client delivery excellence, Employee experience.

**system_settings** — key text PK; value jsonb NN; description; updated_by FK; updated_at. Keys: `duplicate.potential_duplicate_threshold` (0.85), `duplicate.related_threshold` (0.45, provisional — Phase 2 calibration), `duplicate.lexical_related_threshold` (0.20, Phase 2, ADR-030), `duplicate.max_candidates` (5), `review.required_reviewers` (1), `review.sla_days` (5), `review.auto_assign` (true), `workflow.max_revisions` (3), `park.default_revisit_days` (90), `currency` ("INR"), and for multi-agent evaluation: `classification.include_threshold` (0.55), `classification.max_categories` (3), `classification.llm_weight` (0.6), `selection.max_agents` (6), `selection.max_agents_manual` (10), `selection.hybrid_autostart_hours` (24), `orchestrator.concurrency` (4), `orchestrator.run_timeout_ms` (120000), `aggregation.supporting_authority` (0.5), `aggregation.ungrounded_factor` (0.6), and from the 2026-12-08 decisions: `ideas.employee_visibility` (`"OWN"`; also `DEPARTMENT` / `ALL`), `ideas.restricted_preview_show_title` (true), `review.blind` (true), `rerun.max_per_reviewer_per_idea_per_day` (3). `selection.max_agents` is validated to 1–12 and `selection.max_agents_manual` to 1–15. Duplicate thresholds were reviewed in Phase 2 ([sample-data-analysis.md §4](../02-information-gathering/sample-data-analysis.md)); the embedding thresholds are confirmed with real embeddings at the start of Phase 4.

### 4.3 Ideas

**ideas**
| Column | Type | Constraints |
|---|---|---|
| id | uuid | PK |
| reference_code | text | UNIQUE NN |
| title | text | NN, 5–150 chars (sample IDEA-008 "App Idea" passes length but is caught by the clarity gate) |
| description | text | NN, 20–5000 chars |
| problem_statement | text | ≤ 2000 |
| proposed_solution | text | ≤ 3000 |
| expected_impact | text | NN for submission (nullable while `DRAFT`) |
| target_users | text | ≤ 500 |
| estimated_effort | text | `S`/`M`/`L`/`XL`, submitter's own estimate, optional |
| department_id | uuid | FK NN |
| submitter_id | uuid | FK → users NN |
| status | IdeaStatus | NN default `DRAFT` |
| source | IdeaSource | NN default `USER` |
| current_version | int | NN default 1 |
| revision_count | int | NN default 0, CHECK ≥ 0 |
| merged_into_id | uuid | FK → ideas.id NULL; CHECK `merged_into_id <> id`; CHECK `(status = 'MERGED') = (merged_into_id IS NOT NULL)` |
| latest_overall_score | numeric(5,2) | denormalised from current evaluation, for list sorting |
| needs_clarification | boolean | NN default false (denormalised) |
| suggested_category_ids | uuid[] | NN default `{}` — submitter's optional category hints (a classification signal only) |
| row_version | int | NN default 0 — optimistic locking |
| submitted_at, decided_at | timestamptz | |
| created_at, updated_at | timestamptz | NN |

**idea_versions** — id PK; idea_id FK NN CASCADE; version_number int NN; title, description, problem_statement, proposed_solution, expected_impact, target_users (snapshot); change_summary text; applied_suggestion_ids uuid[]; created_by FK NN; created_at. UNIQUE(idea_id, version_number). A version row is written at each submission/resubmission, so evaluations always refer to an immutable snapshot.

**idea_tags** — (idea_id FK CASCADE, tag text 1–40 chars, lowercase) composite PK.

**idea_status_history** — id PK; idea_id FK NN CASCADE; from_status IdeaStatus NULL (null for creation); to_status NN; changed_by FK → users NULL (null = system, e.g. AI pipeline completion); reason text (required for decisions, revision requests, withdrawals); metadata jsonb (e.g. `{ approvalId }`); created_at NN.

**idea_contributors** — (idea_id, user_id, contribution_type) composite PK; source_idea_id FK → ideas NULL (for `MERGED_FROM`); added_at.

**idea_links** — id PK; source_idea_id FK NN; target_idea_id FK NN; link_type LinkType NN; similarity_id FK → idea_similarities NULL; note text; created_by FK NN; created_at. UNIQUE(source_idea_id, target_idea_id, link_type); CHECK source ≠ target.

### 4.4 AI results

**ai_jobs** — id PK; idea_id FK NN; idea_version_number int NN; job_type NN; status NN default `PENDING`; steps jsonb NN default `[]` (per step: `{ name, status, method, latencyMs, error? }`; steps are `EMBEDDING`, `CLASSIFICATION`, `DUPLICATES`, `EVALUATION` (detail lives in `ai_evaluation_runs`), `SUGGESTIONS`, `FINALISE`); attempts smallint NN default 0; error_code; error_message; triggered_by FK → users NULL; started_at; finished_at; created_at. Index (status) for boot-time recovery; index (idea_id, created_at DESC).

**idea_evaluations**
| Column | Type | Constraints |
|---|---|---|
| id | uuid | PK |
| idea_id | uuid | FK NN |
| idea_version_number | int | NN |
| ai_job_id | uuid | FK → ai_jobs NULL (null for runs started outside the pipeline) |
| evaluation_run_id | uuid | FK → ai_evaluation_runs NULL (NULL only for `HEURISTIC_FALLBACK` produced without any run) |
| aggregation_sequence | smallint | NN default 1 — incremented when a run is re-aggregated after an agent retry; UNIQUE(evaluation_run_id, aggregation_sequence) |
| report_status | ReportStatus | NN |
| overall_score | numeric(5,2) | NULL only when `report_status = INSUFFICIENT`; CHECK 0–100 — **computed by the aggregation engine**, never taken from an LLM |
| score_low, score_high | numeric(5,2) | uncertainty range; CHECK score_low ≤ overall_score ≤ score_high |
| agent_completion | numeric(4,3) | NN — succeeded ÷ planned agents |
| criterion_coverage | numeric(4,3) | NN — covered weight ÷ total weight |
| missing | jsonb | NN default `[]` — `{ agentSlug?, criterionCode?, reason }[]` |
| conflicts | jsonb | NN default `[]` — `{ type, criterionCode?, riskDomain?, agents[], detail }[]` |
| calculation | jsonb | NN — per-criterion contributors, consolidated rating, weight, points (the explanation table) |
| effort_estimate | jsonb | envelope `{ personWeeksMin, personWeeksMax, costBand, sourceAgents[] }` |
| advisory_summary | jsonb | NN default `{}` — count per AdvisoryRecommendation |
| reduced_scope | boolean | NN default false — a mandatory agent or criterion was removed with acknowledgement |
| recommendations | jsonb | NN default `[]` — merged agent recommendations `{ title, detail, priority, sourceAgents[] }` |
| confidence | Confidence | NN |
| clarity_status | ClarityStatus | NN |
| clarification_questions | jsonb | NN default `[]` |
| summary | text | NN, ≤ 600 chars |
| strengths | jsonb | NN (string[]) |
| weaknesses | jsonb | NN (string[]) |
| risks | jsonb | NN (merged risk register `{ risk, domain, severity, likelihood, mitigation, sourceAgents[] }[]`) |
| aligned_theme_ids | uuid[] | NN default `{}` |
| weights_snapshot | jsonb | NN — criterion weights used, so old scores stay reproducible after config changes |
| method | AiMethod | NN (`MULTI_AGENT` or `HEURISTIC_FALLBACK`) |
| synthesis_agent_version_id, synthesis_model_id | uuid | FKs NULL — the synthesis agent that wrote the narrative (NULL when template synthesis was used) |
| is_current | boolean | NN default true |
| created_at | timestamptz | NN |

Partial UNIQUE index `(idea_id) WHERE is_current` — exactly one current evaluation per idea. Individual agent outputs are **not** copied here; they stay in `ai_agent_results` and are joined through the run (no duplication).

**evaluation_criterion_scores** — the consolidated value per criterion. id PK; evaluation_id FK NN CASCADE; criterion_code text NN FK → evaluation_criteria.code; is_covered boolean NN; rating numeric(2,1) NULL when not covered, CHECK 1–5 (one decimal, because consolidated across agents); score numeric(5,2) NULL when not covered (= (rating − 1) × 25); weight numeric(5,2) NN (snapshot); rationale text NN (digest of contributor rationales; ≤ 800); evidence jsonb NN; assumptions jsonb NN default `[]`; contributor_count smallint NN; spread numeric(2,1); has_conflict boolean NN default false; specialist_covered boolean NN (≥ 1 PRIMARY contributor). UNIQUE(evaluation_id, criterion_code).

**idea_embeddings** — id PK; idea_id FK NN CASCADE; idea_version_number NN; provider NN; model NN (text: embeddings are environment-configured, not part of the agent/model registry — see agent-model-management §4.1); dimensions smallint NN; embedding `vector` NN (dimension-less column so models can change; queries always filter by `model`); content_hash text NN (SHA-256 of embedded text — skip re-embedding unchanged content); created_at. UNIQUE(idea_id, model) — replaced on new version.

**idea_similarities** — one row per unordered pair.
| Column | Type | Constraints |
|---|---|---|
| id | uuid | PK |
| idea_a_id, idea_b_id | uuid | FK NN; CHECK `idea_a_id < idea_b_id` (canonical order) |
| cosine_similarity | numeric(5,4) | NN, CHECK 0–1 |
| lexical_overlap | numeric(5,4) | Jaccard over key terms; supporting signal |
| relationship | SimilarityRelationship | NN |
| overlap_summary | text | NN |
| shared_concepts | jsonb | NN (string[]) |
| differences | jsonb | NN (`{ aspect, ideaA, ideaB }[]`) |
| recommended_action | SimilarityAction | NN |
| recommendation_rationale | text | NN |
| method | AiMethod | NN |
| agent_version_id, model_id | uuid | FKs NULL for fallback (`duplicate-adjudicator` system agent) |
| status | SimilarityStatus | NN default `OPEN` |
| resolved_by | uuid | FK → users |
| resolved_at | timestamptz | |
| created_at, updated_at | timestamptz | NN |

UNIQUE(idea_a_id, idea_b_id). Only pairs at or above the related threshold are stored.

**idea_suggestions** — id PK; idea_id FK NN; ai_job_id FK; idea_version_number NN; category NN; title text NN (≤ 120); body text NN (≤ 1500); details jsonb (category-specific, e.g. success metric `{ name, unit, baseline, target, measurementMethod }`); priority NN; status NN default `PROPOSED`; responded_by FK; responded_at; applied_in_version int; source_agent_slugs text[] NN default `{}` (evaluator agents whose recommendations this suggestion consolidates); method NN; agent_version_id, model_id FKs NULL for template fallback (`improvement-synthesizer` system agent); created_at. Index (idea_id, status).

### 4.5 Review and decisions

**idea_reviews**
| Column | Type | Constraints |
|---|---|---|
| id | uuid | PK |
| idea_id | uuid | FK NN |
| idea_version_number | int | NN |
| reviewer_id | uuid | FK → users NN |
| stage | ReviewStage | NN |
| status | ReviewStatus | NN default `ASSIGNED` |
| assigned_by | uuid | FK → users NULL (null = auto-assignment) |
| assigned_at | timestamptz | NN |
| due_at | timestamptz | NN (assigned_at + `review.sla_days`) |
| recommendation | Recommendation | NULL until submitted; CHECK `status <> 'SUBMITTED' OR recommendation IS NOT NULL` |
| criterion_ratings | jsonb | optional human ratings per criterion `{ code, rating, comment }[]` — lets the UI show human vs. AI agreement |
| feedback | text | ≤ 5000; NN when submitted |
| revision_requests | jsonb | NN default `[]` — specific asks when recommending `NEEDS_REVISION` |
| committee_note | text | visible to committee only |
| submitted_at | timestamptz | |
| created_at, updated_at | timestamptz | NN |

UNIQUE(idea_id, reviewer_id, stage, idea_version_number). CHECK: reviewer is not the submitter — enforced in service (needs a join), plus an index to support it.

**idea_approvals** — the committee's recorded decision.
| Column | Type | Constraints |
|---|---|---|
| id | uuid | PK |
| idea_id | uuid | FK NN |
| idea_version_number | int | NN |
| decision | Decision | NN |
| rationale | text | NN, ≥ 20 chars |
| conditions | text | conditions attached to an approval |
| vote_summary | jsonb | `{ for, against, abstain }` — optional |
| revisit_on | date | required when `PARKED` |
| implementation_owner_id | uuid | FK → users; required when `APPROVED` (can be set in the same action or right after) |
| decided_by | uuid | FK NN — committee member recording the decision |
| decided_at | timestamptz | NN |

**idea_comments** — id PK; idea_id FK NN; parent_id FK self NULL (one level of nesting: replies cannot have replies — enforced in service); author_id FK NN; body text NN 1–5000 (Markdown, sanitised on render); comment_type NN default `GENERAL`; visibility NN default `PUBLIC`; mentions uuid[] NN default `{}`; is_edited NN default false; deleted_at; timestamps. Index (idea_id, created_at).

### 4.6 Implementation and impact

**implementation_projects** — id PK; idea_id FK UNIQUE NN; owner_id FK NN; title NN; objective text; status NN default `PLANNED`; health NN default `ON_TRACK`; start_date; target_end_date; actual_end_date; budget_planned numeric(14,2); budget_actual numeric(14,2); progress_pct numeric(5,2) NN default 0 (cached; recomputed from milestone weights on every milestone change, in the same transaction); created_by FK; timestamps. CHECK target_end_date ≥ start_date.

**implementation_milestones** — id PK; project_id FK NN CASCADE; title NN; description; owner_id FK NULL; due_date; status NN default `NOT_STARTED`; weight smallint NN default 1 CHECK 1–10; display_order NN; completed_at; timestamps.

**implementation_updates** — id PK; project_id FK NN CASCADE; author_id FK NN; update_type NN; body text NN; health_snapshot ProjectHealth; progress_snapshot numeric(5,2); created_at. Append-only.

**impact_metrics** — id PK; project_id FK NN CASCADE; name NN; metric_type NN; unit text NN (`hours/month`, `INR/month`, `%`, `incidents/quarter`); direction NN; aggregation NN; baseline_value numeric; planned_value numeric NN; target_date date; measurement_method text NN; source NN default `MANUAL`; source_suggestion_id FK → idea_suggestions NULL; is_demo_data NN default false; created_by FK NN; timestamps.

**impact_measurements** — id PK; metric_id FK NN CASCADE; measured_on date NN; actual_value numeric NN; notes; evidence_url text; is_demo_data NN default false; recorded_by FK NN; created_at. UNIQUE(metric_id, measured_on).

Realised value: `SUM` metrics → sum of measurements; `LATEST` metrics → most recent measurement. Attainment % = realised ÷ planned (direction-aware, relative to baseline). Computed in `ImpactService`, never stored, so it is always consistent with the raw data.

### 4.7 Notifications and audit

**notifications** — id PK; user_id FK NN CASCADE; type NotificationType NN; title NN; body; entity_type text; entity_id uuid; link_path text; read_at; email_logged boolean NN default false; created_at. Index (user_id, read_at, created_at DESC).

**audit_logs** — id bigserial PK; actor_id FK NULL; action text NN (`idea.status_changed`, `user.role_assigned`…); entity_type NN; entity_id text NN; before jsonb; after jsonb (secrets/hashes stripped); request_id; ip; user_agent; created_at NN. Index (entity_type, entity_id, created_at). Append-only (no update/delete permission for the app role in production; enforced by convention in the demo).

### 4.8 AI providers and models (Model Management)

**ai_providers** — id PK; key text UNIQUE NN (`anthropic-main`, `openai-compatible-local`, `fake`); display_name NN; adapter_type ProviderAdapterType NN; base_url text (validated URL; https required unless host is localhost); credential_source CredentialSource NN default `ENV`; credential_env_var text (required when `ENV`; pattern `^[A-Z][A-Z0-9_]{2,63}$`); credential_ciphertext bytea, credential_iv bytea, credential_tag bytea (only when `ENCRYPTED_DB`; never selected by default queries); credential_updated_at; rate_limit_rpm int CHECK > 0; is_enabled NN default true; created_by, updated_by FK; timestamps. CHECK `(credential_source = 'ENV') = (credential_env_var IS NOT NULL)`.

**ai_models** — id PK; provider_id FK NN; model_key text NN; display_name NN; capabilities jsonb NN (schema in agent-model-management §4.3, validated by Zod on write); default_params jsonb NN default `{}`; pricing jsonb (`{ inputPerMillion, outputPerMillion, currency, asOf }`); status ModelStatus NN default `ENABLED`; availability ModelAvailability NN default `UNKNOWN`; last_checked_at; created_by, updated_by; timestamps. UNIQUE(provider_id, model_key). Never hard-deleted once referenced (FK `ON DELETE RESTRICT` from versions, executions, usage logs).

### 4.9 Agents and categories (Agent and Category Management)

**ai_agents** — id PK; slug text UNIQUE NN (immutable, `^[a-z][a-z0-9-]{2,60}$`); name NN; description; kind AgentKind NN; status AgentStatus NN default `DRAFT`; is_baseline boolean NN default false; priority smallint NN default 50 CHECK 1–100; current_version_id FK → ai_agent_versions NULL (deferrable; set on first publish); created_by, updated_by; archived_at; timestamps.

**ai_agent_versions** — immutable once `PUBLISHED`.
| Column | Type | Constraints |
|---|---|---|
| id | uuid | PK |
| agent_id | uuid | FK NN |
| version_number | int | NN; UNIQUE(agent_id, version_number) |
| status | AgentVersionStatus | NN default `DRAFT`; partial UNIQUE `(agent_id) WHERE status = 'DRAFT'` (one draft per agent) |
| responsibilities | text | NN |
| system_instructions | text | NN |
| context_sources | text[] | NN |
| output_schema_key | text | NN (registered in code) |
| custom_findings_fields | jsonb | NN default `[]` |
| primary_model_id | uuid | FK → ai_models NN |
| fallback_model_ids | uuid[] | NN default `{}`, max 3, must not contain primary (validated in service; array FKs are not enforceable in SQL, so the service also blocks hard-deleting referenced models) |
| model_params | jsonb | NN default `{}` |
| timeout_ms | int | NN CHECK 5000–120000 |
| max_retries | smallint | NN CHECK 0–3 |
| change_note | text | NN to publish |
| config_hash | text | NN — SHA-256 of all fields above; lets the UI show "identical to v2" and prevents publishing a no-op version |
| created_by | uuid | FK NN |
| published_by | uuid | FK |
| published_at | timestamptz | |
| created_at | timestamptz | NN |

Immutability is enforced in `AgentVersionService` and additionally by a trigger that rejects `UPDATE` on rows whose status is `PUBLISHED` or `SUPERSEDED`, except the single status change `PUBLISHED → SUPERSEDED`.

**ai_agent_evaluation_criteria** — the criteria a *version* scores. (agent_version_id FK CASCADE, criterion_code FK → evaluation_criteria.code) composite PK; role CriterionRole NN. Keyed by version (not agent), so history stays reproducible without copying rows.

**idea_categories** — the category catalogue. id PK; code text UNIQUE NN (`DEVELOPMENT`, `INFRASTRUCTURE`, `DATABASE`, `SECURITY_COMPLIANCE`, `HR`, `FINANCE`, `MARKETING`, `ADMINISTRATION`); name UNIQUE NN; description NN; keywords text[] NN default `{}`; department_priors jsonb NN default `{}`; default_for_department_ids uuid[] NN default `{}`; selection_mode SelectionMode NN default `AUTOMATIC` (CHECK ≠ `MANUAL`: manual is a per-run choice, not a category setting); mandatory_criteria text[] NN default `{}`; is_active NN default true; display_order NN; created_by, updated_by; timestamps.

**ai_agent_categories** — current category → agent mapping. (category_id FK CASCADE, agent_id FK) composite PK; role CategoryAgentRole NN; created_by; created_at. Not versioned: mappings only influence *selection*, and each run stores the reasons it used (`ai_evaluation_run_agents.selection_reasons`). Mapping changes are audit-logged.

**idea_category_assignments** — classification results and manual corrections (append-only apart from `is_active`).
| Column | Type | Constraints |
|---|---|---|
| id | uuid | PK |
| idea_id | uuid | FK NN |
| category_id | uuid | FK NN |
| idea_version_number | int | NN |
| source | CategoryAssignmentSource | NN |
| is_primary | boolean | NN default false |
| confidence | numeric(4,3) | NULL for `MANUAL`; CHECK 0–1 |
| signal_score, llm_confidence | numeric(4,3) | components, for explanation |
| rationale | text | NN for `AI` (≤ 500); reason NN for `MANUAL` |
| method | AiMethod | `LLM` or `SIGNALS_ONLY` for AI rows |
| evaluation_run_id | uuid | FK NULL — the run whose classification produced it |
| agent_version_id, model_id | uuid | FKs NULL (`category-classifier` system agent) |
| assigned_by | uuid | FK → users NULL (NULL for AI) |
| is_active | boolean | NN default true |
| deactivated_at, deactivated_by | | set when superseded |
| created_at | timestamptz | NN |

Partial UNIQUE `(idea_id, category_id) WHERE is_active`; partial UNIQUE `(idea_id) WHERE is_active AND is_primary`.

### 4.10 Evaluation runs, executions and usage (Orchestration)

**ai_evaluation_runs**
| Column | Type | Constraints |
|---|---|---|
| id | uuid | PK |
| idea_id | uuid | FK NN |
| idea_version_number | int | NN |
| ai_job_id | uuid | FK NULL (NULL for runs started from the API outside the pipeline) |
| trigger | RunTrigger | NN |
| mode | SelectionMode | NN |
| mode_upgraded_reason | text | e.g. "classification uncertain" when AUTOMATIC → HYBRID |
| status | EvaluationRunStatus | NN default `PLANNED`; partial UNIQUE `(idea_id) WHERE status IN ('PLANNED','AWAITING_SELECTION','RUNNING','AGGREGATING')` — one active run per idea |
| classification_status | ClassificationStatus | NN |
| excluded_agents | jsonb | NN default `[]` — `{ agentId, reason }[]` (capacity limit, no available model, removed by user) |
| coverage_gaps_acknowledged | boolean | NN default false |
| rerun_reason_code | RerunReasonCode | NN when trigger = `MANUAL_RERUN` |
| override_reason | text | NN when trigger = `MANUAL_RERUN`, mode ≠ AUTOMATIC or gaps acknowledged (20–500 chars) |
| estimate | jsonb | `{ llmCalls, estimatedCost, currency }` |
| requested_by | uuid | FK → users NULL (NULL = system) |
| started_by | uuid | FK NULL |
| autostart_at | timestamptz | for HYBRID runs |
| started_at, finished_at | timestamptz | |
| error_code, error_message | text | run-level failure only |
| created_at, updated_at | timestamptz | NN |

Index (idea_id, created_at DESC); index (status, autostart_at) for the hybrid auto-start job.

**ai_evaluation_run_agents** — the execution plan entries.
| Column | Type | Constraints |
|---|---|---|
| id | uuid | PK |
| run_id | uuid | FK NN CASCADE |
| agent_id | uuid | FK NN |
| agent_version_id | uuid | FK NN — **pinned** at plan time |
| selection_reasons | jsonb | NN — `{ type: CATEGORY\|BASELINE\|COVERAGE\|MANUAL, categoryCode?, role?, criterionCode?, addedBy? }[]` |
| is_mandatory | boolean | NN — MANDATORY mapping or coverage agent |
| planned_model_chain | uuid[] | NN — primary + fallbacks resolved at plan time (enabled ones only) |
| execution_order | smallint | NN |
| status | RunAgentStatus | NN default `PENDING` |
| final_model_id | uuid | FK — model of the accepted attempt |
| used_fallback | boolean | NN default false |
| attempt_count | smallint | NN default 0 |
| started_at, finished_at | timestamptz | |
| last_error_code | text | |

UNIQUE(run_id, agent_id) — **de-duplication guarantee**: an agent appears at most once per run, however many categories selected it.

**ai_agent_executions** — one row per attempt (including retries, fallback models and admin tests).
| Column | Type | Constraints |
|---|---|---|
| id | uuid | PK |
| purpose | ExecutionPurpose | NN |
| run_agent_id | uuid | FK NULL — NN when purpose = `EVALUATION` |
| agent_version_id | uuid | FK NN |
| model_id | uuid | FK NN |
| attempt_number | smallint | NN; UNIQUE(run_agent_id, attempt_number) |
| triggered_by | uuid | FK → users NULL (manual retry or test) |
| outcome | ExecutionOutcome | NULL while running |
| validation_errors | jsonb | for `INVALID_OUTPUT` |
| repair_attempted | boolean | NN default false |
| error_code, error_message | text | sanitised; never contains credentials |
| raw_output | jsonb | retained 30 days for debugging, then nulled by the cleanup job |
| test_input | jsonb | for TEST executions (sample idea id or ad-hoc text) |
| started_at | timestamptz | NN |
| finished_at | timestamptz | |

Index (agent_version_id, started_at DESC) for agent execution history; index (model_id, started_at).

**ai_agent_results** — the accepted, validated output of one plan entry (or of a successful test).
| Column | Type | Constraints |
|---|---|---|
| id | uuid | PK |
| run_agent_id | uuid | FK UNIQUE NULL (NULL for test results) |
| execution_id | uuid | FK UNIQUE NN |
| criterion_assessments | jsonb | NN — validated `{ code, rating, rationale, evidence[], assumptions[], ungrounded }[]` |
| information_sufficiency | text | NN |
| summary | text | NN |
| strengths, concerns, risks, recommendations, clarification_questions | jsonb | NN |
| effort_estimate | jsonb | |
| advisory_recommendation | AdvisoryRecommendation | NN |
| custom_findings | jsonb | |
| created_at | timestamptz | NN |

Kept as JSON documents because they are always read whole per agent, and consolidated per-criterion values (used for analytics) live in `evaluation_criterion_scores`.

**ai_model_usage_logs** — one row per provider call, for every AI purpose (also non-agent calls such as classification, synthesis, duplicate adjudication and suggestions, which are system agents).
| Column | Type | Constraints |
|---|---|---|
| id | uuid | PK |
| model_id | uuid | FK NN |
| provider_id | uuid | FK NN (denormalised for fast grouping; models never move providers) |
| purpose | UsagePurpose | NN |
| idea_id | uuid | FK NULL |
| agent_execution_id | uuid | FK NULL |
| input_tokens, output_tokens | int | NN default 0 |
| estimated_cost | numeric(12,6) | computed with the model's price at call time |
| price_snapshot | jsonb | the pricing used |
| latency_ms | int | NN |
| outcome | ExecutionOutcome | NN |
| error_code | text | |
| created_at | timestamptz | NN |

Index (model_id, created_at); index (purpose, created_at); index (created_at) for daily rollups.

## 5. Indexes (beyond PKs and UNIQUEs)

| Table | Index | Purpose |
|---|---|---|
| ideas | (status, updated_at DESC) | review queues, listings |
| ideas | (department_id, status) | department filters, analytics |
| ideas | (submitter_id, updated_at DESC) | "My ideas" |
| ideas | (latest_overall_score DESC NULLS LAST) | sort by score |
| ideas | GIN `to_tsvector('english', title ‖ ' ' ‖ description)` | keyword search |
| ideas | (submitted_at) | submission trend |
| idea_status_history | (idea_id, created_at) | timeline |
| idea_evaluations | partial UNIQUE (idea_id) WHERE is_current | current evaluation |
| idea_similarities | (idea_b_id) | reverse lookup (idea_a_id covered by UNIQUE) |
| idea_reviews | (reviewer_id, status, due_at) | reviewer queue, overdue reminders |
| idea_comments | (idea_id, created_at) | thread loading |
| implementation_projects | (owner_id, status) | owner dashboard |
| implementation_milestones | (project_id, display_order) | ordered milestones |
| impact_measurements | (metric_id, measured_on) | covered by UNIQUE |
| notifications | (user_id, read_at, created_at DESC) | unread badge |
| audit_logs | (entity_type, entity_id, created_at) | entity audit trail |
| idea_embeddings | none at demo scale; `HNSW (embedding vector_cosine_ops)` per model when > ~10k rows | ANN upgrade path |
| idea_category_assignments | (idea_id) WHERE is_active; (category_id) WHERE is_active | current categories; category analytics |
| ai_agent_categories | (agent_id) | "categories this agent serves" |
| ai_evaluation_runs | (idea_id, created_at DESC); (status, autostart_at) | run history; hybrid auto-start |
| ai_evaluation_run_agents | (run_id, execution_order); (agent_version_id) | plan display; version usage |
| ai_agent_executions | (agent_version_id, started_at DESC); (model_id, started_at) | execution history; model reliability |
| ai_model_usage_logs | (model_id, created_at); (purpose, created_at); (created_at) | usage, cost and failure dashboards |

## 6. Integrity rules enforced in the application layer

Cross-row or cross-table rules that a CHECK constraint cannot express:

1. Status transitions follow the state machine in [system-workflow.md](system-workflow.md); the update uses `WHERE id = $1 AND status = $expected` and writes `idea_status_history` in the same transaction.
2. Active evaluation criteria weights sum to 100.
3. A reviewer cannot review their own idea; a committee member who submitted the idea cannot record its decision.
4. Merging: the secondary idea → `MERGED` with `merged_into_id`; a `MERGED_INTO` link and `MERGED_FROM` contributor rows are created; open similarities between the pair → `MERGED`. All in one transaction. Ideas already `APPROVED` or later cannot be merged away.
5. `revision_count` ≤ `workflow.max_revisions`; beyond that, only the committee can decide (no further revision requests).
6. Implementation project can only be created for an `APPROVED` idea; creating it moves the idea to `IN_IMPLEMENTATION`.
7. `COMPLETED` requires every milestone to be `DONE` or `CANCELLED`.
8. Published agent versions are immutable; edits create a new draft version. Only one draft per agent.
9. An agent may become `ACTIVE` only if its current version has a successful `TEST` execution (or an audit-logged admin override).
10. Model assignment requires compatibility ([agent-model-management.md §5](agent-model-management.md)) and an enabled model/provider.
11. Every weighted criterion has an active coverage agent; the evaluation-criteria update is rejected otherwise.
12. One active evaluation run per idea; retries reuse the pinned agent version; each re-aggregation creates a new `idea_evaluations` row and moves `is_current`.
13. Provider credentials are never returned by any query used for API responses (separate repository method for adapter use only).

## 7. Seed data overview

Detailed in Phase 2 (`sample-data-analysis.md`). The seed creates: roles and permissions; 8 departments; fictional users for every role (at least two reviewers, three committee members, two implementation owners, one admin); evaluation criteria and strategic themes; the **8 sample ideas verbatim** (original `description` and `expected_impact` preserved, `source = SAMPLE_DATASET`); AI results generated by **running the actual pipeline** at seed time (LLM if a key is configured, else the labelled heuristic fallback) — never hand-written; the AI configuration (bootstrap provider/model from environment, a `FAKE` provider, 6 criteria, 8 categories with mappings, ≈19 evaluator agents and 4 system agents with published, tested v1 versions — specified in Phase 2); sample reviews, comments and decisions spread across lifecycle stages; implementation projects for approved ideas; impact metrics and measurements flagged `is_demo_data = true`.

## 8. Migration strategy

1. `0001_init` — `CREATE EXTENSION IF NOT EXISTS vector; CREATE EXTENSION IF NOT EXISTS citext; CREATE EXTENSION IF NOT EXISTS pgcrypto;` plus all tables and enums.
2. `0002_constraints` — hand-written CHECK constraints, partial unique indexes, GIN full-text index.
3. `0003_ai_registry` — providers, models, agents, versions (with immutability trigger), criteria mapping, categories, assignments.
4. `0004_ai_orchestration` — evaluation runs, run agents, executions, results, usage logs; new columns on `idea_evaluations`, `evaluation_criterion_scores`, `evaluation_criteria`, `ideas`, `idea_similarities`, `idea_suggestions`.
(Because no migration has shipped yet, 0003/0004 may be folded into 0001 at Phase 4 start; the split is kept here for reviewability.)
5. Later migrations are additive; destructive changes require a documented data migration.
6. `prisma migrate deploy` runs on container start; `prisma db seed` is a separate, explicit command (`npm run seed`, `npm run demo:reset`).
