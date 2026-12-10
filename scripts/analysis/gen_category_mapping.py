"""Generates category-mapping.md from ai-config.json. Usage: gen_category_mapping.py <json> <out.md>"""
import json, sys
cfg = json.load(open(sys.argv[1]))
ag = {a["slug"]: a for a in cfg["agents"]}
ev = [a for a in cfg["agents"] if a["kind"] == "EVALUATOR"]
AB = {"BUSINESS_IMPACT": "BI", "FEASIBILITY": "FE", "COST_EFFORT": "CE", "STRATEGIC_ALIGNMENT": "SA", "TECHNICAL_COMPLEXITY": "TC", "RISK_LEVEL": "RL"}
o = []; w = o.append
w("# Category Mapping\n")
w("Phase 2 — Information Gathering · Draft for approval · 2026-12-08  ")
w("Builds on: [ai-orchestration-architecture.md §3–4](../01-architecture/ai-orchestration-architecture.md), [agent-model-management.md §6](../01-architecture/agent-model-management.md), decision 4 (Security & Compliance added)  ")
w("Machine-readable form: `seed-spec/ai-config.json` (tables generated from it).\n")
w("## 1. Categories\n")
w("| # | Code | Name | Description (fed to the classifier) | Keywords (signals stage) | Department priors | Default for departments | Selection mode | Mandatory criteria |")
w("|---|---|---|---|---|---|---|---|---|")
for i, c in enumerate(cfg["categories"], 1):
    pri = ", ".join(f"{k} {v}" for k, v in c["departmentPriors"].items()) or "—"
    w(f"| {i} | `{c['code']}` | {c['name']} | {c['description']} | {', '.join(c['keywords'])} | {pri} | {', '.join(c['defaultFor']) or '—'} | {c['selectionMode']} | {', '.join(AB[k] for k in c['mandatoryCriteria'])} |")
w("\nAll eight start in `AUTOMATIC` mode. An admin can switch a category to `HYBRID` (runs wait for an authorised user to confirm the agents). `MANUAL` is a per-run choice, not a category setting (Phase 1 constraint). Every seeded department has a default category (used in the uncertainty fallback); a department added later without one falls back to the highest-scoring signal category.\n")
w("**Mandatory criteria** = criteria that the category's MANDATORY agents must cover as PRIMARY. The admin screen validates this and warns on gaps; at run time, global coverage fill still guarantees every weighted criterion.\n")
w("## 2. Category → agent mapping matrix\n")
w("M = MANDATORY (always runs, never trimmed) · D = DEFAULT (runs unless trimmed by the agent limit) · O = OPTIONAL (offered as a suggested extra in HYBRID/MANUAL only) · B = baseline (runs for every idea).\n")
cats = cfg["categories"]
w("| Agent | " + " | ".join(c["name"] for c in cats) + " |")
w("|---|" + "---|" * len(cats))
for a in ev:
    cells = []
    for c in cats:
        r = c["agents"].get(a["slug"])
        cells.append({"MANDATORY": "**M**", "DEFAULT": "D", "OPTIONAL": "O"}.get(r, "B" if a.get("baseline") else ""))
    w(f"| `{a['slug']}` | " + " | ".join(cells) + " |")
w("\n### 2.1 Differences from the enhancement request's suggested table\n")
w("| Request suggestion | Seeded mapping | Why |\n|---|---|---|")
for r in [
 ("Development: Developer, Architect, QA, Security", "Developer **M**, QA **M**, Architect D, Security D, Performance O", "QA made mandatory so every software idea gets a testability and regression-risk view (the PDF's sample is dominated by engineering-process ideas)"),
 ("Infrastructure: DevOps, Cloud Architect, Security, FinOps", "DevOps **M**, FinOps **M**, Cloud Architect D, Security D, Performance O", "FinOps mandatory: infrastructure ideas almost always carry cost claims (IDEA-003's 25%)"),
 ("Database: DBA, Performance, Security", "DBA **M**, Security **M**, Performance D", "Matches the request; Security mandatory as in the Phase 1 example"),
 ("(PII example lists Security)", "Security & Compliance: Security **M**, Compliance **M**, Risk D, DBA O", "New 8th category (decision 4)"),
 ("HR: HR Operations, Compliance, Business", "HR Operations **M**, Compliance **M**, Business Impact D (also baseline), Employee Experience O", "Compliance mandatory: HR data is personal data"),
 ("Finance: Financial Analyst, Risk, Compliance", "Financial Analyst **M**, Risk D, Compliance D", "As requested"),
 ("Marketing: Marketing Strategist, Market Research, Business", "Marketing Strategist **M**, Market Research D, Business Impact D (also baseline)", "As requested"),
 ("Administration: Operations, Cost Optimization, Employee Experience", "Operations **M**, Cost Optimization **M**, Employee Experience D", "Cost Optimization mandatory so Cost/effort has a PRIMARY specialist"),
]:
    w(f"| {r[0]} | {r[1]} | {r[2]} |")
w("\n\"Business\" in the request is the `business-impact-agent`, which is also the baseline agent. Where it is mapped to a category it still runs only once (de-duplication).\n")
w("## 3. Coverage matrix (categories × criteria, MANDATORY agents only)\n")
w("Shows which criteria a category covers with a PRIMARY specialist before baseline and coverage fill. The baseline `business-impact-agent` adds BI, SA and CE for every idea; coverage fill adds Solution Architect (FE, TC) or Risk (RL) when still missing.\n")
crit = [c["code"] for c in cfg["criteria"]]
w("| Category | " + " | ".join(AB[k] for k in crit) + " |")
w("|---|" + "---|" * len(crit))
for c in cats:
    mand = [s for s, r in c["agents"].items() if r == "MANDATORY"]
    row = []
    for k in crit:
        cov = [s.replace("-agent", "") for s in mand if ag[s]["criteria"].get(k) == "PRIMARY"]
        row.append(", ".join(cov) if cov else "· (baseline)" if k in ("BUSINESS_IMPACT", "STRATEGIC_ALIGNMENT", "COST_EFFORT") else "· (fill)")
    w(f"| {c['name']} | " + " | ".join(row) + " |")
w("\n`· (fill)` = covered at run time by coverage fill unless a selected DEFAULT agent already covers it. Example: Finance + HR (IDEA-005) has no PRIMARY technical-complexity coverer, so Solution Architect is added with reason `coverage: TECHNICAL_COMPLEXITY`.\n")
w("## 4. Classification rules\n")
w("| # | Rule | Value |\n|---|---|---|")
for i, r in enumerate([
 ("Inputs", "Title, description, problem statement, proposed solution, expected impact, submitter's department, optional submitter hints"),
 ("Signals score", "0.5 × embedding similarity to the category description + 0.3 × keyword match ratio (any keyword hit in title counts double) + department prior (max 0.3) + 0.1 hint bonus; clipped to 0–1. In lexical-fallback mode the embedding term uses the glossary-normalised TF-IDF similarity"),
 ("Combination", "`finalConfidence = 0.6 × LLM + 0.4 × signals` (`classification.llm_weight`); signals only when the classifier is unavailable (`SIGNALS_ONLY`)"),
 ("Inclusion", "Every category with final confidence ≥ 0.55, max 3; highest is primary"),
 ("Uncertain", "No category ≥ 0.55, or top two within 0.10 and both < 0.70 → `UNCERTAIN`: include top two + department default category; run upgraded to HYBRID (auto-start after 24 h)"),
 ("Hints", "Submitter hints are a bonus signal only; never forced"),
 ("Manual override", "`ai:classify` users replace categories with a reason (≥ 10 chars); active MANUAL assignments suppress AI classification on later automatic runs unless re-classification is requested"),
 ("Department default", "If classification returns nothing usable (e.g. both stages failed), the department's default category is used and the report states `classification: department default`"),
], 1):
    w(f"| CL-{i:02d} | {r[0]} | {r[1]} |")
w("\n## 5. Expected routing of the sample ideas\n")
w("See [sample-data-analysis.md §5](sample-data-analysis.md) for the routed agent list of each sample idea (verified by simulation). Summary: 001 Infrastructure + Development · 002 Development + Infrastructure · 003 Infrastructure · 004 Database + Development · 005 Finance + HR · 006 Administration · 007 Database + Security & Compliance + Development · 008 Development (low confidence).\n")
w("## 6. Change rules\n")
w("- Mapping changes take effect for **new** runs only; each run stores the reasons it used.")
w("- Removing a MANDATORY mapping that leaves a category's mandatory criterion uncovered shows a warning listing affected criteria; saving requires confirmation.")
w("- A category with active idea assignments cannot be hard-deleted (`409 CATEGORY_IN_USE`); deactivate instead.")
w("- Adding a category requires description, at least 3 keywords and at least one MANDATORY agent.")
open(sys.argv[2], "w").write("\n".join(o) + "\n"); print("ok")
