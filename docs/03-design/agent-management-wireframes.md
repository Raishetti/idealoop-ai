# Agent Management Wireframes

Phase 3 — Design · Draft for approval · 2026-12-08
Covers enhancement §9 A (agent dashboard), B (agent configuration), D (category configuration) and the evaluation-side screens E (evaluation details, execution). Model screens: [model-management-wireframes.md](model-management-wireframes.md). High-fidelity versions of S-30, S-32 and S-35 are on the Design canvas.

Wireframes are low fidelity: layout, content and behaviour only. Values are illustrative.

## W-1 Agent dashboard (S-30)

```text
AI agents                                                    [ New agent ]
──────────────────────────────────────────────────────────────────────────
┌ Total agents ┐ ┌ Active ┐ ┌ Inactive ┐ ┌ Categories covered ┐ ┌ Executions 30 d ┐ ┌ Avg response ┐ ┌ Failure rate ┐
│ 23           │ │ 23     │ │ 0        │ │ 8 of 8             │ │ 412             │ │ 7.4 s (p95 14)│ │ 2.1 %        │
│ 19 eval · 4 sys│ └────────┘ └──────────┘ └────────────────────┘ └─────────────────┘ └──────────────┘ └──────────────┘
Needs attention                                    Recent failures
┌──────────────────────────────────────────┐       ┌───────────────────────────────────────┐
│ ⚠ Performance agent trimmed in 64 % of    │       │ 14:02 Security · IDEA-005 · timeout    │
│   its runs (agent limit 6)  [Adjust limit]│       │   → succeeded on fallback model        │
│ ⚠ Pricing missing for 1 model [Add price] │       │ 11:47 DBA · IDEA-007 · invalid output  │
└──────────────────────────────────────────┘       │   → repaired                           │
                                                   └───────────────────────────────────────┘
Agents   [Search…] [Kind ▾] [Status ▾] [Category ▾]
┌──────────────────────────┬──────┬────────┬─────┬────────────────┬──────────────┬──────┬────────┬──────┐
│ Agent                    │ Kind │ Status │ Ver │ Model          │ Categories   │ Runs │ Avg    │ Fail │
├──────────────────────────┼──────┼────────┼─────┼────────────────┼──────────────┼──────┼────────┼──────┤
│ Business Impact (baseline)│ Eval │ ● Active│ v1 │ Reasoning tier │ all          │ 61   │ 6.8 s  │ 0 %  │
│ Security                 │ Eval │ ● Active│ v2 │ Reasoning tier │ Dev, Infra, DB, Sec │ 44 │ 8.1 s │ 4.5 %│
│ …                        │      │        │     │                │              │      │        │      │
└──────────────────────────┴──────┴────────┴─────┴────────────────┴──────────────┴──────┴────────┴──────┘
```

Behaviour: tiles link to filtered lists; "Needs attention" is computed (trim rate > 50 %, failure rate > 10 %, no available model, missing pricing, untested draft older than 7 days). Reviewers and committee see a read-only version without cost.

## W-2 Agent configuration (S-32)

```text
AI agents / Security agent                                   ● Active · v2 published 6 Dec
[ Overview ] [ Configuration ] [ Versions (2) ] [ Executions ] [ Test ]
──────────────────────────────────────────────────────────────────────────────────────────
Draft v3 (unsaved changes)                         [ Discard draft ] [ Save draft ] [ Publish v3 ]
┌ Sections ───────┐ ┌───────────────────────────────────────────────────────────────────┐
│ Identity        │ │ Responsibilities                                                  │
│ Instructions  ● │ │ ┌───────────────────────────────────────────────────────────────┐ │
│ Criteria        │ │ │ Assess security risks: access control, secrets, data exposure… │ │
│ Context & output│ │ └───────────────────────────────────────────────────────────────┘ │
│ Model & execution│ │ System instructions                                    412/8000  │
│ Categories      │ │ ┌───────────────────────────────────────────────────────────────┐ │
└─────────────────┘ │ │ You are an application and infrastructure security engineer…  │ │
                    │ └───────────────────────────────────────────────────────────────┘ │
                    │ ⓘ Output format and safety rules are added by the platform.       │
                    └───────────────────────────────────────────────────────────────────┘
```

Sections:

| Section | Fields | Validation shown inline |
|---|---|---|
| Identity | Name, slug (read-only after creation), description, kind (read-only), baseline toggle, priority 1–100 | Last baseline cannot be turned off |
| Instructions | Responsibilities (20–1000), system instructions (50–8000) | Warning if instructions mention an output format |
| Criteria | Each of the 6 criteria: not used / Supporting / Primary | ≥ 1 criterion; warns if removing makes the agent no longer the coverage agent |
| Context & output | Context sources (checkboxes; Idea and Rubric locked on), output schema (select from registry), custom findings (≤ 5 rows: key, label, type, required) | Key format; schema fits kind |
| Model & execution | ModelChainEditor (primary + up to 3 fallbacks) with compatibility result per model; temperature (only if supported, within range); max output tokens; timeout 5–120 s; retries 0–3 | `MODEL_INCOMPATIBLE` reasons per model |
| Categories | Category list with role select (Mandatory / Default / Optional / not mapped) — edits the mapping, not the version | Warning if a category loses mandatory-criterion coverage |

Publishing: modal asks for a change note, shows the VersionDiff against v2 and the last test result for this draft. "Publish v3" disabled until a test passed (admin override with reason, audit-logged).

### W-2a Versions tab

```text
Versions
v3  Draft      by Admin · 8 Dec  "Switch primary to economical model for cost"   [ Compare with v2 ]
v2  Published  by Admin · 6 Dec  "Added data classification custom field"        [ Compare ] [ Used by 44 runs ]
v1  Superseded by Seed  · 1 Dec  "Initial version"                                [ Compare ] [ Used by 12 runs ]
```

Compare opens VersionDiff side by side. "Used by n runs" links to those evaluations, which keep rendering with the version they used.

### W-2b Test tab

```text
Test the draft (v3)
Idea  ( ) Sample idea [ IDEA-007 Automated PII Masking ▾ ]   ( ) Free text [ … ]
Version [ v3 draft ▾ ]                                              [ Run test ]
──────────────────────────────────────────────────────────────────────────────
✓ Valid output · model: economical tier · 5.2 s · 2,940 in / 640 out tokens · est. ₹0.31
Risk level  4  "Masking pipelines that miss free-text columns…"  evidence ✓ grounded
Findings …  Risks …  Recommendations …
▸ Raw output (JSON)       ▸ Validation details (0 errors, 1 warning)
```

### W-2c Executions tab

Filterable table: time, idea, run, outcome, model used, attempts, latency, tokens; purpose filter (evaluation / test). Row → attempt detail drawer.

## W-3 Category configuration (S-35)

```text
Categories                                                     [ New category ]
┌ Categories ─────────────┐ ┌ Database ───────────────────────────────────────────┐
│ Development   5 agents  │ │ Description  [Databases and data stores: schemas, …] │
│ Infrastructure 5        │ │ Keywords     [sql] [database] [migration] [+]        │
│ ▸ Database    3         │ │ Department priors  DBA 0.30  [+ add]                 │
│ Security & Compl. 4     │ │ Default for  DBA                                     │
│ HR            4         │ │ Selection    (•) Automatic  ( ) Hybrid (confirm agents)│
│ Finance       3         │ │ Mandatory criteria  [Feasibility] [Risk level]       │
│ Marketing     3         │ │ Agents                                               │
│ Administration 3        │ │  DBA agent          [Mandatory ▾]                    │
└─────────────────────────┘ │  Security agent     [Mandatory ▾]                    │
                            │  Performance agent  [Default ▾]                      │
                            │  [+ Add agent]                                       │
                            │ ✓ Mandatory criteria covered by mandatory agents     │
                            │                             [ Cancel ] [ Save ]      │
                            └──────────────────────────────────────────────────────┘
[ Coverage matrix ]  categories × criteria  |  categories × agents
           BI     FE        CE        SA      TC        RL
Develop.   base   developer base      base    developer qa
Infra.     base   devops    finops    base    devops    · fill
…
```

Behaviour: matrix cells show PRIMARY coverers among MANDATORY agents; "· fill" means coverage fill at run time; a mandatory criterion with no coverer is a warning cell. Saving a mapping that leaves a gap requires confirmation. Changes apply to new runs only (note under Save).

## W-4 Evaluation execution and results (S-12, S-14)

### W-4a Live run (S-12)

```text
✓ Idea submitted — IDEA-004 AI-Assisted Database Migration Reviewer
 ①Categories ✓  ②Specialists selected ✓  ③Specialists working…  ④Combining
 Categories: Database (86 %, primary) · Development (71 %)     why?
 ┌──────────────────────────────────────────────────────────────┐
 │ ◎ DBA agent            ✓ 6.1 s                                │
 │ ◎ Security agent       ✓ 7.9 s   (retried on fallback model)  │  ← model shown to R/C/A only
 │ ◎ Developer agent      ◌ working… 5 s                         │
 │ ◎ QA agent             ◌ working…                             │
 │ ◎ Solution Architect   ○ waiting                              │
 │ ◎ Business Impact      ✓ 5.4 s                                │
 │ Performance agent — not run (agent limit) ⓘ                   │
 └──────────────────────────────────────────────────────────────┘
 You can leave this page; we'll notify you when the evaluation is ready.
```

### W-4b Evaluation tab (S-14)

```text
[Overview] [Criteria] [Specialists 6] [Consolidated] [Transparency]
┃ AI · Multi-agent · 6 specialists · v1 · 8 Dec 14:03
┃ 71.5  ▕▔▔▔▔▔▔▔▔▔▔▔▔▔[███▌██]▔▔▔▔▕  Medium confidence · likely 65–80
┃ Status: Complete · Completeness 100 % (6/6 specialists, 6/6 criteria)
┃ Categories: Database ★ · Development     [Change categories]
┃ Overall assessment: "A well-scoped assistive tool that shifts migration checks left…"
┃ ⚠ Specialists disagree on Feasibility (QA 3 vs Architect 5)   [See both views]
Criteria
 Business impact  30 %  ████░  4.0  "Quantified 40 % faster reviews, fewer hotfixes…"   ▸
 Feasibility      20 %  ████▏ 4.2  ⚠ conflict                                         ▸
 …
                                       [Re-run evaluation] [Compare versions]   (authorised)
```

Specialists tab: SpecialistGrid (one card per agent: name, "why selected", criterion ratings, top 2 findings, status). Consolidated tab: combined findings with source chips, conflicts, risk register, final recommendations, improvement opportunities (link to Suggestions). Transparency tab (R/C/A): plan and exclusions with reasons, attempts table (agent, model, start, duration, outcome), timestamps, retries; admins also see tokens and estimated cost.

### W-4c Partial result

```text
┌ ⚠ Partial evaluation ───────────────────────────────────────────────────┐
│ 5 of 6 specialists completed. Security agent failed (timeout on all     │
│ models). Risk level has no specialist view; the score excludes it.      │
│                                              [ Retry Security agent ]   │
└─────────────────────────────────────────────────────────────────────────┘
71.0 (partial)  ▕┄┄┄┄┄┄┄┄[██████████]┄┄┄┄▕  Low confidence · likely 58–82     (dashed = partial)
```

### W-4d Agent selection dialog (S-14b, HYBRID/MANUAL)

```text
Choose specialists for IDEA-001                                       Limit 10
Mandatory                        Default                       Suggested extras
[🔒✓] DevOps (Infra)              [✓] Security (Infra, Dev)     [ ] Performance
[🔒✓] FinOps (Infra)              [✓] Cloud Architect           
[🔒✓] Developer (Dev)             [✓] Solution Architect        
[🔒✓] QA (Dev)                                                  
[🔒✓] Business Impact (baseline)                               
Coverage  BI ✓  FE ✓  CE ✓  SA ✓  TC ✓  RL ✓        Estimate: 9 calls · ~40 s · est. ₹3.10
Reason  [Missing perspective ▾]  [Cloud cost view needed for idle teardown……]   2 re-runs left today
                                                   [ Cancel ] [ Start evaluation ]
```

Removing a locked agent opens an inline acknowledgement: "Risk level will have no specialist view. The report will be marked Reduced scope." + reason field.
