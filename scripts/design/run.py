"""Builds artboards into the canvas folder. Usage: python3 run.py <name> [<name>...]  (name = builder module suffix)"""
import importlib, json, sys, datetime
sys.path.insert(0, "/home/claude/canvas_gen")
ROOT = "/home/claude/canvas/project/"
BOARDS = {  # file: (builder, x, y, w, h, title)
 "Main.dc.html": ("main", 0, 0, 1440, 1720, "Idea details — evaluation (S-13/S-14)"),
 "LiveRun.dc.html": ("employee.liverun", 1520, 0, 1440, 980, "Submission and live agent run (S-12)"),
 "CreateIdea.dc.html": ("employee.create", 3040, 0, 1440, 1080, "Create idea with similar-ideas hint (S-10)"),
 "EmployeeHome.dc.html": ("employee.home", 4560, 0, 1440, 900, "Employee dashboard (S-04)"),
 "SimilarCompare.dc.html": ("review.similar", 0, 2100, 1440, 1180, "Similar ideas and compare (S-15/S-15a)"),
 "ReviewDetails.dc.html": ("review.review", 1520, 2100, 1440, 1180, "Review details (S-17/S-18)"),
 "CommitteeDecision.dc.html": ("review.decision", 3040, 2100, 1440, 960, "Committee decision (S-20)"),
 "AgentSelection.dc.html": ("review.selection", 4560, 2100, 1440, 1000, "Agent selection, hybrid mode (S-14b)"),
 "Project.dc.html": ("delivery.project", 0, 3650, 1440, 1180, "Implementation project (S-23)"),
 "Analytics.dc.html": ("delivery.analytics", 1520, 3650, 1440, 1460, "Analytics dashboard (S-24)"),
 "AgentDashboard.dc.html": ("admin.agentdash", 0, 5450, 1440, 1000, "Agent dashboard (S-30)"),
 "AgentConfig.dc.html": ("admin.agentcfg", 1520, 5450, 1440, 1200, "Agent configuration (S-32)"),
 "Models.dc.html": ("admin.models", 3040, 5450, 1440, 1120, "Model management (S-33)"),
 "Categories.dc.html": ("admin.categories", 4560, 5450, 1440, 1320, "Category configuration (S-35)"),
}
def index(names):
    boards = {f: {"x": x, "y": y, "w": w, "h": h, "title": t, "expand": "fill"} for f, (b, x, y, w, h, t) in BOARDS.items() if f in names}
    return {"v": 3, "createdOnFiles": {"v": 1, "at": "2026-12-08T14:50:00Z"}, "title": "IdeaLoop AI — screen mockups",
            "launch": {"view": "canvas"}, "pages": [], "boards": boards, "order": [f for f in BOARDS if f in names],
            "notes": {
              "t1": {"x": 0, "y": -300, "text": "Employee flow: submit, evaluate, improve", "kind": "title1", "maxW": 5960},
              "t2": {"x": 0, "y": 1800, "text": "Duplicates, review and committee decisions", "kind": "title1", "maxW": 5960},
              "t3": {"x": 0, "y": 3350, "text": "Delivery and impact", "kind": "title1", "maxW": 2960},
              "t4": {"x": 0, "y": 5150, "text": "AI administration: agents, models, categories", "kind": "title1", "maxW": 5960},
              "n1": {"x": 3040, "y": 3650, "w": 520, "size": "m", "fill": "orange",
                     "text": "Values on these mockups are illustrative (Phase 2 worked example and seed plan), not AI output. Tokens, components and copy rules: docs/03-design/design-system.md and ui-component-specification.md. Marigold marks AI-generated content; pine marks human actions."}},
            "designSystems": []}
if __name__ == "__main__":
    names = [f for f, v in BOARDS.items() if v[0] in sys.argv[1:] or v[0].split(".")[0] in sys.argv[1:]]
    for f in names:
        spec = BOARDS[f][0]
        modname, fn = (spec.split(".") + ["build"])[:2]
        mod = importlib.import_module("b_" + modname)
        open(ROOT + f, "w").write(getattr(mod, fn)())
        print("built", f, len(open(ROOT + f).read()), "chars")
    if "--index" in sys.argv:
        import os
        built = [f for f in BOARDS if os.path.exists(ROOT + f)]
        json.dump(index(built), open(ROOT + "canvas.json", "w"), indent=1)
        print("index written")
