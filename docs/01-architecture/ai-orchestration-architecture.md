# AI Orchestration Architecture — Multi-Agent Evaluation

Phase 1 — Architecture · Draft for approval · 2026-12-08
Source: Enhancement Request "Dynamic Multi-Agent and Multi-Model Evaluation System" (2026-12-08)

This document specifies **how an idea is evaluated**: category classification, agent selection, the execution plan, agent execution with failure handling, and aggregation into one consolidated report. It replaces the single-evaluator design that was previously in `ai-architecture.md` §4. That document still covers the other AI capabilities (duplicate detection, improvement suggestions) and the shared AI foundation.

How agents, models, providers and categories are **configured and managed** is in [agent-model-management.md](agent-model-management.md). Tables are in [database-design.md](database-design.md) §4.8–4.10; endpoints are in [api-design.md](api-design.md) §3.12–3.16.

---

## 1. Scope and principles

| # | Principle (from the enhancement request) | How it is met |
|---|---|---|
| P1 | Agents and models are independently configurable | An agent version *references* a model; a model can serve many agents; changing either is a separate admin action |
| P2 | Categories are dynamically configurable | Categories and category→agent mappings are database rows edited in the admin UI; nothing is hard-coded |
| P3/P4 | Many agents and many categories per idea | Classification returns up to 3 categories; the selection engine merges and de-duplicates their agents |
| P5 | Independent execution | Agents run concurrently and do not see each other's output (no anchoring) |
| P6 | Replaceable providers | Adapters behind one `ModelClient` interface; business modules never see provider request formats |
| P7 | Explainable | Selection reasons, per-agent rationale and evidence, and the aggregation calculation are all stored and shown |
| P8 | Versioned configuration | Every run pins immutable agent versions and model ids; reports are reproducible |
| P9 | Failed agents do not invalidate successful results | Per-agent status; partial aggregation with explicit completeness |
| P10 | Humans decide | Agents give an *advisory* recommendation only; no status change from AI judgement (ADR-014) |
| P11/P12 | Auditable; usage and cost trackable | Every attempt and provider call is logged (`ai_agent_executions`, `ai_model_usage_logs`) |
| P13 | Credentials never reach the frontend | Credentials are resolved server-side only ([agent-model-management.md §4](agent-model-management.md)) |
| P14 | The original five capabilities stay intact | Multi-agent evaluation *produces* the same consolidated `idea_evaluations` record that min-have 1 already uses; duplicates, suggestions, review and implementation are unchanged in behaviour |

"Do not over-engineer" is applied through three deliberate simplifications:
1. Agent **tools are context sources** that are pre-fetched and injected, not autonomous tool-calling loops (ADR-021).
2. **Output schemas are registered in code** and selected by admins, with a bounded custom-fields extension (ADR-022).
3. Orchestration is a **plain in-process service** using a concurrency limiter, not a workflow engine (ADR-002, ADR-006 still apply).

---

## 2. End-to-end flow

```mermaid
flowchart TB
    S([Idea submitted / re-run requested]) --> C["1 · Category classification<br/>signals + LLM classifier"]
    C --> CAP["2 · Required criteria<br/>global weighted criteria + category mandatory criteria"]
    CAP --> SEL["3 · Agent selection<br/>category mappings + baseline agents + coverage fill<br/>de-duplicate, prioritise, cap"]
    SEL --> RES["4 · Resolve pinned agent versions<br/>+ model chain (primary → fallbacks)"]
    RES --> PLAN["5 · Execution plan<br/>(stored: agents, reasons, models, est. cost)"]
    PLAN --> MODE{Selection mode}
    MODE -- AUTOMATIC --> EX
    MODE -- "HYBRID / MANUAL" --> WAIT["AWAITING_SELECTION<br/>authorised user adjusts & starts<br/>(auto-start after timeout for HYBRID)"] --> EX
    EX["6 · Concurrent agent execution<br/>timeouts · retries · fallback models · validation"] --> AGG["7 · Aggregation<br/>per-criterion consolidation, conflicts,<br/>completeness, confidence, score + range"]
    AGG --> SYN["8 · Synthesis narrative<br/>(system agent, cannot change numbers)"]
    SYN --> REP[("9 · Consolidated report<br/>idea_evaluations (is_current)")]
```

In the full AI pipeline ([ai-architecture.md §3](ai-architecture.md)), steps 1–9 form the **evaluation branch**. It runs in parallel with duplicate detection; improvement suggestions then use the consolidated report and the agents' recommendations.

---

## 3. Category classification engine

### 3.1 Inputs

Title, description, problem statement, proposed solution, expected impact, the submitter's department, and optional category hints from the submitter (`ideas.suggested_category_ids`). Hints are signals only; they never override classification.

### 3.2 Two-stage classification

| Stage | Method | Always available? |
|---|---|---|
| A · Deterministic signals | (a) cosine similarity between the idea embedding and each category's embedded description and keyword list; (b) department → category prior (`idea_categories.department_priors`); (c) submitter hint bonus | Yes, needs only the local embedding model |
| B · LLM classifier | System agent `category-classifier` gets the idea and the **active category catalogue** (codes, names, descriptions). It returns up to 3 categories, each with `confidence` (0–1), `rationale` and `evidenceQuotes`. Output is constrained to active category codes | When a model is available |

**Combination**: `finalConfidence = 0.6 × llmConfidence + 0.4 × signalScore`. If stage B is unavailable, `finalConfidence = signalScore` and the method is recorded as `SIGNALS_ONLY`. The weights are system settings.

**Selection of categories**
- Include every category with `finalConfidence ≥ classification.include_threshold` (default 0.55), up to `classification.max_categories` (default 3).
- The highest-confidence category is marked `is_primary`.
- **Uncertain classification**: if no category reaches the threshold, *or* the top two are within 0.10 of each other and both are below 0.70, the result is flagged `UNCERTAIN`. Fallback: include the top two candidates plus the department's default category (de-duplicated). The run's selection mode is upgraded from `AUTOMATIC` to `HYBRID`, so an authorised user can confirm. Baseline agents still guarantee coverage of every weighted criterion (§4.3), so uncertainty never silently drops a dimension.

### 3.3 Output and storage

One `idea_category_assignments` row per assigned category: `source` (`AI` | `MANUAL`), `confidence`, `rationale`, `method`, the `evaluation_run_id` that produced it, `is_active`. Corrections never update rows in place: the old row gets `is_active = false`, and a new `MANUAL` row is created with `assigned_by` and `reason`. Full history is kept and audit-logged.

### 3.4 Human correction and manual override

- Users with `ai:classify` (an assigned reviewer, committee members, admins) can replace an idea's categories (`PUT /ideas/:id/categories`), with a reason.
- They then choose to **re-run the evaluation** with the new categories, or keep the existing report. The report shows "Categories changed after this evaluation" until it is re-run.
- A manual override is honoured by later automatic re-runs: AI classification is skipped while active `MANUAL` assignments exist, unless the user explicitly asks to re-classify.

---

## 4. Agent selection engine

### 4.1 Selection modes

| Mode | Who | Behaviour |
|---|---|---|
| **AUTOMATIC** (default) | System on submission; users with `ai:evaluate` on re-run | Engine selects; the run starts immediately |
| **HYBRID** | Users with `ai:evaluate`; system when classification is `UNCERTAIN` or a matched category is configured `HYBRID` | Engine recommends; the run waits in `AWAITING_SELECTION`; the user adds or removes agents, then starts it. If nobody acts within `selection.hybrid_autostart_hours` (default 24), the recommended plan starts automatically, so the employee is never blocked indefinitely |
| **MANUAL** | Users with `ai:evaluate` | The user picks agents explicitly (starting from an empty or a recommended list); the engine validates coverage |

Employees cannot change the selection or any agent configuration. They see which specialists evaluated their idea and why.

### 4.2 Algorithm (AUTOMATIC and HYBRID recommendation)

```text
input: assigned categories C (with confidence), active criteria K (weighted ∪ category-mandatory)
1. candidates ← ∅
2. for each category c in C (ordered by confidence):
       for each mapping m in c.agentMappings where agent ACTIVE:
           role ∈ {MANDATORY, DEFAULT}       → add (agent, reason "category c: role")
           role = OPTIONAL                    → add to "suggested extras" (HYBRID UI only)
3. add baseline agents (agent.is_baseline = true)   → reason "baseline"
4. de-duplicate by agent id; merge reasons (an agent picked by 2 categories runs once, lists both reasons)
5. coverage check: for each criterion k in K with no PRIMARY coverer among candidates:
       add the agent configured as criterion k's coverage agent (evaluation_criteria.coverage_agent_id)
       reason "coverage: k"
6. if |candidates| > selection.max_agents (admin-chosen, default 6):
       MANDATORY, coverage and baseline agents are never trimmed;
       fill the remaining slots with DEFAULT agents by (category confidence × agent.priority);
       record dropped agents with reason "capacity limit" (shown in transparency view)
       if protected agents alone exceed the limit, run them all and flag "limit exceeded to keep mandatory coverage"
7. result: ordered plan entries {agent, reasons[], pinned version, model chain}
```

Rules:
- **No silent exclusion.** Every dropped or excluded agent is recorded with a reason. In MANUAL/HYBRID mode, removing a MANDATORY or coverage agent requires `acknowledgeCoverageGaps: true` plus a reason. The report is then marked **Reduced scope** and lists the uncovered criteria.
- **Agent count is admin-controlled** (decision 6): `selection.max_agents` (automatic runs, allowed 1–12, default 6) and `selection.max_agents_manual` (HYBRID/MANUAL, allowed 1–15, default 10) are set in the admin Evaluation Configuration screen. The screen shows, per category, how many protected agents that category needs, warns if the limit is below that, and shows the effect on estimated cost and latency.
- **Hard limits**: at least 1 evaluator agent per run.
- Only `ACTIVE` agents whose current published version passes model-compatibility validation are eligible ([agent-model-management.md §5](agent-model-management.md)). An agent whose whole model chain is disabled is excluded with reason `no available model`, and coverage fill applies.

### 4.3 Coverage guarantee

All six criteria are **weighted criteria** and are always required. Each has a configured coverage agent (default: `business-impact-agent` covers BUSINESS_IMPACT, STRATEGIC_ALIGNMENT and COST_EFFORT; `solution-architect-agent` covers FEASIBILITY and TECHNICAL_COMPLEXITY; `risk-agent` covers RISK_LEVEL). Categories may additionally require that a criterion is covered by one of *their* specialists, e.g. Database → RISK_LEVEL by `security-agent`. Coverage is checked at plan time and again at aggregation time, after failures.

### 4.4 Execution plan record

Stored before execution (`ai_evaluation_runs` + `ai_evaluation_run_agents`):

```json
{
  "runId": "…", "mode": "AUTOMATIC", "status": "PLANNED",
  "classification": { "status": "CONFIDENT", "categories": [
      { "code": "DATABASE", "confidence": 0.86, "primary": true, "rationale": "SQL migration scripts, indexes, ALTER statements" },
      { "code": "DEVELOPMENT", "confidence": 0.71, "rationale": "Runs on pull requests in the dev workflow" } ] },
  "agents": [
    { "agentSlug": "dba-agent", "version": 3, "reasons": ["DATABASE: MANDATORY"], "model": "primary-model-id", "fallbacks": ["fallback-model-id"] },
    { "agentSlug": "security-agent", "version": 2, "reasons": ["DATABASE: MANDATORY", "DEVELOPMENT: DEFAULT"] },
    { "agentSlug": "business-impact-agent", "version": 1, "reasons": ["baseline"] } ],
  "excluded": [ { "agentSlug": "qa-agent", "reason": "capacity limit" } ],
  "estimate": { "llmCalls": 6, "estimatedCost": 0.042, "currency": "USD" }
}
```

(Illustrative; real values come from the engine.)

---

## 5. Orchestrator and agent execution

### 5.1 Responsibilities (mapped to the enhancement request §7)

| # | Responsibility | Component |
|---|---|---|
| 1 | Receive request (pipeline event, API start, retry, re-run) | `EvaluationOrchestrator.start(runId)` |
| 2 | Load idea version and categories | `IdeasReadService`, `ClassificationService` |
| 3–4 | Resolve agents, pinned versions, model chains | `AgentSelectionService`, `AgentRegistry`, `ModelRegistry` |
| 5 | Prepare agent-specific prompts | `AgentPromptBuilder` (framing template in code + agent instructions from the version + rubric of the agent's criteria + only the declared context sources) |
| 6 | Execute concurrently | `p-limit` with `orchestrator.concurrency` (default 4), plus per-provider rate limiter (token bucket from `ai_providers.rate_limit_rpm`) |
| 7 | Timeouts and retries | Per agent version: `timeout_ms`, `max_retries`; backoff 1 s, 3 s with jitter; retry only on retriable errors |
| 8 | Validate responses | `StructuredOutputService` (Zod + semantic checks + 1 repair attempt), shared with the rest of the AI layer |
| 9 | Store individual results | `ai_agent_executions` (each attempt) and `ai_agent_results` (accepted output) |
| 10 | Detect conflicts | `AggregationEngine.detectConflicts` |
| 11–12 | Consolidate and report | `AggregationEngine` + `synthesis-agent` → `idea_evaluations` |

### 5.2 What an agent receives (least privilege)

| Context source key | Content | Default for |
|---|---|---|
| `IDEA_CORE` | Title, description, problem, solution, expected impact, target users, effort estimate, department name (always) | all |
| `EVALUATION_RUBRIC` | Definitions and anchors **only for the agent's own criteria** (always) | all |
| `STRATEGIC_THEMES` | Active theme names and descriptions | business, strategy agents |
| `SIMILAR_IDEAS` | Similar ideas (if duplicate detection has finished; otherwise omitted). Respecting the visibility policy: full overlap summaries only for ideas the submitter can see; for others only reference code and title (the restricted-preview level), so agent output shown to the employee cannot leak another team's idea content | architect, business agents |
| `DEPARTMENT_PROFILE` | Department name and description | HR, operations agents |
| `CATEGORY_CONTEXT` | The categories assigned and why | all specialists |

Agents never receive user names, emails, other agents' outputs, reviews or comments. Idea text is wrapped in delimiters and treated as data ([ai-architecture.md §9](ai-architecture.md)).

### 5.3 Agent output schema — `agent-evaluation.v1`

The model produces only the evaluation body. Identity and execution metadata (`agentId`, `agentVersion`, `model`, `status`, timestamps) are added by the orchestrator, never trusted from model output.

```ts
const AgentCriterionAssessment = z.object({
  code: z.string(),                                  // must be one of the agent version's criteria
  rating: z.number().int().min(1).max(5),            // anchored rubric rating
  rationale: z.string().min(20).max(500),
  evidence: z.array(z.string().max(300)).max(3),     // verbatim quotes from the idea
  assumptions: z.array(z.string().max(200)).max(3),
});

const AgentEvaluationBody = z.object({
  criterionAssessments: z.array(AgentCriterionAssessment).min(1),
  informationSufficiency: z.enum(['SUFFICIENT', 'PARTIAL', 'INSUFFICIENT']),
  summary: z.string().max(500),
  strengths: z.array(z.string().max(200)).max(5),
  concerns: z.array(z.string().max(200)).max(5),
  risks: z.array(z.object({
    risk: z.string().max(200),
    domain: z.string().max(40),                      // e.g. "security", "data", "operational"
    severity: z.enum(['LOW', 'MEDIUM', 'HIGH']),
    likelihood: z.enum(['LOW', 'MEDIUM', 'HIGH']),
    mitigation: z.string().max(300),
  })).max(6),
  recommendations: z.array(z.object({
    title: z.string().max(120), detail: z.string().max(500),
    priority: z.enum(['HIGH', 'MEDIUM', 'LOW']),
  })).max(5),
  effortEstimate: z.object({                         // optional; only for agents with COST_EFFORT
    personWeeksMin: z.number().min(0).max(520),
    personWeeksMax: z.number().min(0).max(520),
    costBand: z.enum(['LOW', 'MEDIUM', 'HIGH']),
    assumptions: z.array(z.string().max(200)).max(4),
  }).optional(),
  advisoryRecommendation: z.enum(['PROCEED', 'PROCEED_WITH_CHANGES', 'NEEDS_MORE_INFO', 'NOT_RECOMMENDED']),
  clarificationQuestions: z.array(z.string().max(200)).max(3),
  customFindings: z.record(z.unknown()).optional(),  // validated against the version's custom field definitions
});
```

**Why 1–5 ratings rather than 0–100 (as in the request's illustrative example):** LLMs are more consistent on a coarse anchored scale, and a 0–100 number suggests precision that does not exist. Ratings are converted to 0–100 for display (`(rating − 1) × 25`), and the uncertainty is shown as a range (§6.5).

**Semantic checks** (in addition to schema validation):
- `criterionAssessments` codes equal the agent version's criteria set exactly.
- Evidence quotes must be found in the idea text (fuzzy ≥ 90%). Ungrounded quotes are dropped and the assessment is flagged `ungrounded`.
- `effortEstimate.personWeeksMin ≤ personWeeksMax`.
- `NEEDS_MORE_INFO` or `INSUFFICIENT` requires at least one clarification question.
- `customFindings` must match the version's field definitions.

Failure → one repair attempt → otherwise the attempt counts as `INVALID_OUTPUT` (retriable via the next model in the chain).

### 5.4 Execution state machines

```mermaid
stateDiagram-v2
    direction LR
    [*] --> PLANNED
    PLANNED --> AWAITING_SELECTION : HYBRID / MANUAL
    PLANNED --> RUNNING : AUTOMATIC
    AWAITING_SELECTION --> RUNNING : started by user / hybrid auto-start
    AWAITING_SELECTION --> CANCELLED : cancelled
    RUNNING --> AGGREGATING : all agents terminal
    RUNNING --> CANCELLED : cancelled
    AGGREGATING --> COMPLETED : all planned agents succeeded
    AGGREGATING --> PARTIAL : some agents failed or criteria uncovered
    AGGREGATING --> FAILED : no evaluator agent succeeded
    PARTIAL --> AGGREGATING : failed agent retried successfully
    FAILED --> AGGREGATING : failed agent retried successfully
    COMPLETED --> [*]
    CANCELLED --> [*]
```

Run-agent (plan entry) status: `PENDING → RUNNING → SUCCEEDED | FAILED | CANCELLED`. A retry of a `FAILED` entry moves it back to `RUNNING` and adds a new attempt row.

Attempt (`ai_agent_executions`) outcome: `SUCCEEDED`, `INVALID_OUTPUT`, `TIMEOUT`, `RATE_LIMITED`, `PROVIDER_ERROR`, `MODEL_UNAVAILABLE`, `CANCELLED`.

### 5.5 Failure handling per agent

```mermaid
flowchart LR
    A[Next model in chain] --> CB{Circuit open for model?}
    CB -- yes --> N[Skip to next model]
    CB -- no --> CALL[Call with timeout]
    CALL --> OUT{Outcome}
    OUT -- valid --> OK[SUCCEEDED · store result]
    OUT -- "timeout / 429 / 5xx" --> R{retries left for this model?}
    R -- yes --> BK[Backoff] --> CALL
    R -- no --> N
    OUT -- invalid output after repair --> N
    OUT -- "auth / 4xx config error" --> N
    N --> MORE{More fallback models?}
    MORE -- yes --> A
    MORE -- no --> F[FAILED · error recorded]
```

- Retries apply per model; then the next configured fallback model is tried. Each attempt is recorded with the model actually used, so "Evaluated by Security Agent v2 on fallback model X" is visible.
- One agent failing never cancels the others.
- **Run timeout** `orchestrator.run_timeout_ms` (default 120 s): agents still running are cancelled and marked `FAILED (TIMEOUT)`.
- **Manual retry**: users with `ai:evaluate` can retry `FAILED` entries (`POST …/agents/:runAgentId/retry`) while the idea is pre-decision. The retry uses the **same pinned agent version**, so the run stays reproducible, and the model chain as currently enabled. Success triggers re-aggregation, which creates a new consolidated record and moves the run from `PARTIAL` to `COMPLETED` if nothing is missing any more.
- **All evaluator agents failed** (e.g. every provider is down): the run is `FAILED`. The pipeline then produces the deterministic `HeuristicEvaluator` result (labelled `HEURISTIC_FALLBACK`, confidence LOW), so the idea can still proceed. The UI states plainly that no AI specialist evaluation exists yet, and offers retry.

---

## 6. Evaluation aggregation engine

### 6.1 Central criteria

Criteria are defined once in `evaluation_criteria` (admin-editable). Agents *reference* criteria; they cannot invent new scored dimensions.

| Code | Higher is better? | Default weight | Notes |
|---|---|---|---|
| FEASIBILITY | yes | 20 | PDF criterion — *can it be done here*: technology maturity, dependencies, access and approvals |
| BUSINESS_IMPACT | yes | 30 | PDF criterion |
| COST_EFFORT | yes (5 = cheap/fast) | 15 | PDF criterion — *how much time and money*; supported by `effortEstimate` |
| STRATEGIC_ALIGNMENT | yes | 15 | PDF criterion; judged against active themes |
| TECHNICAL_COMPLEXITY | no (5 = very complex) | 10 | *How intricate the solution is*: components, integrations, novel logic, non-functional demands. Inverted in the score |
| RISK_LEVEL | no (5 = very high risk) | 10 | Security, compliance, data and operational risk. Inverted in the score; consolidated with the conservative rule (§6.2) |

All six criteria count towards the overall score (decision 5, 2026-12-08). **Double-counting control:** the rubrics deliberately separate the three overlapping ideas — Feasibility asks *whether* it can be done, Technical complexity *how intricate* it is, Cost/effort *how long and how expensive*. Agents are instructed to judge each strictly against its own anchors. Complexity keeps a modest weight (10), so a complex but feasible, affordable idea is only mildly penalised. Admins can change all weights in Evaluation Configuration (they must total 100).

### 6.2 Per-criterion consolidation (each criterion counted once)

For criterion *k*, the contributors are the successful agents whose version declares *k*. Each has an authority weight: `PRIMARY = 1.0`, `SUPPORTING = 0.5` (`ai_agent_evaluation_criteria.role`). Each also has a grounding factor: `1.0` if the assessment has grounded evidence, `0.6` if flagged `ungrounded`.

```text
rating_k   = Σ (authority_a × grounding_a × rating_a,k) / Σ (authority_a × grounding_a)      [one decimal]
score_k    = (rating_k − 1) × 25                                                             [0–100]
spread_k   = max(rating_a,k) − min(rating_a,k)
```

**Exception — RISK_LEVEL** uses a **conservative rule**, not a mean: `rating = max over PRIMARY contributors`. One credible "high risk" finding is not diluted by agents who did not look at that risk. This is shown explicitly in the explanation.

If a criterion has only SUPPORTING contributors, it is still scored but flagged "no specialist coverage" (lower confidence).

### 6.3 Overall score

```text
overall = Σ_k∈weighted&covered (w_k × score'_k) / Σ_k∈weighted&covered w_k
          where score'_k = score_k if higher-is-better else 100 − score_k
```

Uncovered weighted criteria are **excluded from the score, not treated as zero**. They lower completeness and widen the range (§6.5). The calculation is stored as an explanation table:

| Criterion | Contributors (rating × authority) | Consolidated | Weight | Points |
|---|---|---|---|---|
| Feasibility | Architect 4 × 1.0, DBA 4 × 1.0, Developer 3 × 0.5 | 3.8 → 70 | 20% | 14.0 |
| … | | | | |

(Illustrative layout — real values are computed per run.)

### 6.4 Conflict detection

| Conflict type | Rule | Effect |
|---|---|---|
| Rating disagreement | `spread_k ≥ 2` on a criterion | Flag; both rationales shown side by side; criterion confidence lowered |
| Risk disagreement | One agent rates a risk domain HIGH severity while another agent covering that domain rates it LOW or omits it | Flag; conservative rule applies; listed under "Conflicting opinions" |
| Advisory disagreement | Both `PROCEED` and `NOT_RECOMMENDED` present | Flag at report level; highlighted for reviewers |

Conflicts are **surfaced, not resolved away**. The synthesis narrative may explain likely reasons ("the DBA agent assumed read-only scanning; the Security agent assumed write access"). Reviewers see the conflict list prominently.

### 6.5 Completeness, confidence and uncertainty

**Completeness**
- `agentCompletion = succeeded planned agents / planned agents`
- `criterionCoverage = Σ weights of covered weighted criteria / Σ all weighted criteria`
- Report status:

| Status | Condition | Overall score |
|---|---|---|
| `COMPLETE` | all planned agents succeeded (fallback models allowed) | shown |
| `PARTIAL` | ≥ 1 planned agent failed, or a mandatory criterion is uncovered, or reduced scope was acknowledged | shown, labelled **Partial**, missing agents and criteria listed |
| `INSUFFICIENT` | `criterionCoverage < 0.5` | **not shown**; findings only |
| `HEURISTIC` | no evaluator agent succeeded; heuristic fallback used | shown as **Heuristic estimate** |

**Confidence** (code-derived, as before, now with multi-agent inputs):
- `HIGH`: status COMPLETE, information completeness ≥ 0.7, grounding ratio ≥ 0.75, no conflict on a weighted criterion, and most agents report `SUFFICIENT`.
- `LOW`: status INSUFFICIENT or HEURISTIC, information completeness < 0.4, or most agents report `INSUFFICIENT`.
- `MEDIUM`: otherwise.

**Score range (no manufactured precision).** Alongside the point score, the engine computes `scoreLow` and `scoreHigh` by recomputing the overall score with each weighted criterion at the minimum and the maximum contributing agent rating. Uncovered criteria are taken at 1 and 5 respectively. The UI shows "Overall 68 · likely range 61–74" whenever confidence is not HIGH. The clarity gate from [ai-architecture.md §4](ai-architecture.md) still applies: with `NEEDS_CLARIFICATION` the score is provisional and clarification questions lead.

**Effort and cost**: consolidated as an envelope across agents with an `effortEstimate`: `[min of mins, max of maxes]` person-weeks, plus the most frequent cost band. It is presented as a range with the agents' assumptions, never as a single number.

### 6.6 Synthesis (system agent `synthesis-agent`)

An LLM system agent receives only the **validated** agent results and the computed aggregation. It writes:
- the overall assessment paragraph
- combined findings (de-duplicated strengths, concerns and risks, each attributed to its source agents)
- final recommendations (merged, de-duplicated)
- an explanation of conflicts

Its output schema **has no score fields**, so it cannot alter numbers. If it fails, a template-based synthesis is used and the report is unaffected apart from a plainer summary.

### 6.7 Consolidated report (what `idea_evaluations` now holds)

| Requirement (enhancement §1) | Report field |
|---|---|
| Overall feasibility | FEASIBILITY consolidated rating + rationale digest |
| Business impact | BUSINESS_IMPACT |
| Technical complexity | TECHNICAL_COMPLEXITY (reported) |
| Estimated cost and effort | COST_EFFORT + effort envelope + cost band |
| Potential risks | RISK_LEVEL + merged risk register (domain, severity, likelihood, mitigation, source agents) |
| Strategic alignment | STRATEGIC_ALIGNMENT + aligned themes |
| Improvement recommendations | merged agent recommendations; they also feed the Suggestion service (min-have 3) |
| Plus | overall score and range, status, completeness, confidence, conflicts, calculation explanation, selected categories, advisory recommendation distribution, provenance (run id, agent versions, models) |

`GET /ideas/:id/evaluations/current` keeps its contract from the original API design. Multi-agent fields are additive, so min-have 1 screens and tests keep working.

---

## 7. Sequence: evaluation branch

```mermaid
sequenceDiagram
    autonumber
    participant PIPE as AiPipelineOrchestrator
    participant CLS as ClassificationService
    participant SEL as AgentSelectionService
    participant REG as Agent/Model Registry
    participant ORC as EvaluationOrchestrator
    participant MC as ModelClient (adapters)
    participant AGG as AggregationEngine
    participant DB as PostgreSQL

    PIPE->>CLS: classify(ideaVersion)
    CLS->>MC: category-classifier (structured)
    CLS->>DB: idea_category_assignments
    PIPE->>SEL: buildPlan(idea, categories, mode)
    SEL->>REG: active agents, mappings, pinned versions, model chains
    SEL->>DB: ai_evaluation_runs + run_agents (PLANNED)
    alt mode AUTOMATIC
        PIPE->>ORC: start(runId)
    else HYBRID / MANUAL
        Note over SEL,DB: AWAITING_SELECTION, notify users with ai:evaluate
    end
    par each selected agent (concurrency limit)
        ORC->>MC: agent prompt (pinned version, model chain)
        MC-->>ORC: raw output
        ORC->>ORC: validate, ground, repair or fallback model
        ORC->>DB: ai_agent_executions (+ usage log), ai_agent_results
    end
    ORC->>AGG: aggregate(run)
    AGG->>AGG: per-criterion, conflicts, completeness, confidence, range
    AGG->>MC: synthesis-agent (no score fields)
    AGG->>DB: idea_evaluations (is_current) + criterion scores
    ORC-->>PIPE: run COMPLETED / PARTIAL / FAILED
```

---

## 8. Expected routing on the sample dataset (validation targets)

> **Superseded by Phase 2.** The final category set, mappings and routing (verified by simulation) are in [category-mapping.md](../02-information-gathering/category-mapping.md) and [sample-data-analysis.md §5](../02-information-gathering/sample-data-analysis.md). Main differences: QA and FinOps are MANDATORY in Development and Infrastructure; IDEA-005 gains the Solution Architect through coverage fill. The table below is kept for history.

The initial category set and agent catalogue are finalised in Phase 2 (`agent-specification.md`, `category-mapping.md`). The expectations below are architecture-level checks; they are verified in Phase 5 and are not hard-coded.

| Idea | Expected categories (primary first) | Notable agents (before cap) | What must hold |
|---|---|---|---|
| IDEA-001 Staging booking bot (QA) | Infrastructure, Development | DevOps, Cloud Architect, QA, Developer, Business Impact | QA perspective included |
| IDEA-002 Teams scheduler (Dev) | Development, Infrastructure | Developer, Architect, DevOps, Business Impact | — |
| IDEA-003 Staging lock & teardown (DevOps) | Infrastructure | DevOps, Cloud Architect, FinOps, Security, Business Impact | FinOps included (cost-saving claim) |
| IDEA-004 Migration reviewer (DBA) | Database, Development | DBA, Performance, Security, Developer, Business Impact | Matches the request's example; Security runs once although mapped to both categories |
| IDEA-005 Leave/billing sync (PMO) | Finance, HR | Financial Analyst, Risk, Compliance, HR Operations, Business Impact | Compliance included (HR data, invoicing) |
| IDEA-006 Coffee machine (Admin) | Administration | Operations, Cost Optimisation, Employee Experience, Business Impact | No technical agents |
| IDEA-007 PII masking (DBA) | Database, Security & Compliance, Development | DBA, Security, Compliance, Developer, Business Impact | Multi-category; de-duplicated; within the cap |
| IDEA-008 "App Idea" (Dev) | Development (lower confidence) | Developer, Architect, QA, Business Impact | Classification may be confident while the clarity gate still flags insufficient information — the two are independent |

This adds a **Security & Compliance** category to the request's initial seven categories, because the request's own PII example lists "Security" as a category. Phase 2 confirms the list.

---

## 9. Performance and cost envelope

| Item | Target |
|---|---|
| Agents per automatic run | Admin-chosen limit (default 6; allowed 1–12) |
| LLM calls per submission | 1 classification + N agents + 1 synthesis + 1 duplicate adjudication + 1 suggestions ≈ 6–10 |
| Evaluation branch latency | p95 ≤ 45 s with concurrency 4 (updates NFR-08's earlier 30 s pipeline target) |
| Demo UX | Live per-agent progress chips ("Security Agent ✓ 6.2 s") — the wait itself demonstrates the multi-agent capability |
| Cost control | Cheaper models for the classifier and synthesis agents; per-model pricing with estimated cost shown in the plan preview; `selection.max_agents` cap |

---

## 10. Testing hooks (feeds Phase 5)

- `FakeModelAdapter` scripts per-agent outcomes (valid, invalid, timeout, 429, slow) to test concurrency, partial failure, fallback chains and retries.
- Deterministic routing tests: classification can be forced via `MANUAL` assignments to test selection independently of the classifier.
- Aggregation is a pure function `(results, criteria, weights) → report`: it is unit-tested with table-driven cases (double-count prevention, conservative risk rule, uncovered criteria, range computation, conflict flags).
- The routing table in §8 is the golden test for classification and selection.
