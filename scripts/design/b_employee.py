from lib import *

def liverun():
    steps = [("Categories found", "done"), ("Specialists selected", "done"), ("Specialists working", "run"), ("Combining findings", "wait")]
    st = "".join(
        f'<li style="flex: 1; min-width: 160px; list-style: none; display: flex; align-items: center; gap: 10px; padding: 12px 14px; border-radius: 6px; background: {PINET if s == "done" else (MARIT if s == "run" else "#EEF1F4")}">'
        f'<span class="tnum" style="width: 24px; height: 24px; border-radius: 12px; display: flex; align-items: center; justify-content: center; font-size: 12px; font-weight: 600; background: {PINE if s == "done" else SURF}; color: {"#FFFFFF" if s == "done" else INK}; border: 1px solid {PINE if s == "done" else LINE2}">{i+1}</span>'
        f'<span style="font-size: 14px; font-weight: {600 if s == "run" else 500}">{n}</span></li>' for i, (n, s) in enumerate(steps))
    agents = [("DBA agent", "done", "6.1 s", "Database: mandatory"), ("Security agent", "done", "7.9 s", "Database: mandatory · retried once"),
              ("Business Impact agent", "done", "5.4 s", "Baseline"), ("Developer agent", "run", "5 s", "Development: mandatory"),
              ("QA agent", "run", "4 s", "Development: mandatory"), ("Solution Architect agent", "wait", "", "Development: default")]
    lab = {"done": ("Done", OK), "run": ("Working…", MARIK), "wait": ("Waiting", MUTED)}
    rows = "".join(
        f'<li style="list-style: none; display: grid; grid-template-columns: minmax(0, 1.4fr) minmax(0, 2fr) 120px 70px; gap: 12px; align-items: center; padding: 12px 0; border-top: 1px solid {LINE}">'
        f'{chip_agent(a, s)}<span style="font-size: 13px; color: {MUTED}">{why}</span><span style="font-size: 14px; color: {lab[s][1]}; font-weight: 500">{lab[s][0]}</span><span class="tnum" style="font-size: 14px; text-align: right">{t}</span></li>'
        for a, s, t, why in agents)
    main = (f'<div style="display: flex; align-items: center; gap: 12px; padding: 14px 16px; background: {OKT}; border-radius: 8px">{icon("check", 20, OK)}<div><div style="font-size: 15px; font-weight: 600">Idea submitted</div><div style="font-size: 14px; color: {INK}">IDEA-004 AI-Assisted Database Migration Reviewer is being evaluated by AI specialists.</div></div></div>'
            + f'<ol aria-label="Evaluation progress" style="display: flex; flex-wrap: wrap; gap: 10px; margin: 0; padding: 0">{st}</ol>'
            + panel(f'<div style="display: flex; gap: 8px; flex-wrap: wrap; align-items: center; font-size: 14px">{badge("★ Database · 86%", PINE, PINET)}{badge("Development · 71%", INK, "#EEF1F4")}<span style="color: {MUTED}">Mentions SQL migrations, indexes and ALTER statements in pull requests.</span></div>', "Categories", variant="ai", actions=ai_tag("Classifier"))
            + panel(f'<ul aria-live="polite" style="margin: 0; padding: 0">{rows}</ul><div style="display: flex; gap: 10px; align-items: center; margin-top: 14px; font-size: 13px; color: {MUTED}">{icon("alert", 16, MUTED)}Performance agent was not run: the evaluation is limited to 6 specialists. Mandatory specialists are never left out.</div>', "Specialists (3 of 6 done)", variant="ai")
            + panel(f'<div style="display: flex; flex-direction: column; gap: 10px"><div style="height: 12px; border: 1.5px dashed {LINE2}; border-radius: 6px; background: #EEF1F4"></div><div style="font-size: 14px; color: {MUTED}">The score appears when all specialists have finished. You can leave this page; we will notify you when the evaluation is ready.</div></div>', "Overall score", variant="provisional"))
    return shell("Live evaluation", "My ideas", ["My ideas", "IDEA-004", "Evaluating"], main, h=980)

def create():
    def field(label, value, helper="", rows=1, count=""):
        el = (f'<textarea aria-describedby="h-{label[:4]}" rows="{rows}" style="font: inherit; font-size: 15px; line-height: 24px; border: 1px solid {LINE2}; border-radius: 6px; padding: 10px 12px; resize: vertical; color: {INK}">{value}</textarea>' if rows > 1 else
              f'<input value="{value}" style="font: inherit; font-size: 15px; border: 1px solid {LINE2}; border-radius: 6px; padding: 10px 12px; color: {INK}">')
        return (f'<label style="display: flex; flex-direction: column; gap: 6px"><span style="font-size: 14px; font-weight: 500">{label}</span>{el}'
                f'<span id="h-{label[:4]}" style="display: flex; font-size: 13px; color: {MUTED}"><span>{helper}</span><span class="tnum" style="margin-left: auto">{count}</span></span></label>')
    form = (field("Title", "AI-Assisted Database Migration Reviewer", "5–150 characters. Say what it does.", count="39/150")
            + field("Description", "Scan SQL migration scripts in pull requests to flag missing indexes, table-locking ALTER statements, and rollback risks before DBA approval.", "What it is and how it works.", 4, "141/5000")
            + f'<div style="display: flex; gap: 10px; padding: 12px 14px; border-radius: 6px; background: #EEF1F4; font-size: 14px">{icon("search", 16, MUTED)}<span>No similar ideas found so far. We check as you type.</span></div>'
            + field("Expected impact", "Reduces production hotfixes and speeds up PR review turnaround by 40%.", "Use numbers if you can: hours, money, error rates.", 2, "73/1000")
            + f'<div style="display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px">'
            + f'<label style="display: flex; flex-direction: column; gap: 6px"><span style="font-size: 14px; font-weight: 500">Department</span><select style="font: inherit; font-size: 15px; border: 1px solid {LINE2}; border-radius: 6px; padding: 10px 12px; background: {SURF}"><option>DBA</option></select></label>'
            + f'<label style="display: flex; flex-direction: column; gap: 6px"><span style="font-size: 14px; font-weight: 500">Estimated effort <span style="font-weight: 400; color: {MUTED}">(optional)</span></span><select style="font: inherit; font-size: 15px; border: 1px solid {LINE2}; border-radius: 6px; padding: 10px 12px; background: {SURF}"><option>Medium (a few weeks)</option></select></label></div>'
            + f'<details style="border-top: 1px solid {LINE}; padding-top: 14px"><summary style="font-size: 14px; font-weight: 500; cursor: pointer">More detail (optional): problem, proposed solution, target users, categories</summary></details>')
    main = (f'<div style="display: flex; align-items: center; gap: 12px">{h1("Submit an idea")}<span style="margin-left: auto; font-size: 13px; color: {MUTED}">Draft saved 14:01</span></div>'
            + f'<div style="display: flex; flex-wrap: wrap; gap: 20px; align-items: flex-start">'
            + '<div style="flex: 999 1 560px; min-width: 0">' + panel('<form style="display: flex; flex-direction: column; gap: 18px; max-width: 760px">' + form + '</form>')
            + f'<div style="display: flex; gap: 10px; justify-content: flex-end; padding: 16px 0">{btn("Save draft", "secondary")}{btn("Submit idea")}</div></div>'
            + f'<aside style="flex: 1 1 280px; min-width: 0; display: flex; flex-direction: column; gap: 16px">'
            + panel(f'<ol style="margin: 0; padding-left: 18px; font-size: 14px; line-height: 22px"><li>AI specialists evaluate it in about a minute.</li><li>You review the feedback and suggestions.</li><li>You send it to a reviewer.</li><li>The innovation committee decides.</li></ol>', "What happens after you submit")
            + panel(f'<p style="margin: 0; font-size: 14px; line-height: 20px">Ideas with a clear problem, a concrete mechanism and a measurable impact get the most reliable evaluation.</p>', "Tips")
            + '</aside></div>')
    return shell("Submit an idea", "Submit an idea", ["Submit an idea"], main, h=1080)

def home():
    attn = [("IDEA-004", "Draft ready to submit", "Finish and submit your draft", "Submit"), ("IDEA-007", "Impact recorded", "Unmasked PII fields in QA snapshots: 0 (target 0)", "View")]
    att = "".join(f'<li style="list-style: none; display: flex; align-items: center; gap: 12px; padding: 12px 0; border-top: 1px solid {LINE}"><span class="tnum" style="font-size: 13px; color: {MUTED}; width: 72px">{c}</span><span style="display: flex; flex-direction: column; flex: 1"><span style="font-size: 14px; font-weight: 500">{t}</span><span style="font-size: 13px; color: {MUTED}">{d}</span></span>{btn(b, "secondary", small=True)}</li>' for c, t, d, b in attn)
    ideas = table(["Idea", "Status", "Score", "Next step"], [
        (f'<a href="#">IDEA-004</a> AI-Assisted Database Migration Reviewer', status("Draft"), "—", "Submit"),
        (f'<a href="#">IDEA-007</a> Automated PII Masking for Lower Environments', status("Completed"), "82", "Record impact (optional)")], ["left", "left", "right", "left"])
    act = [("Today 09:12", "Rahul Joshi recorded a measurement on IDEA-007"), ("2 Dec", "IDEA-007 project completed"), ("18 Nov", "Committee approved IDEA-007")]
    acts = "".join(f'<li style="list-style: none; display: flex; gap: 12px; padding: 10px 0; border-top: 1px solid {LINE}; font-size: 14px"><span class="tnum" style="color: {MUTED}; width: 90px; flex: none">{t}</span><span>{x}</span></li>' for t, x in act)
    main = (f'<div style="display: flex; align-items: center; gap: 12px; flex-wrap: wrap">{h1("Good morning, Neha")}<span style="margin-left: auto">{btn("Submit an idea", ic="plus")}</span></div>'
            + f'<div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 16px">{stat("Ideas submitted", "1", "1 draft in progress")}{stat("Approved", "1", "IDEA-007")}{stat("Implemented", "1", "Completed 2 Dec")}{stat("Realised impact", "2 of 2", "metrics measured · Demo data")}</div>'
            + f'<div style="display: flex; flex-wrap: wrap; gap: 20px; align-items: flex-start"><div style="flex: 999 1 560px; min-width: 0; display: flex; flex-direction: column; gap: 16px">'
            + panel(f'<ul style="margin: 0; padding: 0">{att}</ul>', "Needs your attention") + panel(ideas, "My ideas", actions='<a href="#" style="font-size: 14px">All my ideas</a>')
            + f'</div><aside style="flex: 1 1 300px; min-width: 0; display: flex; flex-direction: column; gap: 16px">'
            + panel(f'<ul style="margin: 0; padding: 0">{acts}</ul>', "Recent activity")
            + panel(f'<p style="margin: 0; font-size: 14px; line-height: 20px">Ideas in the <strong>Data privacy &amp; compliance</strong> theme had the highest approval rate this quarter.</p>', "Innovation this quarter")
            + '</aside></div>')
    return shell("Employee dashboard", "Home", ["Home"], main, h=1060)
