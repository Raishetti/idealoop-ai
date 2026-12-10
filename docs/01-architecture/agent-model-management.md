# Agent and Model Management Architecture

Phase 1 — Architecture · Draft for approval · 2026-12-08

This document covers how AI **agents**, **models**, **providers** and **idea categories** are registered, configured, versioned, tested and monitored. Runtime behaviour (classification, selection, execution, aggregation) is in [ai-orchestration-architecture.md](ai-orchestration-architecture.md).

## 1. Concepts and separation

```mermaid
flowchart LR
    P["AI Provider<br/>adapter type, endpoint,<br/>credential reference, rate limit"] --> M["AI Model<br/>provider model key, capabilities,<br/>pricing, default params"]
    A["AI Agent (identity)<br/>slug, name, kind, status,<br/>baseline flag, priority"] --> V["Agent Version (immutable)<br/>responsibilities, instructions, criteria,<br/>context sources, output schema,<br/>primary model + fallback chain,<br/>params, timeout, retries"]
    V -- references --> M
    C["Idea Category<br/>code, description, keywords,<br/>department priors, selection mode,<br/>mandatory criteria"] -- "MANDATORY / DEFAULT / OPTIONAL" --> A
    K["Evaluation Criterion<br/>(central, weighted)"] -- "PRIMARY / SUPPORTING per version" --> V
```

| Concept | Defines | Changes how? |
|---|---|---|
| **Provider** | How to reach a vendor (adapter type, base URL, credential reference, rate limit) | Admin edit; audit-logged |
| **Model** | One callable model at a provider: capabilities, pricing, default parameters, enabled flag | Admin edit; audit-logged; disabling a model never changes history |
| **Agent** | A stable identity (slug such as `security-agent`), lifecycle status, priority, baseline flag | Admin edit; audit-logged |
| **Agent version** | *Everything that affects an evaluation*: instructions, responsibilities, criteria, context sources, output schema, model chain, parameters, execution settings | New version only; published versions are **immutable** |
| **Category** | A routing concept: what ideas belong here and which agents evaluate them | Admin edit; mappings audit-logged; runs record the mapping reasons they used |

An agent's model assignment is part of its version. Changing an agent's model therefore creates a new version, and old evaluations still name the exact model they used. A model can serve many agents, and an agent can switch models without any change to orchestration code (the enhancement request's "same agent, different models").

## 2. Agent kinds

| Kind | Purpose | Examples | What admins may change |
|---|---|---|---|
| `EVALUATOR` | Scores criteria from a domain perspective | `dba-agent`, `security-agent`, `business-impact-agent` | Everything in §3 |
| `SYSTEM` | Performs a platform task | `category-classifier`, `synthesis-agent`, `duplicate-adjudicator`, `improvement-synthesizer` | Model chain, parameters, timeout/retries and supplementary instructions; **not** the output schema (the platform code depends on it) |

Making the existing duplicate and suggestion steps `SYSTEM` agents gives them the same model registry, fallback chains, usage tracking and execution history. No separate configuration mechanism is needed.

## 3. Agent registry

### 3.1 Agent version fields

| Field | Description | Validation |
|---|---|---|
| `responsibilities` | Plain-language scope ("Assess database reliability, migration safety and performance impact") | 20–1000 chars |
| `system_instructions` | Domain persona and instructions; inserted into the code-owned framing template | 50–8000 chars; must not contain the output format (the framing template supplies it) |
| `criteria` | Criteria codes from the central catalogue, each `PRIMARY` or `SUPPORTING` | ≥ 1 for `EVALUATOR`; codes must be active |
| `context_sources` | Allowed context keys (`IDEA_CORE`, `EVALUATION_RUBRIC` always; plus `STRATEGIC_THEMES`, `SIMILAR_IDEAS`, `DEPARTMENT_PROFILE`, `CATEGORY_CONTEXT`) | Keys from the code registry |
| `output_schema_key` | Registered schema, e.g. `agent-evaluation.v1` | Must exist in `OutputSchemaRegistry` and fit the agent kind |
| `custom_findings_fields` | Optional extra structured fields: `{ key, label, type: string\|number\|enum, enumValues?, required }[]`, max 5 | Keys `[a-z][a-zA-Z0-9]{1,30}`; appended to the schema as `customFindings` |
| `primary_model_id` | Model used first | Enabled and compatible (§5) |
| `fallback_model_ids` | Ordered fallback chain, max 3 | Distinct, compatible; may cross providers |
| `model_params` | e.g. `{ temperature: 0.2, maxOutputTokens: 1500 }` | Only parameters the model declares support for; within declared ranges |
| `timeout_ms` | Per attempt | 5,000–120,000 |
| `max_retries` | Per model in the chain | 0–3 |
| `change_note` | Why this version exists | Required to publish |

Agent identity fields (on `ai_agents`): `slug` (unique, immutable), `name`, `description`, `kind`, `status`, `is_baseline`, `priority` (1–100, used in the capacity trim), `current_version_id`.

### 3.2 Lifecycle

```mermaid
stateDiagram-v2
    direction LR
    [*] --> DRAFT : create agent (v1 draft)
    DRAFT --> ACTIVE : publish v1 after a passing test
    ACTIVE --> INACTIVE : deactivate
    INACTIVE --> ACTIVE : activate
    ACTIVE --> ARCHIVED : archive
    INACTIVE --> ARCHIVED : archive
    ARCHIVED --> [*]
```

Version lifecycle: `DRAFT → PUBLISHED → SUPERSEDED`. There is at most one draft per agent. Publishing a draft makes it the current version and supersedes the previous one in one transaction.

Rules:
- **Test before activation.** An agent cannot become `ACTIVE` until its current version has at least one successful test execution (`purpose = TEST`). A new version's draft must also pass a test before it is published (an admin can override this with a reason, which is audit-logged).
- **Archive instead of delete.** Agents with execution history can only be archived. Agents that never ran may be hard-deleted.
- **Deactivating or archiving** removes the agent from future selection. Category mappings remain but are marked as pointing to an inactive agent in the category screen. If this leaves a category's mandatory criterion uncovered, the admin sees a warning, and coverage fill handles runs until the configuration is fixed.
- **No silent change to history.** Runs reference `agent_version_id`. Evaluations always render with the version's own name, instructions digest, criteria and models.

### 3.3 Testing an agent

`POST /admin/ai/agents/:id/test` with either a sample idea id (one of the 8 seeded ideas) or ad-hoc idea text, plus an optional version number (the draft by default). It runs the agent once through the real execution path and returns the validated result, the raw output, the model used, latency, tokens and estimated cost, and any validation errors. Test executions are stored with `purpose = TEST` and excluded from evaluation analytics. Calls are rate-limited (10 per minute per admin).

## 4. Provider and model registry

### 4.1 Provider abstraction (replaces the single `LlmProvider` binding)

```ts
// Business modules only ever see ModelClient.
interface ModelClient {
  readonly model: ResolvedModel;                       // id, providerKey, modelKey, capabilities, pricing
  generateStructured<T>(req: StructuredRequest<T>): Promise<StructuredResponse>;   // provider-neutral request
}

// One adapter per adapter type; translates the neutral request into the vendor format.
interface ProviderAdapter {
  readonly adapterType: 'ANTHROPIC' | 'OPENAI_COMPATIBLE' | 'FAKE';
  invoke(model: ResolvedModel, credential: Credential, req: NeutralRequest): Promise<NeutralResponse>;
  healthCheck(model: ResolvedModel, credential: Credential): Promise<HealthResult>;
  classifyError(err: unknown): 'RETRIABLE' | 'RATE_LIMITED' | 'AUTH' | 'BAD_REQUEST' | 'UNAVAILABLE';
}

class ModelRegistry {
  resolve(modelId: string): ModelClient;               // checks enabled, provider enabled, credential present
  resolveChain(primary: string, fallbacks: string[]): ModelClient[];
}
```

Adding a provider means adding one adapter class and registering it. The orchestrator, agents and business modules do not change. Structured output is requested in a neutral form: the adapter chooses tool-use, JSON-schema mode or a JSON instruction plus strict parsing, depending on the model's declared `structuredOutput` capability. Unsupported parameters are never sent; validation rejects them at configuration time (§5).

The original environment variables (`LLM_PROVIDER`, `LLM_MODEL`, `LLM_API_KEY`, `LLM_BASE_URL`) are kept as **bootstrap configuration only**. On first start, the seed creates the matching provider and model rows and assigns that model to the seeded agents. After that, the database registry is the source of truth. Embeddings stay environment-configured (`EMBEDDING_PROVIDER`, `EMBEDDING_MODEL`) because they are not agent-driven and their dimensions are tied to stored vectors.

### 4.2 Credentials

| Option | How | Default |
|---|---|---|
| `ENV` | Provider row stores the **name** of an environment variable (`credential_env_var = "ANTHROPIC_API_KEY"`); the value lives only in the backend environment | ✓ |
| `ENCRYPTED_DB` | Admin enters the key once through a write-only endpoint; it is stored encrypted with AES-256-GCM using `SECRETS_ENCRYPTION_KEY` from the environment (per-record random IV, auth tag) | Optional |

Guarantees:
- No API response ever contains a credential. Responses expose only `credentialSource`, `credentialConfigured: true|false` and `credentialUpdatedAt`.
- DTO serialisation uses an explicit allow-list (`class-transformer` `@Expose` groups). Credential columns are excluded by default and covered by a test.
- Credentials are never logged. Audit entries record "credential updated", without the value.
- If `SECRETS_ENCRYPTION_KEY` is missing, the `ENCRYPTED_DB` option is disabled (fail closed).

### 4.3 Model record

| Field | Example | Use |
|---|---|---|
| `model_key` | the provider's model identifier | Sent to the provider |
| `display_name` | "Primary reasoning model" | UI |
| `capabilities` | `{ structuredOutput: "TOOL_USE" \| "JSON_SCHEMA" \| "JSON_PROMPT" \| "NONE", supportsSystemPrompt, supportsTemperature, temperatureRange, maxContextTokens, maxOutputTokens }` | Compatibility validation |
| `default_params` | `{ temperature: 0, maxOutputTokens: 1500 }` | Merged under agent params |
| `pricing` | `{ inputPerMillion, outputPerMillion, currency, asOf }` | Cost estimates (admin-maintained; labelled "estimated") |
| `status` | `ENABLED` / `DISABLED` | Disabled models are skipped in chains |
| `availability` | `UP` / `DEGRADED` / `DOWN` / `UNKNOWN` + `last_checked_at` | From health checks and recent failure rate |

Availability is derived from (a) explicit health checks (on demand, plus every 10 minutes for models in use) and (b) the rolling 15-minute failure rate from usage logs: ≥ 50% gives `DOWN`, ≥ 20% gives `DEGRADED`. The per-model circuit breaker ([ai-architecture.md §7](ai-architecture.md)) uses the same signals.

## 5. Model compatibility validation

Run whenever a model is assigned to an agent version, a model's capabilities change, or a version is published.

| Requirement of the agent version | Model must have |
|---|---|
| Any structured output schema | `structuredOutput ≠ NONE` |
| `system_instructions` present | `supportsSystemPrompt` (otherwise the adapter merges instructions into the user turn — allowed, with a warning) |
| `model_params.temperature` set | `supportsTemperature` and value within `temperatureRange` |
| Estimated prompt size (instructions + framing + context sources + max idea size) | `maxContextTokens` ≥ estimate × 1.2 |
| `maxOutputTokens` param | ≤ model `maxOutputTokens` |

Failure → `422 MODEL_INCOMPATIBLE` with the failed checks listed. When a model's capabilities are edited, versions that become incompatible are reported in the response, and the selection engine excludes them until they are fixed.

## 6. Category management

| Field | Purpose |
|---|---|
| `code`, `name`, `description` | Shown to users; description and keywords feed classification |
| `keywords` | Short list used by the deterministic signal stage |
| `department_priors` | `{ departmentCode: weight }`, e.g. DBA → Database 0.3 |
| `selection_mode` | `AUTOMATIC` (default) or `HYBRID` (runs matching this category wait for confirmation) |
| `mandatory_criteria` | Criteria that must be covered by a PRIMARY agent when this category is matched |
| `is_active`, `display_order`, `is_default_for_departments` | Lifecycle and fallback routing |
| Agent mappings | `(category, agent, role: MANDATORY \| DEFAULT \| OPTIONAL)` |

Rules: deactivating a category that is referenced by active assignments is allowed (history kept) but it disappears from classification. Hard delete is allowed only if the category was never used (`409 CATEGORY_IN_USE` otherwise). The category screen shows a coverage matrix (categories × criteria), so gaps are visible before they affect runs.

## 7. Usage, cost and reliability monitoring

Every provider call writes one `ai_model_usage_logs` row: model, provider, purpose (`CLASSIFICATION`, `AGENT_EVALUATION`, `SYNTHESIS`, `DUPLICATE_ADJUDICATION`, `SUGGESTIONS`, `AGENT_TEST`), idea, agent execution, input/output tokens, latency, outcome, error code, and **estimated cost computed with the price snapshot at call time** (later price edits do not rewrite history).

| Dashboard metric | Definition |
|---|---|
| Total / active / inactive agents | Counts by `ai_agents.status` (archived shown separately) |
| Categories covered | Active categories with ≥ 1 active MANDATORY or DEFAULT agent |
| Agent execution count | Run-agent entries with a terminal status, excluding tests, in the period |
| Average response time | Mean and p95 latency of successful attempts |
| Failure rate | Failed run-agent entries ÷ terminal entries (after retries and fallbacks) and, separately, the raw attempt failure rate |
| Fallback usage | Share of successful entries served by a non-primary model |
| Token usage and estimated cost | Sums by model / agent / provider / purpose / day |
| Model availability | Current `availability` per model |

All of these are computed from `ai_agent_executions`, `ai_evaluation_run_agents` and `ai_model_usage_logs` by `AiMonitoringService`. No separate metrics store is needed. Costs are always labelled **estimated**.

## 8. Permissions

| Capability | Permission | Roles (default) |
|---|---|---|
| Manage providers, models, credentials; view costs | `admin:ai_models` | Admin |
| Manage agents (create, version, publish, test, activate, archive) | `admin:ai_agents` | Admin |
| Manage categories and mappings | `admin:ai_categories` | Admin |
| Preview plan, start / re-run evaluation, HYBRID/MANUAL selection, retry failed agents | `ai:evaluate` | Reviewer (+assigned to the idea), Committee, Admin |
| Correct an idea's categories | `ai:classify` | Reviewer (+assigned), Committee, Admin |
| See execution transparency (models, attempts, timings, tokens) | `ai:execution_details` | Reviewer, Committee, Admin |

Employees see: categories (with explanation), which specialist agents evaluated their idea and why, each agent's findings and recommendations, and the consolidated report. They do not see model identifiers, attempts, tokens or costs (the enhancement request's employee/technical separation).

## 9. Seeding

The seed creates, from Phase 2 specifications: the bootstrap provider and model from environment variables, plus a `FAKE` provider for tests; the criteria catalogue (6 criteria); the 8 initial categories with mappings; the evaluator agents (≈ 19) and system agents (4), each with a published v1 that has passed a test with the `FAKE` adapter. Seeded agent instructions are written as part of the Phase 2 `agent-specification.md` and reviewed before seeding.
