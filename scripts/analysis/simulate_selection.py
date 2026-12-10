"""Simulates the Phase 1 agent-selection algorithm (ai-orchestration-architecture.md §4.2)
on the Phase 2 configuration, for the expected classification of each sample idea.

Usage: python3 -I simulate_selection.py <ai-config.json> [max_agents]
"""
import json, sys

cfg = json.load(open(sys.argv[1]))
MAX = int(sys.argv[2]) if len(sys.argv) > 2 else 6
agents = {a["slug"]: a for a in cfg["agents"]}
cats = {c["code"]: c for c in cfg["categories"]}
criteria = {c["code"]: c for c in cfg["criteria"]}

# Expected classification per sample idea (category, confidence). Confidence values are
# test fixtures for the simulation, not predictions of model output.
SCENARIOS = {
    "IDEA-001": [("INFRASTRUCTURE", 0.78), ("DEVELOPMENT", 0.66)],
    "IDEA-002": [("DEVELOPMENT", 0.74), ("INFRASTRUCTURE", 0.62)],
    "IDEA-003": [("INFRASTRUCTURE", 0.88)],
    "IDEA-003b (if DEV also matched)": [("INFRASTRUCTURE", 0.88), ("DEVELOPMENT", 0.58)],
    "IDEA-004": [("DATABASE", 0.86), ("DEVELOPMENT", 0.71)],
    "IDEA-005": [("FINANCE", 0.76), ("HR", 0.68)],
    "IDEA-006": [("ADMINISTRATION", 0.90)],
    "IDEA-007": [("DATABASE", 0.82), ("SECURITY_COMPLIANCE", 0.80), ("DEVELOPMENT", 0.57)],
    "IDEA-008": [("DEVELOPMENT", 0.60)],
    "Worst case DEV+INFRA+DB": [("DEVELOPMENT", 0.7), ("INFRASTRUCTURE", 0.65), ("DATABASE", 0.6)],
}

def plan(classes):
    cand, optional = {}, set()
    for code, conf in classes:
        for slug, role in cats[code]["agents"].items():
            if role == "OPTIONAL":
                optional.add(slug); continue
            e = cand.setdefault(slug, {"reasons": [], "protected": False, "score": 0})
            e["reasons"].append(f"{code}:{role}")
            e["protected"] |= role == "MANDATORY"
            e["score"] = max(e["score"], conf * agents[slug]["priority"])
    for slug, a in agents.items():
        if a.get("baseline"):
            e = cand.setdefault(slug, {"reasons": [], "protected": True, "score": 0})
            e["reasons"].append("baseline"); e["protected"] = True
    for k, c in criteria.items():  # coverage fill
        if not any(agents[s]["criteria"].get(k) == "PRIMARY" for s in cand):
            s = c["coverageAgent"]
            e = cand.setdefault(s, {"reasons": [], "protected": True, "score": 0})
            e["reasons"].append(f"coverage:{k}"); e["protected"] = True
    prot = [s for s, e in cand.items() if e["protected"]]
    rest = sorted((s for s, e in cand.items() if not e["protected"]), key=lambda s: -cand[s]["score"])
    slots = max(0, MAX - len(prot))
    keep, dropped = prot + rest[:slots], rest[slots:]
    # check that trimming did not uncover a criterion (protected agents guarantee it, verify)
    uncovered = [k for k in criteria if not any(agents[s]["criteria"].get(k) == "PRIMARY" for s in keep)]
    return keep, dropped, sorted(optional - set(cand)), cand, len(prot) > MAX, uncovered

print(f"max_agents = {MAX}\n")
for idea, classes in SCENARIOS.items():
    keep, dropped, opt, cand, exceeded, unc = plan(classes)
    print(f"{idea}: {' + '.join(c for c,_ in classes)}")
    for s in keep:
        print(f"   RUN  {s:28} {', '.join(cand[s]['reasons'])}")
    for s in dropped:
        print(f"   DROP {s:28} capacity limit ({', '.join(cand[s]['reasons'])})")
    if opt: print(f"   suggested extras (HYBRID only): {', '.join(opt)}")
    print(f"   count={len(keep)} limit_exceeded={exceeded} uncovered={unc or 'none'}\n")

# category validation: mandatory agents cover mandatory criteria as PRIMARY
print("Category validation (mandatory criteria covered PRIMARY by MANDATORY agents):")
for code, c in cats.items():
    mand = [s for s, r in c["agents"].items() if r == "MANDATORY"]
    gaps = [k for k in c["mandatoryCriteria"] if not any(agents[s]["criteria"].get(k) == "PRIMARY" for s in mand)]
    print(f"   {code:20} mandatory={mand} gaps={gaps or 'none'}")
ev = [a for a in cfg["agents"] if a["kind"] == "EVALUATOR"]
print(f"\nEvaluators={len(ev)} System={len(cfg['agents'])-len(ev)}; weights total={sum(c['weight'] for c in cfg['criteria'])}")
mapped = {s for c in cats.values() for s in c["agents"]}
print("Evaluators not mapped to any category:", [a["slug"] for a in ev if a["slug"] not in mapped and not a.get("baseline")])
