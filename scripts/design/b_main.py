from lib import *

def build():
    crit = [
        ("Business impact", 30, 4.0, False, "Quantified: 40% faster PR reviews and fewer production hotfixes.", ""),
        ("Feasibility", 20, 4.2, False, "Mature SQL linting exists; the AI layer adds rollback reasoning.", "conflict"),
        ("Cost / effort", 15, 4.0, False, "MVP in 3–5 person-weeks reusing the PR pipeline.", ""),
        ("Strategic alignment", 15, 4.0, False, "Advances Engineering productivity.", ""),
        ("Technical complexity", 10, 2.8, True, "One integration plus rule set; moderate.", ""),
        ("Risk level", 10, 3.0, True, "Schema sent to an external AI service; false negatives.", ""),
    ]
    rows = []
    for n, w, r, inv, why, flag in crit:
        fl = badge("Specialists disagree", WARN, WARNT, "⚠") if flag else ""
        inv_t = f'<span style="font-size: 12px; color: {MUTED}">lower is better</span>' if inv else ""
        rows.append(f'<div style="display: grid; grid-template-columns: minmax(150px, 1.1fr) 48px 110px 36px minmax(0, 3fr); gap: 12px; align-items: center; padding: 12px 0; border-top: 1px solid {LINE}">'
                    f'<div style="display: flex; flex-direction: column"><span style="font-size: 14px; font-weight: 500">{n}</span>{inv_t}</div>'
                    f'<span class="tnum" style="font-size: 13px; color: {MUTED}">{w}%</span>{rating_bar(r, inv)}<span class="tnum" style="font-size: 14px; font-weight: 600">{r}</span>'
                    f'<div style="display: flex; gap: 8px; align-items: center; flex-wrap: wrap; font-size: 14px; color: {INK}">{why} {fl}</div></div>')
    agents = [("DBA agent", "Database: mandatory", "Feasibility 4 · Risk 2", "Lock detection is well understood; rollback analysis needs engine-specific rules."),
              ("Security agent", "Database: mandatory · Development: default", "Risk 3", "Sending schema to an external AI service needs a data-handling decision."),
              ("Developer agent", "Development: mandatory", "Feasibility 4 · Complexity 3", "Build as a PR check that comments inline; start with one engine."),
              ("QA agent", "Development: mandatory", "Risk 2", "False negatives could create false confidence; track missed findings."),
              ("Solution Architect", "Development: default", "Feasibility 5 · Complexity 3", "Reuse the existing CI runner; no new service needed."),
              ("Business Impact", "Baseline", "Impact 4 · Alignment 4", "Baseline for the 40% claim is missing; measure current review time first.")]
    cards = "".join(
        f'<a href="#" style="display: flex; flex-direction: column; gap: 6px; text-decoration: none; color: {INK}; border: 1px solid {LINE}; border-radius: 8px; padding: 14px; background: {SURF}">'
        f'<span style="display: flex; align-items: center; gap: 8px">{chip_agent(a, "done")}</span>'
        f'<span style="font-size: 12px; color: {MUTED}">Why: {why}</span><span class="tnum" style="font-size: 13px; font-weight: 500">{r}</span><span style="font-size: 14px; line-height: 20px">{f}</span></a>'
        for a, why, r, f in agents)
    risks = [("Schema shared with external AI service", "Security", "High", "Run on approved model; strip data"), ("Missed locking statement (false negative)", "Quality", "Medium", "Keep DBA approval; track misses"), ("Alert fatigue from noisy rules", "Operational", "Low", "Start with 3 rules; tune weekly")]
    rr = "".join(f'<li style="display: flex; flex-direction: column; gap: 2px; padding: 10px 0; border-top: 1px solid {LINE}"><span style="font-size: 14px; font-weight: 500">{r}</span><span style="font-size: 13px; color: {MUTED}">{d} · {s} severity · {m}</span></li>' for r, d, s, m in risks)

    header = (f'<div style="display: flex; flex-direction: column; gap: 14px; background: {SURF}; border: 1px solid {LINE}; border-radius: 8px; padding: 20px">'
              f'<div style="display: flex; align-items: center; gap: 12px; flex-wrap: wrap"><span class="tnum" style="font-size: 14px; color: {MUTED}; font-weight: 500">IDEA-004</span>{status("AI evaluated")}<span style="font-size: 13px; color: {MUTED}">DBA · Neha Iyer · Submitted 8 Dec · Version 1</span></div>'
              f'{h1("AI-Assisted Database Migration Reviewer")}'
              + loop_rail(["Draft", "Submitted", "AI evaluated", "Under review", "Committee", "Decision", "Implementation", "Completed"], 2, {2: "today"}) + '</div>')
    overview = panel(
        f'<div style="display: flex; align-items: center; gap: 12px; flex-wrap: wrap; margin-bottom: 16px">{ai_tag("Multi-agent · 6 specialists · 8 Dec 14:03")}<span style="margin-left: auto">{badge("Complete · 6 of 6 specialists", OK, OKT, "✓")}</span></div>'
        + score_range(71.5, 65, 80, "Medium confidence")
        + f'<div style="display: flex; gap: 8px; align-items: center; flex-wrap: wrap; margin-top: 18px; font-size: 13px; color: {MUTED}">Categories '
        + badge("★ Database · 86%", PINE, PINET) + badge("Development · 71%", INK, "#EEF1F4") + '</div>'
        + f'<p style="font-size: 15px; line-height: 24px; margin: 14px 0 0; max-width: 72ch">A well-scoped assistive check that moves migration review earlier while keeping the DBA as approver. Value is credible but the 40% claim has no baseline, and the security of sending schema to an AI service must be settled first.</p>'
        + f'<div style="display: flex; gap: 10px; align-items: flex-start; margin-top: 16px; padding: 12px 14px; background: {WARNT}; border-radius: 6px">{icon("alert", 18, WARN)}<div style="font-size: 14px; line-height: 20px"><strong style="font-weight: 600">Specialists disagree on feasibility.</strong> QA rated 3 (unclear how misses are detected); Solution Architect rated 5 (reuses CI). <a href="#">See both views</a></div></div>',
        variant="ai")
    criteria = panel("".join(rows), "Criteria", actions=f'<a href="#" style="font-size: 14px">How the score was calculated</a>')
    spec = panel(f'<div style="display: grid; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); gap: 12px">{cards}</div>', "Specialists and why they were chosen", actions=f'<a href="#" style="font-size: 14px">Execution details</a>')
    left = f'<div style="flex: 999 1 620px; min-width: 0; display: flex; flex-direction: column; gap: 16px">{tabs(["Overview", "Evaluation", "Similar ideas 0", "Suggestions 7", "Discussion 2", "History"], "Evaluation")}{overview}{criteria}{spec}</div>'
    right = (f'<aside style="flex: 1 1 300px; min-width: 0; display: flex; flex-direction: column; gap: 16px">'
             + panel(f'<p style="font-size: 14px; line-height: 20px; margin: 0 0 14px; color: {INK}">Read the feedback and apply any suggestions you find useful. When you are ready, send the idea to a reviewer.</p><div style="display: flex; flex-direction: column; gap: 8px">{btn("Send to review")}{btn("Edit idea", "secondary")}{btn("Withdraw idea", "ghost")}</div>', "What happens next")
             + panel(f'<a href="#" style="display: flex; justify-content: space-between; font-size: 14px; text-decoration: none"><span>7 suggestions to review</span>{icon("chev")}</a><div style="font-size: 13px; color: {MUTED}; margin-top: 6px">MVP scope, success metrics, 2 risks, 2 edge cases</div>', "Suggestions", variant="ai")
             + panel(f'<ul style="margin: 0; padding: 0">{rr}</ul>', "Top risks", variant="ai")
             + panel(f'<div style="font-size: 13px; color: {MUTED}; line-height: 20px">AI specialists advise. A reviewer and the innovation committee make the decision.</div>', None)
             + '</aside>')
    main = header + f'<div style="display: flex; flex-wrap: wrap; gap: 20px; align-items: flex-start">{left}{right}</div>'
    return shell("Idea evaluation", "My ideas", ["My ideas", "IDEA-004"], main, h=1480)
