from lib import *
OWN = ("KR", "Kiran Rao", "Implementation owner · DEVOPS")
COM = ("PM", "Priya Menon", "Committee · PMO")
DEMO = badge("Demo data", MARIK, MARIT)

def hbar(label, val, mx, color=PINE, suffix=""):
    return (f'<div style="display: grid; grid-template-columns: 120px minmax(0, 1fr) 48px; gap: 10px; align-items: center; font-size: 13px; padding: 4px 0"><span>{label}</span>'
            f'<span style="height: 14px; background: #EEF1F4; border-radius: 3px; position: relative"><span style="position: absolute; left: 0; top: 0; bottom: 0; width: {val / mx * 100:.0f}%; background: {color}; border-radius: 3px"></span></span><span class="tnum" style="text-align: right">{val}{suffix}</span></div>')

def project():
    ms = [("Lock manager prototype in CI", "Done", "14 Nov", 2), ("Block deploys while tests run", "Done", "22 Nov", 3), ("Nightly teardown in staging", "Done", "29 Nov", 2), ("Exceptions for long-running suites", "In progress", "12 Dec", 2), ("Roll out to all squads", "Not started", "20 Dec", 1)]
    sty = {"Done": (OK, OKT, "✓"), "In progress": (INFO, INFOT, "◔"), "Not started": (MUTED, "#EEF1F4", "○")}
    rows = [(n, badge(s, *sty[s]), d, str(w)) for n, s, d, w in ms]
    mt = table(["Milestone", "Status", "Due", "Weight"], rows, ["left", "left", "left", "right"])
    feed = "".join(f'<li style="list-style: none; padding: 10px 0; border-top: 1px solid {LINE}; font-size: 14px; line-height: 20px"><span class="tnum" style="color: {MUTED}; font-size: 13px">{t}</span> · {badge(k, *c)}<br>{x}</li>'
                   for t, k, c, x in [("29 Nov", "Milestone", (OK, OKT), "Nightly teardown live. Progress 70%."), ("25 Nov", "Risk", (WARN, WARNT), "Two suites run past midnight; exception list needed."), ("22 Nov", "Progress", (INFO, INFOT), "Deploy blocking enabled for 3 of 4 squads.")])
    metric = (f'<div style="display: flex; flex-direction: column; gap: 10px"><div style="display: flex; gap: 8px; align-items: center; flex-wrap: wrap"><strong style="font-size: 15px; font-weight: 600">Staging cloud cost</strong><span style="font-size: 13px; color: {MUTED}">INR/month · lower is better</span><span style="margin-left: auto">{DEMO}</span></div>'
              f'<div class="tnum" style="display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; font-size: 13px; color: {MUTED}"><div>Baseline<div style="font-size: 20px; color: {INK}; font-weight: 600">₹4.0 L</div></div><div>Planned<div style="font-size: 20px; color: {INK}; font-weight: 600">₹3.0 L</div></div><div>Latest<div style="font-size: 20px; color: {INK}; font-weight: 600">₹3.3 L</div></div></div>'
              f'<div><div style="display: flex; justify-content: space-between; font-size: 13px"><span>Attainment</span><span class="tnum">70%</span></div><div style="height: 8px; background: #EEF1F4; border-radius: 4px; margin-top: 4px"><div style="width: 70%; height: 8px; background: {PINE}; border-radius: 4px"></div></div></div>'
              f'<div style="font-size: 13px; color: {MUTED}">Target 31 Jan · method: cloud billing export for the staging account</div>{btn("Record measurement", "secondary", small=True)}</div>')
    metric2 = (f'<div style="display: flex; gap: 8px; align-items: center; flex-wrap: wrap"><strong style="font-size: 15px; font-weight: 600">Mid-test deployment failures</strong><span style="font-size: 13px; color: {MUTED}">per month · lower is better</span><span style="margin-left: auto">{DEMO}</span></div>'
               f'<div class="tnum" style="font-size: 14px; margin-top: 8px">Baseline 9 → planned 0 · latest 2 · attainment 78%</div>')
    head = panel(f'<div style="display: flex; gap: 12px; align-items: center; flex-wrap: wrap"><span class="tnum" style="color: {MUTED}; font-size: 14px">IDEA-003</span>{status("In implementation")}{badge("On track", OK, OKT, "●")}<span style="font-size: 13px; color: {MUTED}">Owner Kiran Rao · 4 Nov – 20 Dec</span><span style="margin-left: auto; display: flex; gap: 8px">{btn("Post update", "secondary")}{btn("Complete project")}</span></div>'
                 f'<div style="margin-top: 10px">{h1("Smart Staging Lock &amp; Auto-Teardown")}</div><div style="display: flex; align-items: center; gap: 12px; margin-top: 14px"><div style="flex: 1; height: 10px; background: #EEF1F4; border-radius: 5px"><div style="width: 70%; height: 10px; background: {PINE}; border-radius: 5px"></div></div><span class="tnum" style="font-size: 14px; font-weight: 600">70% by weight · 3 of 5 milestones</span></div>')
    left = f'<div style="flex: 999 1 560px; min-width: 0; display: flex; flex-direction: column; gap: 16px">{panel(mt, "Milestones", actions=btn("Add milestone", "ghost", small=True))}{panel(metric, "Planned vs. realised impact")}{panel(metric2)}</div>'
    right = f'<aside style="flex: 1 1 320px; min-width: 0">{panel(f"<ul style=\'margin: 0; padding: 0\'>{feed}</ul>", "Updates")}</aside>'
    main = head + f'<div style="display: flex; flex-wrap: wrap; gap: 20px; align-items: flex-start">{left}{right}</div>'
    return shell("Implementation project", "Projects", ["Projects", "IDEA-003"], main, user=OWN, sections=[0, 2], h=1180, notif="1")

def analytics():
    stages = [("Submitted", 7), ("AI evaluated", 7), ("Reviewed", 5), ("Decided", 3), ("Approved", 2), ("Completed", 1)]
    funnel = "".join(hbar(s, v, 7) for s, v in stages)
    dept = "".join(hbar(d, v, 2, "#3F4C8A") for d, v in [("DBA", 1), ("DEV", 2), ("QA", 1), ("DEVOPS", 1), ("PMO", 1), ("ADMIN", 1)])
    hist = "".join(f'<div style="flex: 1; display: flex; flex-direction: column; align-items: center; gap: 4px; font-size: 12px; color: {MUTED}"><span class="tnum">{v}</span><span style="width: 100%; height: {v * 36 + 4}px; background: {PINE if v else LINE}; border-radius: 3px 3px 0 0"></span><span class="tnum">{b}</span></div>'
                   for b, v in [("40s", 1), ("50s", 1), ("60s", 2), ("70s", 2), ("80s", 1), ("90s", 0)])
    def pv(name, planned, real, unit):
        return (f'<div style="display: flex; flex-direction: column; gap: 6px; padding: 10px 0; border-top: 1px solid {LINE}"><div style="display: flex; font-size: 14px"><span style="font-weight: 500">{name}</span><span style="margin-left: auto; color: {MUTED}; font-size: 13px">{unit}</span></div>'
                f'<div style="display: grid; grid-template-columns: 70px minmax(0, 1fr) 50px; gap: 8px; align-items: center; font-size: 13px"><span>Planned</span><span style="height: 12px; border: 1px solid {LINE2}; border-radius: 3px; background: repeating-linear-gradient(45deg, #FFFFFF 0 4px, #E3E7EC 4px 8px)"></span><span class="tnum" style="text-align: right">100%</span>'
                f'<span>Realised</span><span style="height: 12px; background: #EEF1F4; border-radius: 3px"><span style="display: block; width: {real}%; height: 12px; background: {PINE}; border-radius: 3px"></span></span><span class="tnum" style="text-align: right">{real}%</span></div></div>')
    pvb = pv("IDEA-003 staging cloud cost", 100, 70, "attainment") + pv("IDEA-003 mid-test failures", 100, 78, "attainment") + pv("IDEA-007 unmasked PII fields", 100, 100, "attainment") + pv("IDEA-007 QA data refresh time", 100, 55, "attainment")
    trend = (f'<svg role="img" aria-label="Submissions per week: 1, 2, 1, 2, 0, 1" viewBox="0 0 600 160" style="width: 100%; height: 160px"><g stroke="{LINE}" stroke-width="1"><line x1="30" y1="20" x2="590" y2="20"/><line x1="30" y1="80" x2="590" y2="80"/><line x1="30" y1="140" x2="590" y2="140"/></g>'
             f'<polyline fill="none" stroke="{PINE}" stroke-width="2.5" points="40,110 150,80 260,110 370,80 480,140 580,110"/><g fill="{PINE}"><circle cx="40" cy="110" r="4"/><circle cx="150" cy="80" r="4"/><circle cx="260" cy="110" r="4"/><circle cx="370" cy="80" r="4"/><circle cx="480" cy="140" r="4"/><circle cx="580" cy="110" r="4"/></g>'
             f'<g font-size="12" fill="{MUTED}" font-family="Public Sans"><text x="4" y="24">2</text><text x="4" y="84">1</text><text x="4" y="144">0</text><text x="30" y="158">27 Oct</text><text x="540" y="158">1 Dec</text></g></svg>')
    filt = (f'<div style="display: flex; gap: 10px; flex-wrap: wrap; align-items: center">'
            + "".join(f'<label style="display: flex; flex-direction: column; gap: 4px; font-size: 13px; color: {MUTED}">{l}<select style="font: inherit; font-size: 14px; color: {INK}; border: 1px solid {LINE2}; border-radius: 6px; padding: 7px 10px; background: {SURF}"><option>{v}</option></select></label>' for l, v in [("Date range", "Last 90 days"), ("Department", "All departments"), ("Category", "All categories")])
            + f'<a href="#" style="font-size: 14px; margin-left: 4px; align-self: flex-end; padding-bottom: 8px">Reset filters</a><span style="margin-left: auto; align-self: flex-end">{btn("Export CSV", "secondary", small=True)}</span></div>')
    tl = "Table view"
    main = (f'<div style="display: flex; align-items: center; gap: 12px">{h1("Innovation analytics")}<span style="margin-left: auto">{DEMO}</span></div>' + filt
            + f'<div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: 16px">{stat("Total submissions", "7", "8 ideas incl. 1 draft")}{stat("Approval rate", "67%", "2 approved of 3 decided")}{stat("Under review", "2", "1 with reviewers, 1 with committee")}{stat("Implementation progress", "80%", "2 projects · 8 of 10 milestones done")}{stat("Average AI score", "68", "illustrative")}</div>'
            + f'<div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(420px, 1fr)); gap: 16px">'
            + panel(funnel, "Pipeline", actions=f'<a href="#" style="font-size: 13px">{tl}</a>') + panel(trend, "Submissions per week", actions=f'<a href="#" style="font-size: 13px">{tl}</a>')
            + panel(pvb, "Planned vs. realised impact", actions=DEMO) + panel(f'<div style="display: flex; gap: 8px; align-items: flex-end; height: 120px">{hist}</div><div style="font-size: 12px; color: {MUTED}; margin-top: 8px">Current evaluation score, 10-point buckets</div>', "Evaluation score distribution")
            + panel(dept, "Submissions by department") + panel(table(["Category", "Ideas", "Approved"], [("Development", "4", "1"), ("Infrastructure", "3", "1"), ("Database", "1", "1"), ("Security &amp; Compliance", "1", "1"), ("Finance", "1", "0"), ("HR", "1", "0"), ("Administration", "1", "0")], ["left", "right", "right"]), "Ideas by category")
            + '</div>')
    return shell("Analytics", "Analytics", ["Analytics"], main, user=COM, sections=[0, 1, 2], h=1240, notif="1")
