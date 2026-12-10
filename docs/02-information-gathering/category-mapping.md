# Category Mapping

Phase 2 — Information Gathering · Draft for approval · 2026-12-08  
Builds on: [ai-orchestration-architecture.md §3–4](../01-architecture/ai-orchestration-architecture.md), [agent-model-management.md §6](../01-architecture/agent-model-management.md), decision 4 (Security & Compliance added)  
Machine-readable form: `seed-spec/ai-config.json` (tables generated from it).

## 1. Categories

| # | Code | Name | Description (fed to the classifier) | Keywords (signals stage) | Department priors | Default for departments | Selection mode | Mandatory criteria |
|---|---|---|---|---|---|---|---|---|
| 1 | `DEVELOPMENT` | Development | Software built or changed by engineering: applications, internal tools, bots, code quality, testing and developer workflow. | code, pull request, unit test, bot, app, api, refactor, developer, testing, automation, repository | DEV 0.3, QA 0.2 | DEV, QA | AUTOMATIC | FE, TC, RL |
| 2 | `INFRASTRUCTURE` | Infrastructure | Environments, CI/CD, cloud resources, containers, deployment and operational tooling. | staging, environment, ci/cd, pipeline, deployment, container, cloud, server, teardown, kubernetes, infrastructure | DEVOPS 0.3 | DEVOPS | AUTOMATIC | FE, CE |
| 3 | `DATABASE` | Database | Databases and data stores: schemas, migrations, queries, performance, backups and data copies between environments. | sql, database, migration, schema, index, table, snapshot, query, alter, backup | DBA 0.3 | DBA | AUTOMATIC | FE, RL |
| 4 | `SECURITY_COMPLIANCE` | Security & Compliance | Protecting systems and data and meeting regulatory or audit obligations: personal data, access control, masking, privacy. | pii, privacy, masking, compliance, audit, security, aadhaar, pan, gdpr, access control, encryption | — | — | AUTOMATIC | RL |
| 5 | `HR` | HR | People processes and HR systems: leave, attendance, hiring, onboarding, policies and HRMS data. | leave, hrms, holiday, attendance, employee records, onboarding, payroll, ooo, policy | HR 0.3, PMO 0.1 | HR | AUTOMATIC | FE, RL |
| 6 | `FINANCE` | Finance | Money flows: billing, invoicing, budgets, cost recovery, financial reporting and revenue protection. | invoice, billing, finance, budget, month-end, revenue, cost recovery, payment | FIN 0.3, PMO 0.15 | FIN, PMO | AUTOMATIC | BI, CE |
| 7 | `MARKETING` | Marketing | Brand, campaigns, market positioning, client-facing communication and market research. | marketing, campaign, brand, customer acquisition, market, social media, lead | — | — | AUTOMATIC | SA |
| 8 | `ADMINISTRATION` | Administration | Facilities, office services, procurement and general administration. | office, facility, pantry, coffee, floor, procurement, furniture, canteen, parking | ADMIN 0.3 | ADMIN | AUTOMATIC | FE, CE |

All eight start in `AUTOMATIC` mode. An admin can switch a category to `HYBRID` (runs wait for an authorised user to confirm the agents). `MANUAL` is a per-run choice, not a category setting (Phase 1 constraint). Every seeded department has a default category (used in the uncertainty fallback); a department added later without one falls back to the highest-scoring signal category.

**Mandatory criteria** = criteria that the category's MANDATORY agents must cover as PRIMARY. The admin screen validates this and warns on gaps; at run time, global coverage fill still guarantees every weighted criterion.

## 2. Category → agent mapping matrix

M = MANDATORY (always runs, never trimmed) · D = DEFAULT (runs unless trimmed by the agent limit) · O = OPTIONAL (offered as a suggested extra in HYBRID/MANUAL only) · B = baseline (runs for every idea).

| Agent | Development | Infrastructure | Database | Security & Compliance | HR | Finance | Marketing | Administration |
|---|---|---|---|---|---|---|---|---|
| `business-impact-agent` | B | B | B | B | D | B | D | B |
| `developer-agent` | **M** |  |  |  |  |  |  |  |
| `solution-architect-agent` | D |  |  |  |  |  |  |  |
| `qa-agent` | **M** |  |  |  |  |  |  |  |
| `security-agent` | D | D | **M** | **M** |  |  |  |  |
| `devops-agent` |  | **M** |  |  |  |  |  |  |
| `cloud-architect-agent` |  | D |  |  |  |  |  |  |
| `finops-agent` |  | **M** |  |  |  |  |  |  |
| `dba-agent` |  |  | **M** | O |  |  |  |  |
| `performance-agent` | O | O | D |  |  |  |  |  |
| `compliance-agent` |  |  |  | **M** | **M** | D |  |  |
| `risk-agent` |  |  |  | D |  | D |  |  |
| `hr-operations-agent` |  |  |  |  | **M** |  |  |  |
| `financial-analyst-agent` |  |  |  |  |  | **M** |  |  |
| `marketing-strategist-agent` |  |  |  |  |  |  | **M** |  |
| `market-research-agent` |  |  |  |  |  |  | D |  |
| `operations-agent` |  |  |  |  |  |  |  | **M** |
| `cost-optimization-agent` |  |  |  |  |  |  |  | **M** |
| `employee-experience-agent` |  |  |  |  | O |  |  | D |

### 2.1 Differences from the enhancement request's suggested table

| Request suggestion | Seeded mapping | Why |
|---|---|---|
| Development: Developer, Architect, QA, Security | Developer **M**, QA **M**, Architect D, Security D, Performance O | QA made mandatory so every software idea gets a testability and regression-risk view (the PDF's sample is dominated by engineering-process ideas) |
| Infrastructure: DevOps, Cloud Architect, Security, FinOps | DevOps **M**, FinOps **M**, Cloud Architect D, Security D, Performance O | FinOps mandatory: infrastructure ideas almost always carry cost claims (IDEA-003's 25%) |
| Database: DBA, Performance, Security | DBA **M**, Security **M**, Performance D | Matches the request; Security mandatory as in the Phase 1 example |
| (PII example lists Security) | Security & Compliance: Security **M**, Compliance **M**, Risk D, DBA O | New 8th category (decision 4) |
| HR: HR Operations, Compliance, Business | HR Operations **M**, Compliance **M**, Business Impact D (also baseline), Employee Experience O | Compliance mandatory: HR data is personal data |
| Finance: Financial Analyst, Risk, Compliance | Financial Analyst **M**, Risk D, Compliance D | As requested |
| Marketing: Marketing Strategist, Market Research, Business | Marketing Strategist **M**, Market Research D, Business Impact D (also baseline) | As requested |
| Administration: Operations, Cost Optimization, Employee Experience | Operations **M**, Cost Optimization **M**, Employee Experience D | Cost Optimization mandatory so Cost/effort has a PRIMARY specialist |

"Business" in the request is the `business-impact-agent`, which is also the baseline agent. Where it is mapped to a category it still runs only once (de-duplication).

## 3. Coverage matrix (categories × criteria, MANDATORY agents only)

Shows which criteria a category covers with a PRIMARY specialist before baseline and coverage fill. The baseline `business-impact-agent` adds BI, SA and CE for every idea; coverage fill adds Solution Architect (FE, TC) or Risk (RL) when still missing.

| Category | BI | FE | CE | SA | TC | RL |
|---|---|---|---|---|---|---|
| Development | · (baseline) | developer | · (baseline) | · (baseline) | developer | qa |
| Infrastructure | · (baseline) | devops | finops | · (baseline) | devops | · (fill) |
| Database | · (baseline) | dba | · (baseline) | · (baseline) | · (fill) | dba, security |
| Security & Compliance | · (baseline) | · (fill) | · (baseline) | · (baseline) | · (fill) | security, compliance |
| HR | · (baseline) | hr-operations | · (baseline) | · (baseline) | · (fill) | compliance |
| Finance | financial-analyst | · (fill) | financial-analyst | · (baseline) | · (fill) | · (fill) |
| Marketing | · (baseline) | · (fill) | · (baseline) | marketing-strategist | · (fill) | · (fill) |
| Administration | · (baseline) | operations | cost-optimization | · (baseline) | operations | operations |

`· (fill)` = covered at run time by coverage fill unless a selected DEFAULT agent already covers it. Example: Finance + HR (IDEA-005) has no PRIMARY technical-complexity coverer, so Solution Architect is added with reason `coverage: TECHNICAL_COMPLEXITY`.

## 4. Classification rules

| # | Rule | Value |
|---|---|---|
| CL-01 | Inputs | Title, description, problem statement, proposed solution, expected impact, submitter's department, optional submitter hints |
| CL-02 | Signals score | 0.5 × embedding similarity to the category description + 0.3 × keyword match ratio (any keyword hit in title counts double) + department prior (max 0.3) + 0.1 hint bonus; clipped to 0–1. In lexical-fallback mode the embedding term uses the glossary-normalised TF-IDF similarity |
| CL-03 | Combination | `finalConfidence = 0.6 × LLM + 0.4 × signals` (`classification.llm_weight`); signals only when the classifier is unavailable (`SIGNALS_ONLY`) |
| CL-04 | Inclusion | Every category with final confidence ≥ 0.55, max 3; highest is primary |
| CL-05 | Uncertain | No category ≥ 0.55, or top two within 0.10 and both < 0.70 → `UNCERTAIN`: include top two + department default category; run upgraded to HYBRID (auto-start after 24 h) |
| CL-06 | Hints | Submitter hints are a bonus signal only; never forced |
| CL-07 | Manual override | `ai:classify` users replace categories with a reason (≥ 10 chars); active MANUAL assignments suppress AI classification on later automatic runs unless re-classification is requested |
| CL-08 | Department default | If classification returns nothing usable (e.g. both stages failed), the department's default category is used and the report states `classification: department default` |

## 5. Expected routing of the sample ideas

See [sample-data-analysis.md §5](sample-data-analysis.md) for the routed agent list of each sample idea (verified by simulation). Summary: 001 Infrastructure + Development · 002 Development + Infrastructure · 003 Infrastructure · 004 Database + Development · 005 Finance + HR · 006 Administration · 007 Database + Security & Compliance + Development · 008 Development (low confidence).

## 6. Change rules

- Mapping changes take effect for **new** runs only; each run stores the reasons it used.
- Removing a MANDATORY mapping that leaves a category's mandatory criterion uncovered shows a warning listing affected criteria; saving requires confirmation.
- A category with active idea assignments cannot be hard-deleted (`409 CATEGORY_IN_USE`); deactivate instead.
- Adding a category requires description, at least 3 keywords and at least one MANDATORY agent.
