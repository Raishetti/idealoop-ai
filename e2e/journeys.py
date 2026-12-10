"""Phase 5 end-to-end journeys J1–J6 (docs/03-design/user-journeys.md).

Runs against a freshly seeded demo stack (TEST ENVIRONMENT: scripted AI provider enabled with
ALLOW_FAKE_PROVIDER=true; AI outputs are test fixtures, not model judgements). Each step acts through the
browser, saves a screenshot, and is checked against the database. Console errors and HTTP 5xx responses fail
the journey.

Usage: python3 -I e2e/journeys.py [J1 J2 ...]   (env: E2E_BASE, E2E_DB, E2E_PASSWORD, E2E_OUT)
"""
import json, os, re, subprocess, sys, time, traceback
from playwright.sync_api import sync_playwright, expect, Page

BASE = os.environ.get("E2E_BASE", "http://localhost:4173")
DB = os.environ.get("E2E_DB", "postgresql://idealoop:idealoop_local@localhost:5432/idealoop_demo")
PASSWORD = os.environ["E2E_PASSWORD"]
OUT = os.environ.get("E2E_OUT", "docs/05-testing/evidence/e2e")
os.makedirs(OUT, exist_ok=True)
expect.set_options(timeout=20_000)


def sql(q: str, *args) -> list:
    """Read-only check against the database (psql with bound variables)."""
    cmd = ["psql", DB, "-At", "-F", "\t", "-v", "ON_ERROR_STOP=1"]
    for i, a in enumerate(args):
        cmd += ["-v", f"p{i}={a}"]
    res = subprocess.run(cmd, input=q, capture_output=True, text=True)
    if res.returncode != 0:
        raise RuntimeError(f"SQL failed: {res.stderr.strip()[:300]}")
    return [line.split("\t") for line in res.stdout.strip().splitlines() if line]


class Journey:
    def __init__(self, name: str, page: Page):
        self.name, self.page, self.step_no, self.problems, self.client_errors = name, page, 0, [], []
        # Browser "Failed to load resource" lines duplicate network events, which are tracked below.
        page.on("console", lambda m: m.type == "error" and "Failed to load resource" not in m.text and self.problems.append(f"console: {m.text[:200]}"))
        page.on("response", self._response)
        page.on("pageerror", lambda e: self.problems.append(f"pageerror: {str(e)[:200]}"))

    def _response(self, r):
        if r.status >= 500:
            self.problems.append(f"HTTP {r.status} {r.request.method} {r.url}")
        elif r.status >= 400 and not (r.status == 401 and r.url.endswith("/auth/refresh")):
            self.client_errors.append(f"{r.status} {r.request.method} {r.url.replace(BASE, '')}")

    def shot(self, label: str):
        self.step_no += 1
        self.page.screenshot(path=f"{OUT}/{self.name}-{self.step_no:02d}-{label}.png", full_page=False)


def login(page: Page, email: str):
    page.goto(f"{BASE}/login")
    page.get_by_label("Work email").fill(email)
    page.get_by_label("Password", exact=True).fill(PASSWORD)
    page.get_by_role("button", name="Sign in").click()
    expect(page).not_to_have_url(re.compile(r"/login"))


def idea_id(ref: str) -> str:
    return sql("SELECT id FROM ideas WHERE reference_code = :'p0'", ref)[0][0]


# ---------------------------------------------------------------- J1 employee
def j1(page: Page, j: Journey):
    login(page, "neha.iyer@northwind.demo")
    expect(page.get_by_text("IDEA-004").first).to_be_visible()
    j.shot("home-draft-needs-attention")

    iid = idea_id("IDEA-004")
    page.goto(f"{BASE}/ideas/{iid}")
    expect(page.get_by_role("button", name="Submit idea")).to_be_visible()
    j.shot("draft-detail")
    page.get_by_role("button", name="Submit idea").click()
    # Live pipeline (AC-07.2): categories, then specialist chips turn done; the page polls every 1.5 s.
    expect(page.get_by_text(re.compile("Database", re.I)).first).to_be_visible()
    j.shot("pipeline-running")
    for _ in range(60):
        st = sql("SELECT status FROM ideas WHERE id = :'p0'", iid)[0][0]
        if st == "AI_EVALUATED":
            break
        time.sleep(1)
    assert st == "AI_EVALUATED", f"IDEA-004 status {st}"
    page.reload()
    page.get_by_role("tab", name="Evaluation").click()
    expect(page.get_by_text(re.compile(r"Overall|score", re.I)).first).to_be_visible()
    j.shot("evaluation-report")
    # AC-10.3: per-criterion calculation lists contributors with role, rating and weight
    page.get_by_role("tab", name="Criteria").click()
    page.get_by_text("Feasibility").first.click()
    expect(page.get_by_text("Weight in this criterion").first).to_be_visible()
    j.shot("criterion-calculation")

    # Specialist drawer (Security)
    page.get_by_role("tab", name="Specialists").click()
    page.get_by_text("Security Agent").first.click()
    expect(page.get_by_role("dialog")).to_be_visible()
    j.shot("security-specialist")
    page.keyboard.press("Escape")

    # Suggestions: accept two, apply and resubmit -> version 2 and a new run
    page.get_by_role("tab", name="Suggestions").click()
    accepts = page.get_by_role("button", name="Accept")
    expect(accepts.first).to_be_visible()
    for _ in range(2):
        accepts.first.click()
        page.wait_for_timeout(600)
    # AC-20.2: a dismissed suggestion is hidden by default and shown with the filter
    before = page.get_by_role("button", name="Dismiss").count()
    page.get_by_role("button", name="Dismiss").first.click()
    expect(page.get_by_label(re.compile(r"Show dismissed \(1\)"))).to_be_visible()
    expect(page.get_by_role("button", name="Dismiss")).to_have_count(before - 1)
    page.get_by_label(re.compile(r"Show dismissed")).check()
    expect(page.get_by_text("Dismissed", exact=True).first).to_be_visible()
    j.shot("suggestions-accepted")
    page.get_by_role("button", name="Apply and resubmit").click()
    for _ in range(60):
        v, st = sql("SELECT current_version, status FROM ideas WHERE id = :'p0'", iid)[0]
        if v == "2" and st == "AI_EVALUATED":
            break
        time.sleep(1)
    assert (v, st) == ("2", "AI_EVALUATED"), f"after apply: version {v}, status {st}"
    page.reload()
    page.get_by_role("tab", name="History").click()
    j.shot("history-version-2")

    # Send to review
    page.get_by_role("button", name="Send to review").click()
    expect(page.get_by_text(re.compile("Under review", re.I)).first).to_be_visible()
    j.shot("sent-to-review")
    assert sql("SELECT status FROM ideas WHERE id = :'p0'", iid)[0][0] == "UNDER_REVIEW"
    assert int(sql("SELECT count(*) FROM idea_reviews WHERE idea_id = :'p0'", iid)[0][0]) >= 1

    page.goto(f"{BASE}/notifications")
    j.shot("notifications")


# ---------------------------------------------------------------- J2 reviewer
def j2(page: Page, j: Journey):
    login(page, "arjun.patel@northwind.demo")
    page.goto(f"{BASE}/reviews")
    expect(page.get_by_text("IDEA-001").first).to_be_visible()
    for col in ("Due", "AI score", "Idea status"):  # AC-21.2
        expect(page.get_by_role("columnheader", name=col)).to_be_visible()
    j.shot("review-queue")
    iid = idea_id("IDEA-001")
    page.get_by_text("IDEA-001").first.click()
    expect(page).to_have_url(re.compile(iid))

    page.get_by_role("tab", name="Similar ideas").click()
    expect(page.get_by_text("IDEA-003").first).to_be_visible()
    j.shot("similar-ideas")

    page.get_by_role("tab", name="Discussion").click()
    box = page.get_by_label("Add a comment")
    box.fill("How is idle detected? A heartbeat from the test runner, or CPU on the box?")
    page.get_by_role("button", name=re.compile("^Post")).click()
    expect(page.get_by_text("How is idle detected?").first).to_be_visible()
    j.shot("question-posted")

    page.get_by_role("tab", name="Reviews").click()
    page.get_by_text("Needs revision", exact=True).first.click()
    page.get_by_label("Feedback for the owner").fill(
        "Describe how idle is detected and how a booking is released safely when a regression run is still writing results."
    )
    page.get_by_label("Specific changes (one per line)").fill(
        "Explain how idle is detected\nDescribe what happens to a booking when a regression run overruns"
    )
    page.get_by_label("Feasibility rating").select_option("4")
    j.shot("review-form")
    page.get_by_role("button", name="Submit review").click()
    expect(page.get_by_text(re.compile("Needs revision", re.I)).first).to_be_visible()
    j.shot("review-submitted")
    rec = sql("SELECT recommendation FROM idea_reviews WHERE idea_id = :'p0' AND status = 'SUBMITTED' ORDER BY submitted_at DESC LIMIT 1", iid)
    assert rec and rec[0][0] == "NEEDS_REVISION", f"review row: {rec}"


# ---------------------------------------------------------------- J3 committee
def j3(page: Page, j: Journey):
    login(page, "priya.menon@northwind.demo")
    page.goto(f"{BASE}/committee")
    expect(page.get_by_text("IDEA-005").first).to_be_visible()
    j.shot("committee-queue")
    iid = idea_id("IDEA-005")
    page.goto(f"{BASE}/ideas/{iid}")
    page.get_by_role("tab", name="Evaluation").click()
    expect(page.get_by_text(re.compile("Categories changed after this evaluation"))).to_have_count(0)  # D-10
    page.get_by_role("tab", name="Specialists").click()
    expect(page.get_by_text("Compliance Agent").first).to_be_visible()
    j.shot("evaluation-finance-hr")
    page.get_by_role("tab", name="Discussion").click()
    page.get_by_label("Add a comment").fill("Committee note: confirm the consent wording with HR before any mailbox access.")
    page.get_by_label("Reviewers and committee only").check()
    page.get_by_role("button", name=re.compile("^Post")).click()
    expect(page.get_by_text("Committee note: confirm the consent").first).to_be_visible()

    page.get_by_role("button", name="Record decision").first.click()
    dlg = page.get_by_role("dialog")
    expect(dlg.locator("input[type=radio]:checked")).to_have_count(0)  # AC-28.3
    dlg.get_by_text("Approve", exact=True).click()
    dlg.get_by_label("Rationale").fill("Clear finance time saving with a contained pilot; the consent condition addresses the main compliance risk.")
    dlg.get_by_label("Conditions (optional)").fill("Consent and data-minimisation review before pilot")
    owner = dlg.get_by_label("Implementation owner")
    owner.select_option(label=owner.locator("option", has_text="Kiran").first.inner_text())
    j.shot("decision-dialog")
    dlg.get_by_role("button", name="Record decision").click()
    expect(page.get_by_text(re.compile("Approved", re.I)).first).to_be_visible()
    j.shot("approved")
    st = sql("SELECT status FROM ideas WHERE id = :'p0'", iid)[0][0]
    dec = sql("SELECT decision, conditions FROM idea_approvals WHERE idea_id = :'p0' ORDER BY decided_at DESC LIMIT 1", iid)[0]
    assert st == "APPROVED" and dec[0] == "APPROVED" and "Consent" in dec[1], (st, dec)

    page.get_by_role("link", name="Create project").click()
    expect(page.get_by_label("Title")).to_have_value(re.compile("Holiday"))
    page.get_by_role("button", name="Create project").click()
    expect(page).to_have_url(re.compile(r"/implementation/[0-9a-f-]{36}"))
    j.shot("project-created")
    assert sql("SELECT status FROM ideas WHERE id = :'p0'", iid)[0][0] == "IN_IMPLEMENTATION"


# ---------------------------------------------------------------- J4 implementation owner
def j4(page: Page, j: Journey):
    login(page, "kiran.rao@northwind.demo")
    expect(page.get_by_text("IDEA-003").first).to_be_visible()
    j.shot("owner-home")
    pid = sql("SELECT p.id FROM implementation_projects p JOIN ideas i ON i.id = p.idea_id WHERE i.reference_code = 'IDEA-003'")[0][0]
    before = sql("SELECT progress_pct FROM implementation_projects WHERE id = :'p0'", pid)[0][0]
    page.goto(f"{BASE}/implementation/{pid}")
    expect(page.get_by_text("Impact: planned and realised", exact=True)).to_be_visible()  # AC-34.3
    expect(page.get_by_text("Demo data").first).to_be_visible()  # AC-34.2
    page.get_by_label("Status of Night teardown job").select_option("DONE")
    page.wait_for_timeout(800)
    after = sql("SELECT progress_pct FROM implementation_projects WHERE id = :'p0'", pid)[0][0]
    assert float(after) > float(before), f"progress {before} -> {after}"
    j.shot("milestone-done")

    page.get_by_role("button", name="Post update").click()
    dlg = page.get_by_role("dialog")
    dlg.get_by_role("textbox").first.fill("Night teardown is live in staging; idle containers now stop at 22:00.")
    dlg.get_by_role("button", name=re.compile("Post")).click()
    expect(page.get_by_text("Night teardown is live").first).to_be_visible()

    page.get_by_role("button", name="Record measurement").first.click()
    dlg = page.get_by_role("dialog")
    dlg.get_by_label(re.compile(r"^Value")).fill("71000")
    dlg.get_by_label("Notes").fill("December bill after teardown (test entry).")
    dlg.get_by_role("button", name=re.compile("Record|Save")).click()
    page.wait_for_timeout(800)
    j.shot("measurement-recorded")
    rows = sql("SELECT is_demo_data FROM impact_measurements WHERE notes LIKE 'December bill%'")
    assert rows == [["f"]], f"new measurement row: {rows}"


def sql_write(q: str, *args):
    """Test-fixture change made outside the UI (documented in the E2E report)."""
    sql(q, *args)


# ---------------------------------------------------------------- J5 administrator
def j5(page: Page, j: Journey):
    login(page, "admin@northwind.demo")
    page.goto(f"{BASE}/admin/users")
    row = page.get_by_role("row").filter(has_text="Rahul Joshi")
    row.get_by_role("button", name="Roles").click()
    dlg = page.get_by_role("dialog")
    dlg.get_by_label("Reviewer").check()
    j.shot("roles-dialog")
    dlg.get_by_role("button", name="Save roles").click()
    expect(page.get_by_role("dialog")).to_have_count(0)
    roles = sql("SELECT string_agg(r.code, ',' ORDER BY r.code) FROM user_roles ur JOIN roles r ON r.id = ur.role_id JOIN users u ON u.id = ur.user_id WHERE u.email = 'rahul.joshi@northwind.demo'")[0][0]
    assert "REVIEWER" in roles, roles
    page.get_by_role("tab", name="Role permissions").click()
    j.shot("role-matrix")

    page.goto(f"{BASE}/admin/ai")
    expect(page.get_by_text("Active specialists").first).to_be_visible()
    j.shot("ai-health")

    # Fixture: a second scripted model. The test-only provider is (correctly) not offered in the
    # add-model dialog, so it is inserted directly; real providers and models are covered by API tests.
    sql_write("""INSERT INTO ai_models (provider_id, model_key, display_name, capabilities)
                 SELECT provider_id, 'fake-model-b', 'Scripted model B (test)', capabilities FROM ai_models WHERE model_key = 'fake-model'""")
    page.goto(f"{BASE}/admin/ai/models")
    expect(page.get_by_text("Scripted model B (test)").first).to_be_visible()
    j.shot("models")

    aid = sql("SELECT id FROM ai_agents WHERE slug = 'security-agent'")[0][0]
    page.goto(f"{BASE}/admin/ai/agents/{aid}")
    page.get_by_role("button", name="Create draft").click()
    fb = page.get_by_label("Fallback model")
    expect(fb).to_be_enabled()
    fb.select_option(label="Scripted model B (test)")
    page.get_by_role("button", name="Save draft").click()
    page.wait_for_timeout(800)
    page.get_by_role("tab", name="Test").click()
    inp = page.get_by_label("Input")
    inp.select_option(label=inp.locator("option", has_text="IDEA-007").first.inner_text())
    page.get_by_role("button", name="Run test").click()
    expect(page.get_by_text(re.compile("SUCCEEDED|Passed|succeeded", re.I)).first).to_be_visible()
    j.shot("draft-tested")
    page.get_by_role("button", name=re.compile(r"^Publish v")).click()
    dlg = page.get_by_role("dialog")
    dlg.get_by_label("Change note").fill("Add a fallback model so a provider outage does not fail security reviews.")
    dlg.get_by_role("button", name="Publish version").click()
    expect(page.get_by_role("dialog")).to_have_count(0)
    v = sql("SELECT v.version_number, v.status, array_length(v.fallback_model_ids, 1) FROM ai_agents a JOIN ai_agent_versions v ON v.id = a.current_version_id WHERE a.slug = 'security-agent'")[0]
    assert v[0] == "2" and v[2] == "1", f"security agent current version: {v}"
    j.shot("published")

    page.goto(f"{BASE}/admin/ai/categories")
    page.get_by_role("tab", name="Coverage matrix").click()
    j.shot("coverage-matrix")
    page.goto(f"{BASE}/analytics")
    expect(page.locator(".recharts-wrapper").first).to_be_visible()
    j.shot("analytics")


# ---------------------------------------------------------------- J6 multi-agent transparency
def j6(page: Page, j: Journey):
    # Fixture: publish a Security agent version whose only model sits behind an unreachable endpoint
    # (OpenAI-compatible provider on a closed local port), so that specialist fails at call time on the
    # next run. Published versions are immutable, so a new version is inserted.
    sql_write("""INSERT INTO ai_providers (key, display_name, adapter_type, base_url, credential_source, credential_env_var)
                 VALUES ('offline-endpoint', 'Offline endpoint (test)', 'OPENAI_COMPATIBLE', 'http://127.0.0.1:9/v1', 'ENV', 'E2E_OFFLINE_KEY');
      INSERT INTO ai_models (provider_id, model_key, display_name, capabilities)
                 SELECT (SELECT id FROM ai_providers WHERE key = 'offline-endpoint'), 'fake-offline', 'Offline model (test)', capabilities FROM ai_models WHERE model_key = 'fake-model';
      WITH cur AS (SELECT v.* FROM ai_agents a JOIN ai_agent_versions v ON v.id = a.current_version_id WHERE a.slug = 'security-agent'),
           nv AS (INSERT INTO ai_agent_versions (agent_id, version_number, status, responsibilities, system_instructions, context_sources, output_schema_key,
                    custom_findings_fields, primary_model_id, fallback_model_ids, model_params, timeout_ms, max_retries, change_note, config_hash, created_by, published_by, published_at)
                  SELECT agent_id, (SELECT max(version_number) + 1 FROM ai_agent_versions WHERE agent_id = cur.agent_id), 'PUBLISHED', responsibilities, system_instructions,
                    context_sources, output_schema_key, custom_findings_fields, (SELECT id FROM ai_models WHERE model_key = 'fake-offline'), '{}', model_params, timeout_ms,
                    0, 'E2E fixture: single model that will be taken offline', config_hash || '-e2e', created_by, published_by, now() FROM cur RETURNING id, agent_id),
           cr AS (INSERT INTO ai_agent_evaluation_criteria (agent_version_id, criterion_code, role)
                  SELECT nv.id, c.criterion_code, c.role FROM nv, cur JOIN ai_agent_evaluation_criteria c ON c.agent_version_id = cur.id)
      UPDATE ai_agents a SET current_version_id = nv.id FROM nv WHERE a.id = nv.agent_id;""")
    login(page, "priya.menon@northwind.demo")
    iid = idea_id("IDEA-001")
    page.goto(f"{BASE}/ideas/{iid}")
    page.get_by_role("tab", name="Evaluation").click()
    page.get_by_role("tab", name="Transparency").click()
    expect(page.get_by_text(re.compile("capacity limit", re.I)).first).to_be_visible()
    j.shot("transparency-plan")

    page.get_by_role("button", name="Re-run evaluation").click()
    dlg = page.get_by_role("dialog")
    dlg.get_by_label("Reason").select_option(label="Suspected AI error")
    dlg.get_by_label("Explain the re-run").fill("Checking that a failed specialist is reported and can be retried.")
    dlg.get_by_role("button", name="Start evaluation").click()
    for _ in range(60):
        rs = sql("SELECT report_status FROM idea_evaluations WHERE idea_id = :'p0' AND is_current", iid)
        if rs and rs[0][0] == "PARTIAL":
            break
        time.sleep(1)
    assert rs and rs[0][0] == "PARTIAL", f"report status {rs}"
    page.reload()
    page.get_by_role("tab", name="Evaluation").click()
    expect(page.get_by_text(re.compile("Partial evaluation")).first).to_be_visible()
    j.shot("partial-banner")

    # Provider recovers (simulated: the model is served by the scripted provider), then retry from the UI.
    sql_write("UPDATE ai_models SET provider_id = (SELECT provider_id FROM ai_models WHERE model_key = 'fake-model') WHERE model_key = 'fake-offline'")
    page.get_by_role("button", name="Retry Security Agent").first.click()
    for _ in range(60):
        rs = sql("SELECT report_status, aggregation_sequence FROM idea_evaluations WHERE idea_id = :'p0' AND is_current", iid)
        if rs and rs[0][0] == "COMPLETE":
            break
        time.sleep(1)
    assert rs and rs[0][0] == "COMPLETE" and int(rs[0][1]) >= 2, f"after retry {rs}"
    page.reload()
    page.get_by_role("tab", name="Evaluation").click()
    page.get_by_role("tab", name="Transparency").click()
    j.shot("retried-complete")
    n = sql("SELECT count(*) FROM idea_evaluations WHERE idea_id = :'p0'", iid)[0][0]
    assert int(n) >= 3, f"history keeps earlier reports: {n}"
    # AC-25.3: the owner (no technical permission) sees the run and its reason
    page.context.clear_cookies()
    page.evaluate("localStorage.clear(); sessionStorage.clear()")
    login(page, "asha.verma@northwind.demo")
    page.goto(f"{BASE}/ideas/{iid}")
    page.get_by_role("tab", name="History").click()
    expect(page.get_by_text("Checking that a failed specialist is reported").first).to_be_visible()
    j.shot("owner-sees-rerun-reason")


# ---------------------------------------------------------------- J7 no AI provider (AC-50.1)
def j7(page: Page, j: Journey):
    """Stack started with LLM_PROVIDER=none: the journey continues and every fallback is labelled."""
    login(page, "neha.iyer@northwind.demo")
    iid = idea_id("IDEA-004")
    page.goto(f"{BASE}/ideas/{iid}")
    page.get_by_role("button", name="Submit idea").click()
    for _ in range(60):
        st = sql("SELECT status FROM ideas WHERE id = :'p0'", iid)[0][0]
        if st == "AI_EVALUATED":
            break
        time.sleep(1)
    assert st == "AI_EVALUATED", f"status {st}"
    page.reload()
    page.get_by_role("tab", name="Evaluation").click()
    expect(page.get_by_text("Heuristic estimate").first).to_be_visible()
    j.shot("heuristic-report")
    rs, method = sql("SELECT report_status, method FROM idea_evaluations WHERE idea_id = :'p0' AND is_current", iid)[0]
    cls = sql("SELECT DISTINCT method FROM idea_category_assignments WHERE idea_id = :'p0' AND is_active", iid)
    sug = sql("SELECT DISTINCT method FROM idea_suggestions WHERE idea_id = :'p0'", iid)
    assert rs == "HEURISTIC" and cls == [["SIGNALS_ONLY"]], (rs, method, cls)
    assert all(m[0] != "LLM" for m in sug), sug
    page.get_by_role("tab", name="Suggestions").click()
    j.shot("template-suggestions")

    # AC-50.2: review and decision work with AI disabled
    page.get_by_role("button", name="Send to review").click()
    expect(page.get_by_text(re.compile("Under review", re.I)).first).to_be_visible()
    reviewer = sql("SELECT u.email FROM idea_reviews r JOIN users u ON u.id = r.reviewer_id WHERE r.idea_id = :'p0' AND r.status = 'ASSIGNED'", iid)[0][0]
    page.context.clear_cookies(); page.evaluate("localStorage.clear(); sessionStorage.clear()")
    login(page, reviewer)
    page.goto(f"{BASE}/ideas/{iid}")
    page.get_by_role("tab", name="Reviews").click()
    page.get_by_text("Approve", exact=True).first.click()
    page.get_by_label("Feedback for the owner").fill("Clear scope and a sensible on-premises option; approve for a two-team pilot.")
    page.get_by_role("button", name="Submit review").click()
    for _ in range(20):
        if sql("SELECT status FROM ideas WHERE id = :'p0'", iid)[0][0] == "COMMITTEE_REVIEW":
            break
        time.sleep(0.5)
    page.context.clear_cookies(); page.evaluate("localStorage.clear(); sessionStorage.clear()")
    login(page, "priya.menon@northwind.demo")
    page.goto(f"{BASE}/ideas/{iid}")
    page.get_by_role("button", name="Record decision").first.click()
    dlg = page.get_by_role("dialog")
    dlg.get_by_text("Approve", exact=True).click()
    dlg.get_by_label("Rationale").fill("Approved on the reviewer's assessment; the heuristic estimate was treated as context only.")
    dlg.get_by_role("button", name="Record decision").click()
    expect(page.get_by_text(re.compile("Approved", re.I)).first).to_be_visible()
    j.shot("approved-without-ai")
    assert sql("SELECT status FROM ideas WHERE id = :'p0'", iid)[0][0] == "APPROVED"


JOURNEYS = {"J1": j1, "J2": j2, "J3": j3, "J4": j4, "J5": j5, "J6": j6, "J7": j7}


def main():
    wanted = sys.argv[1:] or list(JOURNEYS)
    results = {}
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path="/usr/bin/google-chrome", headless=True)
        for name in wanted:
            ctx = browser.new_context(viewport={"width": 1440, "height": 900})
            page = ctx.new_page()
            j = Journey(name, page)
            t0 = time.time()
            try:
                JOURNEYS[name](page, j)
                status = "PASS" if not j.problems else "FAIL"
            except Exception as e:  # noqa: BLE001 - report every failure with a screenshot
                j.problems.append(f"{type(e).__name__}: {str(e)[:500]}")
                j.shot("failure")
                traceback.print_exc()
                status = "FAIL"
            results[name] = {"status": status, "seconds": round(time.time() - t0, 1), "steps": j.step_no, "problems": j.problems, "client_errors": j.client_errors}
            print(name, status, json.dumps(results[name]))
            ctx.close()
        browser.close()
    path = f"{OUT}/results.json"
    merged = json.load(open(path)) if os.path.exists(path) else {}
    merged.update({k: {**v, "stack": os.environ.get("E2E_STACK", "scripted-provider")} for k, v in results.items()})
    with open(path, "w") as f:
        json.dump(dict(sorted(merged.items())), f, indent=2)
    sys.exit(0 if all(r["status"] == "PASS" for r in results.values()) else 1)


if __name__ == "__main__":
    main()
