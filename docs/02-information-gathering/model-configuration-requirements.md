# Model Configuration Requirements

Phase 2 — Information Gathering · Draft for approval · 2026-12-08
Builds on: [agent-model-management.md §4–5, §7](../01-architecture/agent-model-management.md), decision 1 (default provider Anthropic Claude)

This document states what the platform needs from AI models and how models are configured for the seeded agents. It names **tiers**, not hard-coded models: the actual model rows are created from environment variables at first boot and can be changed by an admin at any time (enhancement §2: no provider or model hard-coded).

## 1. Model tiers

| Tier | Used by | Requirements | Seed binding (decision 1) |
|---|---|---|---|
| **REASONING** | 19 evaluator agents, `duplicate-adjudicator`, `improvement-synthesizer` | Strong instruction following on rubric anchors; reliable structured output (tool use or JSON schema); ≥ 32k context; ≥ 2,000 output tokens; temperature control | `LLM_MODEL` (an Anthropic Claude model, e.g. a Sonnet-class model) |
| **ECONOMICAL** | `category-classifier`, `synthesis-agent`; fallback for all REASONING agents | Structured output; low latency and cost; ≥ 16k context | `LLM_ECONOMICAL_MODEL` (e.g. a Haiku-class model); if unset, the REASONING model is used for both tiers |
| **FAKE** | Tests, seed self-tests, offline demo | Deterministic scripted outputs (valid, invalid, timeout, 429, slow) | `FAKE` provider, always registered, never selectable for production agents unless `DEMO_MODE=true` |

**New bootstrap variables** (additions to the Phase 1 list `LLM_PROVIDER`, `LLM_MODEL`, `LLM_API_KEY`, `LLM_BASE_URL`): `LLM_ECONOMICAL_MODEL` (optional), `LLM_FALLBACK_PROVIDER` / `LLM_FALLBACK_MODEL` / `LLM_FALLBACK_API_KEY` / `LLM_FALLBACK_BASE_URL` (optional, OpenAI-compatible cross-provider fallback). As in Phase 1, env vars only bootstrap the registry; afterwards the database is the source of truth.

Model identifiers are never written into code, prompts or tests. Tests reference registry rows by tier or by the `FAKE` provider.

## 2. Fallback chains (seed)

| Agent group | Primary | Fallback 1 | Fallback 2 |
|---|---|---|---|
| Evaluators, duplicate-adjudicator, improvement-synthesizer | REASONING | ECONOMICAL | Cross-provider model, if configured |
| category-classifier, synthesis-agent | ECONOMICAL | REASONING | Cross-provider model, if configured |

When every model fails: classification → signals only; evaluation → heuristic evaluator (report status `HEURISTIC`); synthesis → template; duplicate adjudication → conservative rule (vector score only, never "potential duplicate"); suggestions → template suggestions from rubric gaps. Each is labelled in the UI (Phase 1 ai-architecture §7.1).

## 3. Required capabilities per use

| Use | Structured output | System prompt | Temperature | Min context | Max output |
|---|---|---|---|---|---|
| Evaluator agent | Required (`TOOL_USE` or `JSON_SCHEMA` preferred; `JSON_PROMPT` allowed with strict parsing) | Preferred | Required (0–1) | 16k | 1,500 |
| category-classifier | Required | Preferred | Required (0) | 8k | 600 |
| synthesis-agent | Required | Preferred | Optional | 32k (all agent results) | 1,500 |
| duplicate-adjudicator | Required | Preferred | Required (0) | 16k | 2,000 |
| improvement-synthesizer | Required | Preferred | Optional | 32k | 2,500 |

Compatibility validation (Phase 1 agent-model-management §5) rejects an assignment that fails any "Required" cell with `422 MODEL_INCOMPATIBLE`.

**Prompt size estimate (evaluator):** framing ≈ 700 tokens + instructions ≤ 2,000 + rubric for ≤ 3 criteria ≈ 600 + idea ≤ 1,500 + context sources ≤ 1,500 ≈ 6,300 tokens. × 1.2 safety margin ≈ 7,600 → a 16k-context model passes.

## 4. Parameters (seed values)

| Agent group | temperature | maxOutputTokens | Timeout per attempt | Retries per model |
|---|---|---|---|---|
| Evaluators | 0.2 | 1,500 | 30 s | 2 |
| category-classifier | 0 | 600 | 20 s | 1 |
| synthesis-agent | 0.2 | 1,500 | 30 s | 1 |
| duplicate-adjudicator | 0 | 2,000 | 30 s | 1 |
| improvement-synthesizer | 0.3 | 2,500 | 45 s | 1 |

Parameters a model does not declare support for are never sent (e.g. temperature on a model without it); validation rejects them at configuration time.

## 5. Rate limits and concurrency

| Setting | Seed | Rule |
|---|---|---|
| `orchestrator.concurrency` | 4 | Max agents running at once per run |
| `ai_providers.rate_limit_rpm` | 50 (Anthropic bootstrap row) | Token bucket per provider; admin sets it to the account's real limit |
| Retry backoff | 1 s, 3 s + jitter | Only on retriable errors (timeout, 429, 5xx) |
| 429 handling | Honour `retry-after` if ≤ 10 s, else move to the next model | |
| Circuit breaker | Open after 5 consecutive failures or ≥ 50% failures in 15 min; half-open after 60 s | Per model |
| Run timeout | 120 s | Stragglers cancelled and marked failed (timeout) |

Load check for the demo: one submission = 1 classifier + up to 6 evaluators + 1 synthesis + 1 adjudication + 1 suggestions ≈ 10 calls. Seeding 7 ideas ≈ 70 calls, which fits within 50 rpm in about 2 minutes with concurrency 4.

## 6. Pricing and cost tracking

- Pricing per model (`inputPerMillion`, `outputPerMillion`, `currency`, `asOf`) is **entered by the admin from the provider's current price list**. The seed does not invent prices: bootstrap models start with pricing empty, and costs show "n/a" until it is entered.
- Each usage log row stores a snapshot of the price used, so later edits do not rewrite history.
- Costs are always labelled **estimated** and shown in the admin currency only (no FX conversion; the pricing currency is shown as entered).
- Plan preview shows the estimated cost: Σ over planned agents (estimated input tokens × input price + maxOutputTokens × 0.6 × output price).

## 7. Credentials

| Rule | Detail |
|---|---|
| Default source | `ENV`: provider row stores the variable **name** (`ANTHROPIC_API_KEY`), never the value |
| Optional source | `ENCRYPTED_DB` via write-only endpoint; requires `SECRETS_ENCRYPTION_KEY` (32 bytes, base64); disabled if absent |
| Exposure | No API response, log line or audit entry contains a credential; responses show only `credentialConfigured` and `credentialUpdatedAt` |
| Missing key at boot | Platform starts; models without a resolvable credential show availability `DOWN` with reason "credential missing"; AI runs use fallbacks; the admin dashboard shows a banner |

## 8. Model selection rules (business)

| # | Rule |
|---|---|
| MC-01 | Every active agent version has a primary model that is ENABLED, on an enabled provider, with a resolvable credential, and compatible. |
| MC-02 | Fallback chains have at most 3 entries, are distinct, exclude the primary and may cross providers. |
| MC-03 | Disabling a model is allowed while agents use it; those agents use their next fallback, and the agent dashboard lists agents with no available model. |
| MC-04 | A model referenced by any agent version (current or historical) cannot be hard-deleted; it can only be disabled. |
| MC-05 | Changing an agent's model creates a new agent version (Phase 1 rule); the change note is required. |
| MC-06 | The same agent can be tested against a different model before switching: the test endpoint accepts a draft version with the candidate model. |
| MC-07 | Employees never see model identifiers, tokens or costs; reviewers with `ai:execution_details` see the model per agent; admins see everything. |
| MC-08 | The embedding model stays environment-configured (`EMBEDDING_PROVIDER`, `EMBEDDING_MODEL`); changing it requires re-embedding all ideas (`npm run ai:reembed`) because vector dimensions differ. |
