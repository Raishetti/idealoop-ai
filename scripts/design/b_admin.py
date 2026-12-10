from lib import *
ADM = ("AU", "Admin User", "Administrator")
SEC = [0, 2, 3]
ACTIVE = badge("Active", OK, OKT, "●")

def agentdash():
    tiles = "".join([stat("Total agents", "23", "19 evaluators · 4 system"), stat("Active", "23", "0 drafts"), stat("Inactive", "0", "0 archived"),
                     stat("Categories covered", "8 of 8", "no coverage gaps"), stat("Executions (30 days)", "412", "tests excluded"), stat("Average response", "7.4 s", "p95 14.2 s"), stat("Failure rate", "2.1%", "after retries and fallbacks")])
    attn = (f'<ul style="margin: 0; padding: 0">'
            f'<li style="list-style: none; display: flex; gap: 10px; align-items: center; padding: 10px 0; border-top: 1px solid {LINE}; font-size: 14px">{icon("alert", 16, WARN)}<span>Performance agent was left out by the agent limit in 64% of its eligible runs.</span><span style="margin-left: auto">{btn("Adjust limit", "secondary", small=True)}</span></li>'
            f'<li style="list-style: none; display: flex; gap: 10px; align-items: center; padding: 10px 0; border-top: 1px solid {LINE}; font-size: 14px">{icon("alert", 16, WARN)}<span>Economical model has no pricing; its costs show as n/a.</span><span style="margin-left: auto">{btn("Add pricing", "secondary", small=True)}</span></li></ul>')
    fails = "".join(f'<li style="list-style: none; padding: 10px 0; border-top: 1px solid {LINE}; font-size: 14px; line-height: 20px"><span class="tnum" style="color: {MUTED}">{t}</span> · <strong style="font-weight: 500">{a}</strong> on {i} · {why}<br><span style="color: {MUTED}">{res}</span></li>'
                    for t, a, i, why, res in [("14:02", "Security agent", "IDEA-005", "timeout", "Succeeded on the fallback model (2 attempts)"), ("11:47", "DBA agent", "IDEA-007", "invalid output", "Repaired on the first attempt")])
    rows = [(f'<a href="#">Business Impact</a> {badge("Baseline", PINE, PINET)}', "Evaluator", ACTIVE, "v1", "Reasoning model", "All ideas", "61", "6.8 s", "0%"),
            ('<a href="#">Security</a>', "Evaluator", ACTIVE, "v2", "Reasoning model", "Dev, Infra, DB, Sec", "44", "8.1 s", "4.5%"),
            ('<a href="#">Developer</a>', "Evaluator", ACTIVE, "v1", "Reasoning model", "Development", "38", "7.2 s", "1.3%"),
            ('<a href="#">DBA</a>', "Evaluator", ACTIVE, "v1", "Reasoning model", "Database, Sec (opt.)", "21", "7.9 s", "4.8%"),
            ('<a href="#">Performance</a>', "Evaluator", ACTIVE, "v1", "Reasoning model", "DB, Dev/Infra (opt.)", "9", "6.5 s", "0%"),
            ('<a href="#">Category classifier</a>', "System", ACTIVE, "v1", "Economical model", "—", "73", "2.1 s", "0.5%")]
    tb = table(["Agent", "Kind", "Status", "Version", "Model", "Categories", "Runs", "Avg", "Failures"], rows, ["left"] * 6 + ["right"] * 3)
    filt = (f'<div style="display: flex; gap: 10px; flex-wrap: wrap; margin-bottom: 12px"><label style="display: flex; align-items: center; gap: 8px; border: 1px solid {LINE2}; border-radius: 6px; padding: 7px 10px; font-size: 14px; color: {MUTED}">{icon("search")}<input aria-label="Search agents" placeholder="Search agents" style="border: 0; outline: 0; font: inherit"></label>'
            + "".join(f'<select aria-label="{l}" style="font: inherit; font-size: 14px; border: 1px solid {LINE2}; border-radius: 6px; padding: 7px 10px; background: {SURF}"><option>{l}: all</option></select>' for l in ["Kind", "Status", "Category"]) + '</div>')
    main = (f'<div style="display: flex; align-items: center; gap: 12px">{h1("AI agents")}<span style="margin-left: auto; display: flex; gap: 8px">{btn("View usage", "secondary")}{btn("New agent", ic="plus")}</span></div>'
            + f'<div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 12px">{tiles}</div>'
            + f'<div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(420px, 1fr)); gap: 16px">{panel(attn, "Needs attention")}{panel(f"<ul style=\'margin: 0; padding: 0\'>{fails}</ul>", "Recent failures")}</div>'
            + panel(filt + tb, "Agents (showing 6 of 23)"))
    return shell("Agent dashboard", "AI agents", ["Admin", "AI agents"], main, user=ADM, sections=SEC, h=1120, notif="2")

def agentcfg():
    secs = "".join(f'<a href="#" {"aria-current=\"page\"" if s == "Model & execution" else ""} style="display: block; padding: 8px 12px; border-radius: 6px; font-size: 14px; text-decoration: none; color: {INK}; {"background: " + PINET + "; font-weight: 600;" if s == "Model & execution" else ""}">{s.replace("&", "&amp;")}</a>'
                   for s in ["Identity", "Instructions", "Criteria", "Context & output", "Model & execution", "Categories"])
    def chain(i, name, ok, why):
        st = f'<span style="display: inline-flex; gap: 4px; align-items: center; font-size: 13px; color: {OK if ok else BAD}">{icon("check" if ok else "x", 14, OK if ok else BAD)}{why}</span>'
        return (f'<div style="display: grid; grid-template-columns: 90px minmax(0, 1fr) minmax(0, 1.2fr) 110px; gap: 10px; align-items: center; padding: 8px 0; border-top: 1px solid {LINE}">'
                f'<span style="font-size: 13px; color: {MUTED}">{i}</span><select aria-label="{i}" style="font: inherit; font-size: 14px; border: 1px solid {LINE2}; border-radius: 6px; padding: 7px 10px; background: {SURF}"><option>{name}</option></select>{st}'
                f'<span style="display: flex; gap: 4px"><button aria-label="Move up" style="width: 32px; height: 32px; border: 1px solid {LINE2}; background: {SURF}; border-radius: 6px">↑</button><button aria-label="Move down" style="width: 32px; height: 32px; border: 1px solid {LINE2}; background: {SURF}; border-radius: 6px">↓</button><button aria-label="Remove" style="width: 32px; height: 32px; border: 1px solid {LINE2}; background: {SURF}; border-radius: 6px">✕</button></span></div>')
    def num(label, val, unit=""):
        return f'<label style="display: flex; flex-direction: column; gap: 6px; font-size: 14px; font-weight: 500">{label}<span style="display: flex; align-items: center; gap: 6px"><input value="{val}" style="font: inherit; font-weight: 400; width: 90px; border: 1px solid {LINE2}; border-radius: 6px; padding: 8px 10px"><span style="font-weight: 400; color: {MUTED}">{unit}</span></span></label>'
    form = (chain("Primary", "Economical model", True, "Compatible") + chain("Fallback 1", "Reasoning model", True, "Compatible") + chain("Fallback 2", "Fallback provider model", False, "No structured output support")
            + f'<a href="#" style="display: inline-block; font-size: 14px; margin: 8px 0 16px">Add fallback (max 3)</a>'
            + f'<div style="display: flex; gap: 20px; flex-wrap: wrap">{num("Temperature", "0.2")}{num("Max output tokens", "1500")}{num("Timeout per attempt", "30", "s")}{num("Retries per model", "2")}</div>'
            + f'<div style="font-size: 13px; color: {MUTED}; margin-top: 14px">Estimated prompt about 6,300 tokens; fits every model in the chain. Fallback 2 must be removed or fixed before saving.</div>')
    test = (f'<div style="display: flex; gap: 10px; flex-wrap: wrap; align-items: flex-end"><label style="display: flex; flex-direction: column; gap: 6px; font-size: 14px; font-weight: 500">Sample idea<select style="font: inherit; font-weight: 400; border: 1px solid {LINE2}; border-radius: 6px; padding: 8px 10px; background: {SURF}"><option>IDEA-007 Automated PII Masking</option></select></label>{btn("Run test", "secondary")}</div>'
            f'<div style="margin-top: 14px; padding: 12px 14px; background: {OKT}; border-radius: 6px; font-size: 14px; line-height: 20px">{icon("check", 16, OK)} <strong style="font-weight: 600">Valid output</strong> · Economical model · 5.2 s · 2,940 in / 640 out tokens<br>Risk level 4: "A masking pipeline that misses free-text columns creates false assurance." Evidence grounded.</div>'
            f'<div style="display: flex; gap: 16px; margin-top: 10px; font-size: 14px"><a href="#">Raw output</a><a href="#">Validation details (0 errors, 1 warning)</a></div>')
    vers = table(["Version", "Status", "Change note", "Runs"], [("v3", badge("Draft", MUTED, "#EEF1F4", "○"), "Primary switched to economical model for cost", "—"), ("v2", badge("Published", OK, OKT, "✓"), "Added data classification custom field", "44"), ("v1", badge("Superseded", MUTED, "#EEF1F4", "–"), "Initial version", "12")], ["left", "left", "left", "right"])
    head = (f'<div style="display: flex; align-items: center; gap: 12px; flex-wrap: wrap">{h1("Security agent")}{ACTIVE}<span style="font-size: 13px; color: {MUTED}">security-agent · v2 published 6 Dec</span>'
            f'<span style="margin-left: auto; display: flex; gap: 8px">{btn("Discard draft", "ghost")}{btn("Save draft", "secondary")}{btn("Publish v3")}</span></div>'
            f'<div style="padding: 10px 14px; background: {INFOT}; border-radius: 6px; font-size: 14px">Editing draft v3. Published versions never change, so earlier evaluations keep showing the version they used. Publishing needs a change note and a passing test.</div>')
    main = (head + tabs(["Overview", "Configuration", "Versions 3", "Executions", "Test"], "Configuration")
            + f'<div style="display: flex; flex-wrap: wrap; gap: 20px; align-items: flex-start"><nav aria-label="Configuration sections" style="flex: 1 1 200px; max-width: 220px; background: {SURF}; border: 1px solid {LINE}; border-radius: 8px; padding: 8px">{secs}</nav>'
            + f'<div style="flex: 999 1 560px; min-width: 0; display: flex; flex-direction: column; gap: 16px">{panel(form, "Model chain and execution", actions=badge("Changes create a new version", MUTED, "#EEF1F4"))}{panel(test, "Test this draft")}{panel(vers, "Version history", actions=f"<a href=\'#\' style=\'font-size: 14px\'>Compare v3 with v2</a>")}</div></div>')
    return shell("Agent configuration", "AI agents", ["Admin", "AI agents", "Security agent"], main, user=ADM, sections=SEC, h=1160, notif="2")

def models():
    prov = table(["Provider", "Adapter", "Credential", "Rate limit", "Status"], [
        ('<a href="#">Anthropic</a>', "Anthropic", f'{icon("check", 14, OK)} Environment variable ANTHROPIC_API_KEY', "50 per minute", badge("Enabled", OK, OKT, "●")),
        ('<a href="#">Fallback provider</a>', "OpenAI-compatible", f'{icon("x", 14, BAD)} Not configured', "30 per minute", badge("Enabled", OK, OKT, "●")),
        ('<a href="#">Fake (tests)</a>', "Fake", "Not needed", "—", badge("Demo only", MUTED, "#EEF1F4"))], ["left", "left", "left", "right", "left"])
    up = badge("Up · 2 min ago", OK, OKT, "●")
    mods = table(["Model", "Provider", "Availability", "Assigned agents", "Usage (30 days)", "Estimated cost", "Failure rate"], [
        ('<a href="#">Reasoning model</a>', "Anthropic", up, "21 primary", "1.9 M tokens", "₹1,840", "1.8%"),
        ('<a href="#">Economical model</a>', "Anthropic", up, "2 primary · 21 fallback", "0.4 M tokens", "n/a (no pricing)", "0.5%"),
        ('<a href="#">Fallback provider model</a>', "Fallback provider", badge("Down · credential missing", BAD, BADT, "●"), "0", "—", "—", "—"),
        ('<a href="#">Fake model</a>', "Fake", up, "Tests only", "—", "—", "—")], ["left", "left", "left", "left", "right", "right", "right"])
    drawer = (f'<div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 14px; font-size: 14px">'
              + "".join(f'<div><div style="font-size: 13px; color: {MUTED}">{k}</div><div style="margin-top: 2px">{v}</div></div>' for k, v in [("Structured output", "Tool use"), ("System prompt", "Supported"), ("Temperature", "Supported, 0–1"), ("Context / max output", "200,000 / 8,192 tokens"), ("Pricing per million tokens", "Entered by admin · as of 1 Dec"), ("Reliability, last 15 min", "38 calls · 1 failure · circuit closed")])
              + f'</div><div style="display: flex; gap: 8px; margin-top: 16px">{btn("Run health check", "secondary", small=True)}{btn("Edit model", "secondary", small=True)}{btn("Disable model", "ghost", small=True)}</div>')
    main = (f'<div style="display: flex; align-items: center; gap: 12px">{h1("Models")}<span style="margin-left: auto; display: flex; gap: 8px">{btn("Register provider", "secondary")}{btn("Register model", ic="plus")}</span></div>'
            + f'<div style="display: flex; gap: 10px; align-items: center; padding: 10px 14px; background: {WARNT}; border-radius: 6px; font-size: 14px">{icon("alert", 16, WARN)}1 model has no pricing, so its costs show as n/a. <a href="#">Add pricing</a></div>'
            + panel(prov, "Providers") + panel(mods, "Models") + panel(drawer, "Reasoning model details", variant="default", actions=up)
            + f'<div style="font-size: 13px; color: {MUTED}">All costs are estimates based on prices entered by administrators, using the price recorded at the time of each call. API keys are never shown or sent to the browser.</div>')
    return shell("Model management", "Models", ["Admin", "Models"], main, user=ADM, sections=SEC, h=1060, notif="2")

def categories():
    cats = [("Development", 5), ("Infrastructure", 5), ("Database", 3), ("Security &amp; Compliance", 4), ("HR", 4), ("Finance", 3), ("Marketing", 3), ("Administration", 3)]
    clist = "".join(f'<a href="#" {"aria-current=\"page\"" if n == "Database" else ""} style="display: flex; justify-content: space-between; padding: 9px 12px; border-radius: 6px; font-size: 14px; text-decoration: none; color: {INK}; {"background: " + PINET + "; font-weight: 600;" if n == "Database" else ""}"><span>{n}</span><span class="tnum" style="color: {MUTED}; font-weight: 400">{c} agents</span></a>' for n, c in cats)
    def fld(label, inner):
        return f'<div style="display: grid; grid-template-columns: 170px minmax(0, 1fr); gap: 12px; align-items: start; padding: 10px 0; border-top: 1px solid {LINE}"><span style="font-size: 14px; font-weight: 500; padding-top: 6px">{label}</span><div>{inner}</div></div>'
    kw = " ".join(badge(k, INK, "#EEF1F4") for k in ["sql", "database", "migration", "schema", "index", "snapshot"]) + ' <a href="#" style="font-size: 13px">Add keyword</a>'
    def amap(n, role):
        return f'<div style="display: flex; align-items: center; gap: 10px; padding: 6px 0"><span style="font-size: 14px; flex: 1">{n}</span><select aria-label="Role for {n}" style="font: inherit; font-size: 14px; border: 1px solid {LINE2}; border-radius: 6px; padding: 6px 10px; background: {SURF}"><option>{role}</option></select></div>'
    editor = (fld("Description", f'<textarea rows="2" style="width: 100%; box-sizing: border-box; font: inherit; font-size: 14px; border: 1px solid {LINE2}; border-radius: 6px; padding: 8px 10px">Databases and data stores: schemas, migrations, queries, performance, backups and data copies between environments.</textarea>')
              + fld("Keywords", kw) + fld("Department priors", f'<span style="font-size: 14px">DBA 0.30</span> <a href="#" style="font-size: 13px">Add</a>')
              + fld("Selection", f'<label style="font-size: 14px; margin-right: 16px"><input type="radio" name="m" checked> Automatic</label><label style="font-size: 14px"><input type="radio" name="m"> Hybrid (someone confirms the specialists)</label>')
              + fld("Mandatory criteria", badge("Feasibility", INK, "#EEF1F4") + " " + badge("Risk level", INK, "#EEF1F4"))
              + fld("Specialists", amap("DBA agent", "Mandatory") + amap("Security agent", "Mandatory") + amap("Performance agent", "Default") + '<a href="#" style="font-size: 14px">Add specialist</a>')
              + f'<div style="display: flex; gap: 10px; align-items: center; padding-top: 12px; border-top: 1px solid {LINE}"><span style="font-size: 13px; color: {OK}">{icon("check", 14, OK)} Mandatory criteria are covered by mandatory specialists. Changes apply to new evaluations only.</span><span style="margin-left: auto; display: flex; gap: 8px">{btn("Cancel", "secondary")}{btn("Save category")}</span></div>')
    crit = ["Impact", "Feasibility", "Cost", "Alignment", "Complexity", "Risk"]
    data = [("Development", ["baseline", "developer", "baseline", "baseline", "developer", "qa"]), ("Infrastructure", ["baseline", "devops", "finops", "baseline", "devops", "fill"]),
            ("Database", ["baseline", "dba", "baseline", "baseline", "fill", "dba, security"]), ("Security &amp; Compl.", ["baseline", "fill", "baseline", "baseline", "fill", "security, compliance"]),
            ("HR", ["baseline", "hr-operations", "baseline", "baseline", "fill", "compliance"]), ("Finance", ["financial-analyst", "fill", "financial-analyst", "baseline", "fill", "fill"]),
            ("Marketing", ["baseline", "fill", "baseline", "marketing-strategist", "fill", "fill"]), ("Administration", ["baseline", "operations", "cost-optimization", "baseline", "operations", "operations"])]
    def cell(v):
        c = MUTED if v in ("baseline", "fill") else INK
        return f'<span style="color: {c}">{"coverage fill" if v == "fill" else v}</span>'
    matrix = table(["Category"] + crit, [[n] + [cell(v) for v in vs] for n, vs in data])
    main = (f'<div style="display: flex; align-items: center; gap: 12px">{h1("Categories")}<span style="margin-left: auto">{btn("New category", ic="plus")}</span></div>'
            + f'<div style="display: flex; flex-wrap: wrap; gap: 20px; align-items: flex-start"><nav aria-label="Categories" style="flex: 1 1 220px; max-width: 260px; background: {SURF}; border: 1px solid {LINE}; border-radius: 8px; padding: 8px">{clist}</nav>'
            + f'<div style="flex: 999 1 560px; min-width: 0">{panel(editor, "Database")}</div></div>'
            + panel(matrix + f'<div style="font-size: 13px; color: {MUTED}; margin-top: 10px">Shows which mandatory specialist covers each criterion as primary. Baseline is the Business Impact agent; coverage fill adds the Solution Architect or Risk agent at run time when nothing else covers a criterion.</div>', "Coverage matrix", actions=f'<a href="#" style="font-size: 14px">Switch to categories × specialists</a>'))
    return shell("Category configuration", "Categories", ["Admin", "Categories"], main, user=ADM, sections=SEC, h=1120, notif="2")
