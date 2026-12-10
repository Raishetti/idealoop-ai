"""Phase 5 accessibility audit (NFR-10): axe-core WCAG 2.1 A/AA rules on key screens, plus keyboard checks.

Usage: python3 -I e2e/a11y.py   (env: E2E_BASE, E2E_DB, E2E_PASSWORD, AXE_PATH, E2E_OUT)
"""
import json, os, re, subprocess, sys
from playwright.sync_api import sync_playwright, expect, Page

BASE = os.environ.get("E2E_BASE", "http://localhost:4173")
DB = os.environ.get("E2E_DB", "postgresql://idealoop:idealoop_local@localhost:5432/idealoop_demo")
PASSWORD = os.environ["E2E_PASSWORD"]
AXE = os.environ.get("AXE_PATH", "/home/claude/tools/node_modules/axe-core/axe.min.js")
OUT = os.environ.get("E2E_OUT", "docs/05-testing/evidence/a11y")
os.makedirs(OUT, exist_ok=True)
expect.set_options(timeout=15_000)


def ref(code: str) -> str:
    r = subprocess.run(["psql", DB, "-At"], input=f"SELECT id FROM ideas WHERE reference_code = '{code}'", capture_output=True, text=True, check=True)
    return r.stdout.strip()


def pid(code: str) -> str:
    q = f"SELECT p.id FROM implementation_projects p JOIN ideas i ON i.id = p.idea_id WHERE i.reference_code = '{code}'"
    return subprocess.run(["psql", DB, "-At"], input=q, capture_output=True, text=True, check=True).stdout.strip()


def login(page: Page, email: str):
    page.goto(f"{BASE}/login")
    page.get_by_label("Work email").fill(email)
    page.get_by_label("Password", exact=True).fill(PASSWORD)
    page.get_by_role("button", name="Sign in").click()
    expect(page).not_to_have_url(re.compile(r"/login"))


def axe(page: Page, name: str) -> dict:
    page.wait_for_load_state("networkidle")
    page.add_script_tag(path=AXE)
    res = page.evaluate("""async () => {
        const r = await axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] } });
        return r.violations.map(v => ({ id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.length,
                                        targets: v.nodes.slice(0, 3).map(n => n.target.join(' ')) }));
    }""")
    page.screenshot(path=f"{OUT}/{name}.png")
    return {"screen": name, "violations": res}


SCREENS = [
    (None, "login", lambda: f"{BASE}/login", None),
    ("neha.iyer@northwind.demo", "employee-home", lambda: f"{BASE}/", None),
    ("neha.iyer@northwind.demo", "idea-form", lambda: f"{BASE}/ideas/new", None),
    ("neha.iyer@northwind.demo", "idea-detail-evaluation", lambda: f"{BASE}/ideas/{ref('IDEA-007')}", "Evaluation"),
    ("arjun.patel@northwind.demo", "review-queue", lambda: f"{BASE}/reviews", None),
    ("arjun.patel@northwind.demo", "review-form", lambda: f"{BASE}/ideas/{ref('IDEA-001')}", "Reviews"),
    ("priya.menon@northwind.demo", "committee-queue", lambda: f"{BASE}/committee", None),
    ("priya.menon@northwind.demo", "transparency", lambda: f"{BASE}/ideas/{ref('IDEA-001')}", "Evaluation:Transparency"),
    ("kiran.rao@northwind.demo", "project-detail", lambda: f"{BASE}/implementation/{pid('IDEA-003')}", None),
    ("priya.menon@northwind.demo", "analytics", lambda: f"{BASE}/analytics", None),
    ("admin@northwind.demo", "admin-users", lambda: f"{BASE}/admin/users", None),
    ("admin@northwind.demo", "admin-ai-dashboard", lambda: f"{BASE}/admin/ai", None),
    ("admin@northwind.demo", "admin-categories", lambda: f"{BASE}/admin/ai/categories", None),
]


def keyboard_checks(page: Page) -> list:
    out = []
    page.goto(f"{BASE}/login")
    page.keyboard.press("Tab")
    first = page.evaluate("document.activeElement && (document.activeElement.textContent || document.activeElement.getAttribute('aria-label') || document.activeElement.name)")
    out.append({"check": "login: first Tab reaches a form control or skip link", "value": first, "pass": bool(first)})
    login(page, "priya.menon@northwind.demo")
    page.keyboard.press("Tab")
    skip = page.evaluate("document.activeElement.textContent")
    out.append({"check": "app: first Tab is the skip link", "value": skip, "pass": "Skip to content" in (skip or "")})
    page.keyboard.press("Enter")
    main_focused = page.evaluate("document.activeElement.id === 'main' || !!document.activeElement.closest('#main')")
    out.append({"check": "skip link moves focus to main", "value": main_focused, "pass": main_focused})
    # Visible focus ring on a focused button
    page.goto(f"{BASE}/ideas/{ref('IDEA-005')}")
    btn = page.get_by_role("button", name="Record decision").first
    btn.focus()
    ring = page.evaluate("""() => { const s = getComputedStyle(document.activeElement);
        return s.outlineStyle !== 'none' && s.outlineWidth !== '0px' || s.boxShadow !== 'none'; }""")
    out.append({"check": "focused button shows a focus indicator", "value": ring, "pass": ring})
    # Modal: opens with Enter, traps focus, closes with Escape and returns focus
    page.keyboard.press("Enter")
    dlg = page.get_by_role("dialog")
    expect(dlg).to_be_visible()
    inside = []
    for _ in range(25):
        page.keyboard.press("Tab")
        inside.append(page.evaluate("!!document.activeElement.closest('[role=dialog]')"))
    out.append({"check": "modal traps focus over 25 Tab presses", "value": all(inside), "pass": all(inside)})
    page.keyboard.press("Escape")
    closed = dlg.count() == 0
    back = page.evaluate("document.activeElement.textContent")
    out.append({"check": "Escape closes the modal", "value": closed, "pass": closed})
    out.append({"check": "focus returns to the opening button", "value": back, "pass": "Record decision" in (back or "")})
    # Tabs are operable with arrow keys
    page.get_by_role("tab", name="Overview").first.focus()
    page.keyboard.press("ArrowRight")
    sel = page.evaluate("document.activeElement.getAttribute('role') === 'tab' && document.activeElement.textContent")
    out.append({"check": "tab list responds to arrow keys", "value": sel, "pass": bool(sel) and "Overview" not in sel})
    return out


def main():
    results, current = [], None
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path="/usr/bin/google-chrome", headless=True)
        ctx = browser.new_context(viewport={"width": 1440, "height": 900})
        page = ctx.new_page()
        for who, name, url, tab in SCREENS:
            if who != current:
                ctx.clear_cookies()
                page.goto(f"{BASE}/login")
                page.evaluate("localStorage.clear(); sessionStorage.clear()")
                if who:
                    login(page, who)
                current = who
            page.goto(url())
            if tab:
                for t in tab.split(":"):
                    page.get_by_role("tab", name=t).first.click()
            results.append(axe(page, name))
        ctx.close()
        ctx = browser.new_context(viewport={"width": 1440, "height": 900})
        kb = keyboard_checks(ctx.new_page())
        # Narrow viewport (mobile) smoke: no horizontal overflow on two key screens
        m = browser.new_context(viewport={"width": 390, "height": 844})
        mp = m.new_page()
        login(mp, "neha.iyer@northwind.demo")
        overflow = {}
        for name, url in [("home", f"{BASE}/"), ("idea-detail", f"{BASE}/ideas/{ref('IDEA-007')}")]:
            mp.goto(url)
            mp.wait_for_load_state("networkidle")
            overflow[name] = mp.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
            mp.screenshot(path=f"{OUT}/mobile-{name}.png")
        browser.close()
    summary = {
        "screens": len(results),
        "violations": sum(len(r["violations"]) for r in results),
        "serious_or_critical": sum(1 for r in results for v in r["violations"] if v["impact"] in ("serious", "critical")),
        "keyboard_pass": all(k["pass"] for k in kb),
        "mobile_overflow_px": overflow,
    }
    json.dump({"summary": summary, "axe": results, "keyboard": kb}, open(f"{OUT}/results.json", "w"), indent=2)
    print(json.dumps(summary))
    for r in results:
        for v in r["violations"]:
            print(f"  {r['screen']}: {v['impact']} {v['id']} ({v['nodes']}) {v['help']} :: {v['targets'][:2]}")
    for k in kb:
        print(f"  KB {'PASS' if k['pass'] else 'FAIL'} {k['check']} -> {k['value']}")
    sys.exit(0 if summary["violations"] == 0 and summary["keyboard_pass"] and all(v <= 0 for v in overflow.values()) else 1)


if __name__ == "__main__":
    main()
