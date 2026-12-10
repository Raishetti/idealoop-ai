# Evaluation Criteria

Phase 2 — Information Gathering · Draft for approval · 2026-12-08
Builds on: [ai-orchestration-architecture.md §6](../01-architecture/ai-orchestration-architecture.md), [ai-architecture.md §4](../01-architecture/ai-architecture.md), decision 5 (2026-12-08)

This document fixes the six central criteria, their full 1–5 rubrics, weights, direction, coverage agents and aggregation parameters. It ends with a worked example of the aggregation arithmetic.

## 1. Criteria catalogue

| Order | Code | Name | Weight | Higher is better? | Coverage agent | PDF criterion? |
|---|---|---|---|---|---|---|
| 1 | `BUSINESS_IMPACT` | Business impact | 30 | Yes | business-impact-agent | Yes |
| 2 | `FEASIBILITY` | Feasibility | 20 | Yes | solution-architect-agent | Yes |
| 3 | `COST_EFFORT` | Cost / effort | 15 | Yes (5 = cheap and fast) | business-impact-agent | Yes |
| 4 | `STRATEGIC_ALIGNMENT` | Strategic alignment | 15 | Yes | business-impact-agent | Yes |
| 5 | `TECHNICAL_COMPLEXITY` | Technical complexity | 10 | **No** (5 = most complex) | solution-architect-agent | Added (enhancement §1) |
| 6 | `RISK_LEVEL` | Risk level | 10 | **No** (5 = highest risk) | risk-agent | Added (enhancement §1) |

Weights total 100 (enforced). Admins can change weights, descriptions and rubrics in Evaluation Configuration. Every evaluation stores a snapshot of the weights it used, so later changes never re-score history.

## 2. Rubrics

Each rating must be justified with evidence quoted from the idea. If the idea lacks the information, the agent states its assumption and lowers `informationSufficiency`; it does not invent facts.

### 2.1 Business impact — *how much value if it works*

| Rating | Anchor |
|---|---|
| 1 | Benefit vague or limited to the comfort or convenience of a few people |
| 2 | Small benefit for one team, not quantified |
| 3 | Measurable benefit for one team or one process |
| 4 | Quantified benefit for several teams or a key business process (delivery, billing, release) |
| 5 | Quantified, significant benefit across several teams, or materially reduces regulatory or financial risk |

Guidance: an unquantified claim cannot exceed 3 unless the benefit is self-evident (e.g. regulatory exposure). Claims such as "100% compliance" are treated as ambitions, not evidence.

### 2.2 Feasibility — *can it be done here*

| Rating | Anchor |
|---|---|
| 1 | Unclear mechanism, unproven technology or blocked by major dependencies |
| 2 | Plausible mechanism but depends on approvals, data access or technology the organisation does not have |
| 3 | Achievable with known technology but with notable unknowns or dependencies |
| 4 | Clear mechanism with mature technology; minor dependencies (e.g. one integration, one approval) |
| 5 | Clear mechanism using mature, available tools; few dependencies |

Do not judge size here (that is Cost/effort) or intricacy (that is Technical complexity).

### 2.3 Cost / effort — *how long and how expensive* (5 = cheapest)

| Rating | Anchor |
|---|---|
| 1 | Multi-quarter effort, significant spend or new infrastructure |
| 2 | One to two quarters for a team, or notable licence/infrastructure spend |
| 3 | Several weeks for a small team, moderate spend |
| 4 | Two to four weeks for one or two people, low spend |
| 5 | Days to a couple of weeks, negligible spend, reuses existing systems |

Agents with this criterion may add an `effortEstimate` (person-weeks range, cost band). The report shows the envelope across agents, never a single figure.

### 2.4 Strategic alignment — *does it advance active themes*

Seeded themes: Engineering productivity · Cloud cost optimisation · Data privacy & compliance · Client delivery excellence · Employee experience.

| Rating | Anchor |
|---|---|
| 1 | No link to any active theme |
| 2 | Weak or incidental link to one theme |
| 3 | Indirectly supports one theme |
| 4 | Directly advances one theme |
| 5 | Directly advances two or more themes |

The agent must name the theme(s); a rating ≥ 3 without a named theme fails semantic validation.

### 2.5 Technical complexity — *how intricate the solution is* (5 = most complex; inverted in the score)

| Rating | Anchor |
|---|---|
| 1 | Configuration, purchase or a small script |
| 2 | A small tool or bot using well-known APIs |
| 3 | A new service or integration with known patterns |
| 4 | Several integrations, or non-trivial reliability/performance requirements |
| 5 | Novel algorithms, many integrations or hard non-functional requirements |

Non-software ideas (e.g. IDEA-006) are rated on operational intricacy (installation, upkeep), usually 1.

### 2.6 Risk level — *risk of doing it* (5 = highest; inverted in the score)

| Rating | Anchor |
|---|---|
| 1 | Negligible and easily reversible |
| 2 | Minor risks, easily mitigated |
| 3 | Moderate risks with known mitigations |
| 4 | Significant security, compliance, data or operational risk needing explicit controls |
| 5 | Serious risk; could cause a breach, regulatory issue or major outage if done badly |

This is the risk of **implementing** the idea, not the risk the idea removes. A PII-masking idea reduces organisational risk (counted in Business impact) but still carries implementation risk (missed columns).

## 3. Double-counting control

Three criteria overlap in everyday language. Agents are instructed to keep them apart, and the semantic validator rejects rationales that justify one criterion with another's reasoning only (detected by keyword checks on the rationale, warning level).

| Question | Criterion |
|---|---|
| *Whether* it can be done here | Feasibility |
| *How intricate* it is to build | Technical complexity |
| *How long and how much money* | Cost / effort |

Each criterion is consolidated **once** from all agents that declare it, weighted by authority (§4). An agent never contributes to a criterion it does not declare.

## 4. Aggregation parameters (system settings)

| Setting | Value | Meaning |
|---|---|---|
| Authority, PRIMARY | 1.0 | Fixed |
| `aggregation.supporting_authority` | 0.5 | Weight of a SUPPORTING contributor |
| `aggregation.ungrounded_factor` | 0.6 | Multiplier for an assessment whose evidence quotes were not found in the idea |
| Rating → score | `(rating − 1) × 25` | 0–100 display scale |
| Inverted criteria | `100 − score` | Technical complexity, Risk level |
| Risk consolidation | `max` over PRIMARY contributors | Conservative rule |
| Conflict threshold | spread ≥ 2 rating points | Flags a criterion |
| Completeness for INSUFFICIENT | criterion coverage < 0.5 | Score hidden |
| Clarity gate | information completeness < 0.4 or most agents `INSUFFICIENT` | Score provisional |

**Phase 2 clarification — score range for Risk level.** Because Risk uses the max of PRIMARY ratings, its range is computed from PRIMARY contributors only (min and max). Other criteria use all contributors. This keeps the range consistent with the rule that produced the point value.

**Information completeness (rule-based, 0–1).** Sum of: description ≥ 120 characters (0.25); problem identifiable — a problem field or a problem phrase in the description (0.2); mechanism identifiable — a solution field or a concrete action verb with an object (0.2); quantified impact (a number with a unit or %) (0.2); specific title (not generic words such as "idea", "app", "improvement", ≥ 3 words) (0.15). Expected: IDEA-008 ≈ 0.2 (gate fires); IDEA-006 ≈ 0.55 (no gate); the other samples ≥ 0.6.

## 5. Worked example (IDEA-004, illustrative ratings)

The ratings below are **invented inputs to show the arithmetic**, not AI output. Computed with `scripts/analysis/aggregate_example.py`. Agents are the six selected for IDEA-004 ([sample-data-analysis.md §5](sample-data-analysis.md)). The QA agent's Feasibility evidence is assumed ungrounded.

| Criterion | Contributors (rating × authority) | Consolidated rating | Score | Effective (inverted if needed) | Weight | Points |
|---|---|---|---|---|---|---|
| Business impact | Business Impact 4×1.0 | 4.0 | 75 | 75 | 30 | 22.5 |
| Feasibility | DBA 4×1.0, Security 4×0.5, Developer 4×1.0, QA 3×0.5 (ungrounded ×0.6), Architect 5×1.0 | 4.2 | 80 | 80 | 20 | 16.0 |
| Cost / effort | Developer 4×0.5, Business Impact 4×1.0 | 4.0 | 75 | 75 | 15 | 11.25 |
| Strategic alignment | Architect 4×0.5, Business Impact 4×1.0 | 4.0 | 75 | 75 | 15 | 11.25 |
| Technical complexity | DBA 3×0.5, Developer 3×1.0, QA 2×0.5, Architect 3×1.0 | 2.8 | 45 | 55 | 10 | 5.5 |
| Risk level | max(DBA 2, Security 3, QA 2) — PRIMARY only | 3 | 50 | 50 | 10 | 5.0 |
| **Overall** | | | | | | **71.5** |

Feasibility arithmetic: (4·1 + 4·0.5 + 4·1 + 3·0.5·0.6 + 5·1) ÷ (1 + 0.5 + 1 + 0.3 + 1) = 15.9 ÷ 3.8 = 4.18 → 4.2.

- **Range:** recomputing with each criterion at its minimum and maximum contributing rating gives **65–80**. The UI shows "Overall 71.5 · likely range 65–80" unless confidence is HIGH.
- **Conflict:** Feasibility spread = 5 − 3 = 2 → flagged; the Architect's and QA's rationales are shown side by side.
- **Confidence:** MEDIUM (there is a conflict on a weighted criterion, so HIGH is excluded).
- **Status:** COMPLETE (all six planned agents succeeded).
- A naive mean of every rating given (20 ratings) would treat SUPPORTING and ungrounded views like specialist ones and dilute the single high-risk finding. The authority-weighted, per-criterion method avoids both.

## 6. Human ratings

Reviewers can optionally rate the same six criteria (`idea_reviews.criterion_ratings`). The review screen shows AI vs. human ratings side by side. Human ratings never change the AI score; they are evidence for the committee and feed Phase 5 agreement checks.
