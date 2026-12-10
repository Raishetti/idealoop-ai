"""Shared markup helpers for the IdeaLoop AI Design canvas (tokens from docs/03-design/design-system.md)."""
INK, MUTED, CANVAS, SURF, LINE, LINE2 = "#1B2430", "#5B6675", "#F3F5F7", "#FFFFFF", "#DCE1E7", "#7D8796"
PINE, PINED, PINET = "#155E52", "#0E453C", "#E3F0ED"
MARI, MARIK, MARIT = "#E0A21B", "#7A5300", "#FDF4DC"
OK, OKT, WARN, WARNT, BAD, BADT, INFO, INFOT = "#276B43", "#E6F2EA", "#9A4A0C", "#FBEBDD", "#B3261E", "#F9E3E1", "#2F6599", "#E3ECF6"
STATUS = {
 "Draft": ("○", MUTED, "#EEF1F4"), "Submitted": ("◔", INFO, INFOT), "AI evaluated": ("◑", MARIK, MARIT),
 "Under review": ("◕", "#5A3F9E", "#EEE8F8"), "Needs revision": ("↺", WARN, WARNT), "Committee review": ("◉", "#3F4C8A", "#E6E9F5"),
 "Approved": ("✓", OK, OKT), "Rejected": ("✕", BAD, BADT), "Parked": ("‖", MUTED, "#EEF1F4"),
 "In implementation": ("▶", PINE, PINET), "Completed": ("★", "#1F5C3A", "#DDEFE3"),
}
ICONS = {
 "home": '<path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/>',
 "bulb": '<path d="M9 18h6"/><path d="M10 21h4"/><path d="M12 3a6 6 0 0 0-4 10.5c.7.7 1 1.5 1 2.5h6c0-1 .3-1.8 1-2.5A6 6 0 0 0 12 3z"/>',
 "plus": '<path d="M12 5v14"/><path d="M5 12h14"/>',
 "review": '<path d="M9 11l3 3 8-8"/><path d="M20 12v7a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h11"/>',
 "gavel": '<path d="M14 4l6 6"/><path d="M11 7l6 6"/><path d="M12.5 8.5L5 16l3 3 7.5-7.5"/><path d="M3 21h8"/>',
 "folder": '<path d="M3 7a1 1 0 0 1 1-1h5l2 2h9a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z"/>',
 "chart": '<path d="M4 20V10"/><path d="M10 20V4"/><path d="M16 20v-7"/><path d="M22 20H2"/>',
 "users": '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7"/><path d="M18 14a6 6 0 0 1 3.5 6"/>',
 "cpu": '<rect x="6" y="6" width="12" height="12" rx="2"/><path d="M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4"/>',
 "layers": '<path d="M12 3l9 5-9 5-9-5z"/><path d="M3 13l9 5 9-5"/>',
 "sliders": '<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>',
 "bell": '<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4z"/><path d="M10 20a2 2 0 0 0 4 0"/>',
 "search": '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
 "check": '<path d="M5 12l5 5 9-10"/>',
 "x": '<path d="M6 6l12 12M18 6L6 18"/>',
 "alert": '<path d="M12 3l10 18H2z"/><path d="M12 10v5M12 18v.5"/>',
 "retry": '<path d="M4 12a8 8 0 0 1 14-5l2 2"/><path d="M20 4v5h-5"/><path d="M20 12a8 8 0 0 1-14 5l-2-2"/>',
 "lock": '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
 "chev": '<path d="M9 6l6 6-6 6"/>',
}
def icon(name, size=16, color="currentColor", label=None):
    a = f'role="img" aria-label="{label}"' if label else 'aria-hidden="true"'
    return f'<svg {a} width="{size}" height="{size}" viewBox="0 0 24 24" fill="none" stroke="{color}" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" style="flex: none">{ICONS[name]}</svg>'

def doc(title, body, w=1440, h=1100):
    return f'''<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>{title}</title>
<script src="./support.js"></script>
</head>
<body>
<x-dc>
<helmet>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=Public+Sans:wght@400;500;600;700&amp;display=swap" rel="stylesheet">
<style>
body{{margin:0;background:{CANVAS}}}
a{{color:{PINE}}}a:hover{{color:{PINED}}}
button{{font-family:inherit}}
.tnum{{font-variant-numeric:tabular-nums}}
</style>
</helmet>
{body}
</x-dc>
<script type="text/x-dc" data-dc-script data-props='{{"$preview":{{"width":{w},"height":{h}}}}}'>
class Component extends DCLogic {{
renderVals() {{
return {{}};
}}
}}
</script>
</body>
</html>
'''

NAV = [
 (None, [("Home", "home", None), ("My ideas", "bulb", "2"), ("Submit an idea", "plus", None)]),
 ("Review", [("Reviews", "review", "3"), ("Committee", "gavel", "1")]),
 ("Delivery", [("Projects", "folder", None), ("Analytics", "chart", None)]),
 ("Admin", [("Users and roles", "users", None), ("AI agents", "cpu", None), ("Models", "layers", None), ("Categories", "sliders", None)]),
]
def sidebar(active, user=("NI", "Neha Iyer", "Employee · DBA"), sections=None):
    secs = sections or [0]
    out = [f'<nav aria-label="Main" style="flex: 1 1 240px; max-width: 240px; background: {INK}; color: #FFFFFF; padding: 20px 12px; box-sizing: border-box; display: flex; flex-direction: column; gap: 4px">',
           '<div style="display: flex; align-items: center; gap: 10px; padding: 4px 10px 20px">'
           f'<svg aria-hidden="true" width="26" height="26" viewBox="0 0 26 26"><circle cx="13" cy="13" r="10" fill="none" stroke="{MARI}" stroke-width="2.5"/><circle cx="13" cy="3" r="3" fill="#FFFFFF"/></svg>'
           '<span style="font-size: 17px; font-weight: 700">IdeaLoop AI</span></div>']
    for i in secs:
        head, items = NAV[i]
        if head:
            out.append(f'<div style="font-size: 12px; color: #A9B2BF; padding: 16px 10px 6px">{head}</div>')
        for label, ic, cnt in items:
            on = label == active
            st = f"background: rgba(227,240,237,.14); box-shadow: inset 3px 0 0 {MARI};" if on else ""
            c = f'<span class="tnum" style="margin-left: auto; font-size: 12px; background: rgba(255,255,255,.14); border-radius: 10px; padding: 1px 8px">{cnt}</span>' if cnt else ""
            cur = ' aria-current="page"' if on else ""
            out.append(f'<a href="#"{cur} style="display: flex; align-items: center; gap: 10px; padding: 9px 10px; border-radius: 6px; color: #FFFFFF; text-decoration: none; font-size: 14px; {st}">{icon(ic, 18)}<span>{label}</span>{c}</a>')
    out.append(f'<div style="margin-top: auto; display: flex; align-items: center; gap: 10px; padding: 16px 10px 4px; border-top: 1px solid rgba(255,255,255,.12)">'
               f'<span style="width: 32px; height: 32px; border-radius: 16px; background: {PINE}; display: flex; align-items: center; justify-content: center; font-size: 13px; font-weight: 600">{user[0]}</span>'
               f'<span style="display: flex; flex-direction: column"><span style="font-size: 14px">{user[1]}</span><span style="font-size: 12px; color: #A9B2BF">{user[2]}</span></span></div></nav>')
    return "\n".join(out)

def topbar(crumbs, notif="3"):
    cr = ' <span aria-hidden="true" style="color: #A9B2BF">/</span> '.join(
        (f'<a href="#" style="color: {MUTED}; text-decoration: none">{c}</a>' if i < len(crumbs) - 1 else f'<span style="color: {INK}; font-weight: 500">{c}</span>') for i, c in enumerate(crumbs))
    return (f'<header style="background: {SURF}; border-bottom: 1px solid {LINE}; padding: 10px 24px; display: flex; flex-wrap: wrap; align-items: center; gap: 16px">'
            f'<nav aria-label="Breadcrumb" style="font-size: 14px; display: flex; gap: 8px; align-items: center">{cr}</nav>'
            f'<label style="margin-left: auto; display: flex; align-items: center; gap: 8px; border: 1px solid {LINE2}; border-radius: 6px; padding: 7px 10px; width: 260px; max-width: 100%; color: {MUTED}; font-size: 14px">{icon("search")}<input aria-label="Search ideas" placeholder="Search ideas  ( / )" style="border: 0; outline: 0; font: inherit; flex: 1; min-width: 0; background: transparent"></label>'
            f'<button aria-label="Notifications, {notif} unread" style="position: relative; width: 40px; height: 40px; border: 0; background: transparent; color: {INK}; border-radius: 6px">{icon("bell", 20)}<span class="tnum" style="position: absolute; top: 4px; right: 4px; background: {PINE}; color: #FFFFFF; font-size: 11px; border-radius: 8px; padding: 0 5px">{notif}</span></button>'
            f'</header><div style="background: {MARIT}; color: {MARIK}; font-size: 13px; padding: 6px 24px">Demo environment with fictional data. Values on this mockup are illustrative.</div>')

def shell(title, active, crumbs, main, user=None, sections=None, w=1440, h=1100, notif="3"):
    body = (f'<div style="min-height: {h}px; display: flex; flex-wrap: wrap; background: {CANVAS}; font-family: \'Public Sans\', system-ui, sans-serif; color: {INK}">'
            + sidebar(active, user or ("NI", "Neha Iyer", "Employee · DBA"), sections)
            + f'<div style="flex: 999 1 560px; min-width: 0; display: flex; flex-direction: column">{topbar(crumbs, notif)}'
            + f'<main style="padding: 24px; max-width: 1360px; width: 100%; box-sizing: border-box; display: flex; flex-direction: column; gap: 20px">{main}</main></div></div>')
    return doc(title, body, w, h)

def badge(text, fg, bg, glyph=None):
    g = f'<span aria-hidden="true">{glyph}</span>' if glyph else ""
    return f'<span style="display: inline-flex; align-items: center; gap: 5px; font-size: 12px; font-weight: 500; color: {fg}; background: {bg}; border-radius: 6px; padding: 3px 8px; white-space: nowrap">{g}{text}</span>'
def status(s):
    g, fg, bg = STATUS[s]; return badge(s, fg, bg, g)
def ai_tag(method):
    return (f'<span style="display: inline-flex; align-items: center; gap: 8px; font-size: 13px; color: {MUTED}">'
            f'<span style="font-size: 12px; font-weight: 600; color: {MARIK}; background: {MARIT}; border: 1px solid {MARI}; border-radius: 6px; padding: 1px 7px">AI</span>{method}</span>')
def btn(label, kind="primary", ic=None, small=False):
    pad = "6px 12px" if small else "9px 16px"
    st = {"primary": f"background: {PINE}; color: #FFFFFF; border: 1px solid {PINE};",
          "secondary": f"background: {SURF}; color: {INK}; border: 1px solid {LINE2};",
          "ghost": f"background: transparent; color: {PINE}; border: 1px solid transparent;",
          "danger": f"background: {SURF}; color: {BAD}; border: 1px solid {BAD};"}[kind]
    i = icon(ic) if ic else ""
    return f'<button style="{st} border-radius: 6px; padding: {pad}; font-size: 14px; font-weight: 500; display: inline-flex; align-items: center; gap: 6px; cursor: pointer; white-space: nowrap">{i}{label}</button>'
def panel(inner, title=None, variant="default", actions="", pad=20):
    border = {"default": f"1px solid {LINE}", "ai": f"1px solid {LINE}", "provisional": f"1.5px dashed {LINE2}"}[variant]
    rule = f"box-shadow: inset 3px 0 0 {MARI};" if variant == "ai" else ""
    head = (f'<div style="display: flex; align-items: center; gap: 12px; margin-bottom: 14px"><h3 style="margin: 0; font-size: 16px; line-height: 24px; font-weight: 600">{title}</h3><div style="margin-left: auto; display: flex; gap: 8px">{actions}</div></div>' if title else "")
    return f'<section style="background: {SURF}; border: {border}; border-radius: 8px; padding: {pad}px; {rule}">{head}{inner}</section>'
def score_range(score, lo, hi, conf, dashed=False, big=True):
    bs = f"1.5px dashed {LINE2}" if dashed else f"1px solid {LINE}"
    return (f'<div style="display: flex; align-items: flex-end; gap: 20px; flex-wrap: wrap">'
            f'<div class="tnum" style="font-size: {40 if big else 28}px; line-height: 1; font-weight: 700">{score}</div>'
            f'<div style="flex: 1; min-width: 220px"><div role="img" aria-label="Score {score}, likely range {lo} to {hi} out of 100" style="position: relative; height: 12px; background: #EEF1F4; border: {bs}; border-radius: 6px">'
            f'<div style="position: absolute; left: {lo}%; width: {hi-lo}%; top: 0; bottom: 0; background: #B9D6CF; border-radius: 6px"></div>'
            f'<div style="position: absolute; left: calc({score}% - 1.5px); top: -4px; width: 3px; height: 20px; background: {PINE}; border-radius: 2px"></div></div>'
            f'<div style="display: flex; justify-content: space-between; font-size: 12px; color: {MUTED}; margin-top: 6px"><span>0</span><span>{conf} · likely {lo}–{hi}</span><span>100</span></div></div></div>')
def rating_bar(r, inverted=False):
    full = int(r); frac = r - full
    segs = "".join(f'<span style="width: 18px; height: 8px; border-radius: 2px; background: {PINE if i < full else ("#7FB3A8" if (i == full and frac >= .5) else "#E3E7EC")}"></span>' for i in range(5))
    return f'<span role="img" aria-label="{r} of 5{", lower is better" if inverted else ""}" style="display: inline-flex; gap: 3px">{segs}</span>'
def loop_rail(stages, current, notes=None):
    notes = notes or {}
    cells = []
    for i, s in enumerate(stages):
        done, cur = i < current, i == current
        node = (f'<span style="width: 14px; height: 14px; border-radius: 7px; background: {PINE}; box-shadow: 0 0 0 4px {PINET}"></span>' if cur else
                f'<span style="width: 10px; height: 10px; border-radius: 5px; background: {PINE}"></span>' if done else
                f'<span style="width: 10px; height: 10px; border-radius: 5px; border: 2px solid {LINE2}; box-sizing: border-box; background: {SURF}"></span>')
        track = "" if i == len(stages) - 1 else f'<span style="flex: 1; height: 2px; background: {PINE if done else LINE}"></span>'
        lab = f'<div style="font-size: 12px; color: {INK if (done or cur) else MUTED}; font-weight: {600 if cur else 400}; margin-top: 8px; white-space: nowrap">{s}</div>'
        sub = f'<div style="font-size: 12px; color: {MUTED}">{notes[i]}</div>' if i in notes else ""
        cells.append(f'<li style="flex: 1; min-width: 90px; list-style: none"><div style="display: flex; align-items: center; gap: 0; height: 14px">{node}{track}</div>{lab}{sub}</li>')
    return f'<ol aria-label="Idea journey: currently {stages[current]}" style="display: flex; margin: 0; padding: 0; gap: 0">{"".join(cells)}</ol>'
def table(headers, rows, align=None):
    align = align or ["left"] * len(headers)
    th = "".join(f'<th scope="col" style="text-align: {a}; font-size: 13px; font-weight: 500; color: {MUTED}; padding: 10px 12px; border-bottom: 1px solid {LINE}; white-space: nowrap">{h}</th>' for h, a in zip(headers, align))
    trs = "".join("<tr>" + "".join(f'<td class="tnum" style="text-align: {a}; font-size: 14px; padding: 11px 12px; border-bottom: 1px solid {LINE}; vertical-align: middle">{c}</td>' for c, a in zip(r, align)) + "</tr>" for r in rows)
    return f'<div style="overflow-x: auto"><table style="width: 100%; border-collapse: collapse"><thead><tr>{th}</tr></thead><tbody>{trs}</tbody></table></div>'
def stat(label, value, sub="", link=False):
    return (f'<div style="background: {SURF}; border: 1px solid {LINE}; border-radius: 8px; padding: 16px; min-width: 0">'
            f'<div style="font-size: 13px; color: {MUTED}">{label}</div><div class="tnum" style="font-size: 28px; font-weight: 600; line-height: 36px; margin-top: 4px">{value}</div>'
            f'<div style="font-size: 13px; color: {MUTED}">{sub}</div></div>')
def chip_agent(name, state="done", t=""):
    ring = {"done": OK, "run": MARI, "wait": LINE2, "fail": BAD, "skip": LINE}[state]
    ic = {"done": icon("check", 14, OK), "run": "", "wait": "", "fail": icon("x", 14, BAD), "skip": ""}[state]
    return (f'<span style="display: inline-flex; align-items: center; gap: 8px; border: 1px solid {LINE}; border-radius: 18px; padding: 4px 10px 4px 4px; font-size: 13px; background: {SURF}">'
            f'<span style="width: 22px; height: 22px; border-radius: 11px; border: 2px solid {ring}; display: flex; align-items: center; justify-content: center; font-size: 11px; font-weight: 600; box-sizing: border-box">{name[0]}</span>{name}{ic}<span class="tnum" style="color: {MUTED}">{t}</span></span>')
def h1(text):
    return f'<h1 style="margin: 0; font-size: 24px; line-height: 32px; font-weight: 600">{text}</h1>'
def tabs(items, active):
    out = []
    for t in items:
        on = t.split(" ")[0] == active.split(" ")[0]
        st = f"color: {INK}; font-weight: 600; box-shadow: inset 0 -2px 0 {PINE};" if on else f"color: {MUTED};"
        cur = ' aria-current="page"' if on else ""
        out.append(f'<a href="#"{cur} style="padding: 10px 2px; text-decoration: none; font-size: 14px; {st}">{t}</a>')
    return f'<nav aria-label="Idea sections" style="display: flex; gap: 24px; border-bottom: 1px solid {LINE}; flex-wrap: wrap">{"".join(out)}</nav>'
