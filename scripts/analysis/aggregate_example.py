"""Worked example of the Phase 1 aggregation rules (ai-orchestration-architecture.md §6)
with ILLUSTRATIVE agent ratings for IDEA-004. Not AI output; used to document the arithmetic.
"""
W = {"BUSINESS_IMPACT": (30, True), "FEASIBILITY": (20, True), "COST_EFFORT": (15, True),
     "STRATEGIC_ALIGNMENT": (15, True), "TECHNICAL_COMPLEXITY": (10, False), "RISK_LEVEL": (10, False)}
AUTH = {"P": 1.0, "S": 0.5}
# agent -> {criterion: (rating, role, grounded)}
R = {
  "dba-agent":             {"FEASIBILITY": (4, "P", True), "RISK_LEVEL": (2, "P", True), "TECHNICAL_COMPLEXITY": (3, "S", True)},
  "security-agent":        {"RISK_LEVEL": (3, "P", True), "FEASIBILITY": (4, "S", True)},
  "developer-agent":       {"FEASIBILITY": (4, "P", True), "TECHNICAL_COMPLEXITY": (3, "P", True), "COST_EFFORT": (4, "S", True)},
  "qa-agent":              {"RISK_LEVEL": (2, "P", True), "FEASIBILITY": (3, "S", False), "TECHNICAL_COMPLEXITY": (2, "S", True)},
  "solution-architect-agent": {"FEASIBILITY": (5, "P", True), "TECHNICAL_COMPLEXITY": (3, "P", True), "STRATEGIC_ALIGNMENT": (4, "S", True)},
  "business-impact-agent": {"BUSINESS_IMPACT": (4, "P", True), "STRATEGIC_ALIGNMENT": (4, "P", True), "COST_EFFORT": (4, "P", True)},
}
rows, tot, totw, lo, hi = [], 0, 0, 0, 0
for k, (w, hib) in W.items():
    c = [(a, *v[k]) for a, v in R.items() if k in v]
    ratings = [r for _, r, _, _ in c]
    if k == "RISK_LEVEL":
        rating = max(r for _, r, role, _ in c if role == "P")
    else:
        num = sum(AUTH[role] * (1 if g else 0.6) * r for _, r, role, g in c)
        den = sum(AUTH[role] * (1 if g else 0.6) for _, r, role, g in c)
        rating = round(num / den, 1)
    score = (rating - 1) * 25
    eff = score if hib else 100 - score
    tot += w * eff; totw += w
    f = lambda r: (r - 1) * 25 if hib else 100 - (r - 1) * 25
    if k == "RISK_LEVEL":  # conservative rule: range uses min/max of PRIMARY ratings
        pr = [r for _, r, role, _ in c if role == "P"]; ratings = pr
    lo += w * min(f(min(ratings)), f(max(ratings))); hi += w * max(f(min(ratings)), f(max(ratings)))
    spread = max(ratings) - min(ratings)
    rows.append((k, ", ".join(f"{a.split('-agent')[0]} {r}x{AUTH[role]}{'' if g else '(ungrounded)'}" for a, r, role, g in c), rating, score, eff, w, round(w * eff / 100, 1), spread))
for r in rows:
    print(f"| {r[0]} | {r[1]} | {r[2]} | {r[3]:.1f} | {r[4]:.1f} | {r[5]} | {r[6]} | spread {r[7]}{' CONFLICT' if r[7] >= 2 else ''} |")
print(f"overall = {tot/totw:.1f}; range {lo/totw:.1f}-{hi/totw:.1f}")
