# IdeaLoop AI — Project Status

Last updated: 2026-12-09 (all five phases approved)

| Phase | Status | Approval |
|---|---|---|
| 1. Architecture | ✅ Complete (revised for multi-agent / multi-model evaluation; small Phase 2 updates listed below) | ✅ Approved 2026-12-08 |
| 2. Information Gathering | ✅ Complete | ✅ Approved 2026-12-08 (incl. ADR-030) |
| 3. Design | ✅ Complete | ✅ Approved 2026-12-08 |
| 4. Development | ✅ Complete (Docker images written but not built here) | ✅ Approved 2026-12-09 |
| 5. Testing | ✅ Complete (real-model and Docker checks outstanding) | ✅ Approved 2026-12-09 |

## Phase 5 — Testing

### Completed
| Area | Result | Report (`docs/05-testing/`) |
|---|---|---|
| Unit and API integration | 204 backend tests in 11 suites, all passing (113 at end of Phase 4); 8 frontend tests; type checks, lint and build clean | `integration-test-report.md` |
| Acceptance criteria | 98 of 101 with automated evidence; 3 need a real model | `acceptance-traceability.md` |
| AI test set | Golden agent selection 8/8 at engine level; signals-only routing invariants; real-embedding duplicate expectations met on all 28 pairs; paraphrases; gateway retries, fallback, circuit breaker, concurrency, deadline, partial retry; evidence grounding; injection framing | `ai-test-report.md` |
| Security | 147 routes inventoried from metadata; 401/403 sweeps; role matrix (570 calls); IDOR; token tampering; refresh reuse; credential leak scan; input handling; lockout and rate limit | `security-test-report.md` |
| End to end | Journeys J1–J7 pass in Chrome on a fresh stack (J7 with no AI provider) | `e2e-test-report.md` |
| Accessibility and performance | 0 axe WCAG 2.1 AA violations on 13 screens, keyboard checks pass, no overflow at 390 px; API p97.5 ≤ 37 ms (target p95 < 300 ms); pipeline overhead p95 512 ms | `accessibility-performance-report.md` |
| Plan and defects | Test plan; defect log D-01…D-15, observations O-01…O-10 | `test-plan.md`, `defect-log.md` |

### Files
`docs/05-testing/` (7 reports, `evidence/`), `backend/test/{acceptance,ai-quality,security,demo-off}.int-spec.ts`, `backend/scripts/routing-probe.mjs`, `e2e/` (journeys, accessibility, load test, stack reset), `scripts/analysis/ac_trace.py`, `frontend/.eslintrc.cjs`.

### Decisions
- The scripted classifier is a regex stand-in, so routing is tested through the real signals-only fallback plus exact golden parity at engine level, rather than against the stand-in.
- D-05 (signals-only classification accuracy) is deferred, not tuned: tuning keywords to eight samples would only fit the test data.
- Real-embedding checks run through the compiled app because the ESM model library cannot load inside Jest.
- Status codes for AC-28.2 and AC-31.2 follow the api-design error catalogue (422); the criterion text should be updated.

### Defects fixed in this phase
D-01 apply-suggestions did not version or re-run · D-02 required review and agent fields optional · D-03 compare route shadowed · D-04 unattributed suggestions · D-06 technical fields shown to employees · D-07 malformed encryption key ignored silently · D-08 swallowed criteria error and needless 403 · D-09 categories endpoint hid errors · D-10 false "categories changed" banner on seeded ideas · D-11 skip link · D-12 dismissed suggestions not hidden · D-13 queue lacked report status · D-14 owners could not see re-run reasons · D-15 frontend lint not configured.

### Issues and limitations
- **No real language model was called** (no key). Outstanding: AC-10.5, AC-19.2, AC-R.1, the model parts of AC-12.2, AC-15.1, AC-19.1, AC-R.2 and AC-C.1, and the 45 s pipeline target.
- **Docker images not built** (no daemon); all runs used the compiled API and built frontend.
- Signals-only classification matches the golden primary category for 5 of 8 samples (D-05, open).
- Not done: screen-reader session, browsers other than Chrome, dependency audit triage, external penetration test.

### Pending items
- Real-model run: set a provider key, `npm run seed`, `scripts/routing-probe.mjs`, compare with sample-data-analysis §2 and §5.
- Docker build and smoke test.
- Update the text of AC-28.2 and AC-31.2.

## Phase 4 — Development

### Completed
| Area | State | Tests |
|---|---|---|
| Database: TypeORM migrations 0001–0004 (schema, calibration, `HEALTH_CHECK` usage purpose, demo flags) | ✅ | via all integration suites |
| Auth (JWT + rotating refresh cookie, lockout), users, roles, departments | ✅ | 15 (auth-ideas) |
| Ideas: drafts, versions, submit, workflow T1–T17, visibility policy, links, merge | ✅ | auth-ideas, workflow |
| AI pipeline: classification, agent selection, multi-agent execution, aggregation, synthesis, heuristic fallback, duplicates, suggestions, re-runs | ✅ | 19 integration + 16 unit |
| AI administration: agents (versions, test, publish, lifecycle), providers (encrypted credentials), models, categories, criteria, themes, settings, audit log, health, usage, dashboard | ✅ | 26 |
| Reviews, committee decisions, comments, implementation, impact, notifications, analytics, CSV export, reminders | ✅ | 27 + 5 unit |
| Demo seed through the real services and pipeline | ✅ | 5 |
| Frontend: all role homes, idea pages (Loop rail, evaluation, live run, similar, suggestions, discussion, reviews, history), review and committee queues, projects, analytics, admin and AI admin | ✅ | 8 component tests; type check and build clean; browser check as five roles |
| Docker Compose, Dockerfiles, nginx, `.env.example`, README, development notes | ✅ (images not built: no Docker daemon here) | compose config validated |
| **Backend total** | | **113 passing** |

### Files
`backend/` (API, migrations, seed, tests), `frontend/` (web app), `docker-compose.yml`, `.env.example`, `README.md`, `docs/04-development/development-notes.md`, `docs/04-development/embedding-calibration.md`, ADR-031 and ADR-032 in `docs/01-architecture/architecture-decisions.md`.

### Decisions
- **ADR-031** TypeORM with a hand-written SQL migration instead of Prisma.
- **ADR-032** Validated two-colour chart palette (the Phase 3 palette failed the colour check).
- Scripted test provider works only in tests; health checks are logged calls; agent tests are tied to the configuration hash; seeded human content is flagged as demo data.
- Deviations from the specs are listed in development-notes §3 (slugs on run endpoints, reopen and cancel endpoints, evaluator-only agent tests, IDEA-008 revision count, a few screens and UI fields left API-only).

### Issues and limitations
- No real AI model has been called (no key in this environment). The adapters are covered only through the gateway with the scripted provider.
- Docker images are unverified; local runs and the compiled migrate/seed path are verified.
- Not built: `--reuse-ai-results`, evaluation-compare page (S-14a), provider detail page (S-34), profile and own-password change (S-38), manual re-run mode and department-prior / custom-field editing in the UI.
- Email is simulated (log line); reminders are in-process cron jobs (single instance).

### Next phase prerequisites (Phase 5 — Testing)
- An API key for one provider to run the pipeline against a real model at least once.
- A machine with Docker to build and smoke-test the images.
- Phase 5 scope: end-to-end browser tests of the user journeys, acceptance criteria walk-through, paraphrase checks for the lexical glossary (ADR-030), accessibility audit, load check on the live agent run.

## Phase 3 — Design

### Deliverables (`docs/03-design/`)

| File | Contents |
|---|---|
| `design-system.md` | Direction and principles ("AI advises, people decide" made visible: marigold = AI, pine = human action), palette with computed WCAG contrast, Public Sans type scale, spacing/grid, radius/elevation, status colours with glyphs, chart palette, motion, voice and copy rules, Tailwind tokens |
| `ui-component-specification.md` | ~90 components: primitives, app shell, idea components (LoopRail signature), AI evaluation components (ScoreWithRange, ReportStatusBanner, ConflictCallout, AgentRunProgress, AgentSelectionDialog…), duplicates, suggestions, review/decision, implementation/impact, dashboards, AI administration |
| `screen-inventory.md` | 40 screens + sub-screens with route, roles, content, stories and mockup status; required states for every data screen |
| `navigation-flow.md` | App layout, sidebar by role, route map, click budgets, deep links, role-based visibility rules, responsive navigation |
| `user-journeys.md` | Journeys J1–J6 (employee, reviewer, committee, owner, admin, transparency) and the 8-minute golden-path demo script |
| `agent-management-wireframes.md` | Wireframes W-1…W-4: agent dashboard, agent configuration (versions, test, executions), category configuration with coverage matrix, live run, evaluation tab, partial result, agent selection dialog |
| `model-management-wireframes.md` | Wireframes W-5…W-9: models and providers, model detail, provider credentials, model chain editor, AI usage and cost |
| `design-review.md` | §3.5 checklist: requirement → UI coverage (all mandatory covered), navigation validation, role visibility matrix, consistency, gaps found and resolved, accessibility |
| `mockups/` | Source of the 14 Design-canvas artboards |

**Mockups:** Design canvas "IdeaLoop AI — screen mockups" — https://claude.ai/artifact/1JAF7vXSqPLKG8GWYR982A (private until shared). 14 artboards: employee flow (evaluation, live agent run, create idea, dashboard), duplicates and compare, review, committee decision, agent selection, implementation project, analytics, agent dashboard, agent configuration, models, categories. Values are illustrative.

### Validation performed

- Every mandatory requirement maps to at least one screen (design-review §1); every user story maps to a screen.
- All screen and story references across the design docs resolve.
- Contrast computed for every text/background pair; two status colours darkened to pass AA.
- Mockup markup checked (balanced tags, escaping, no unresolved template holes); canvas frames checked for overlaps.
- Mermaid diagram parses with Mermaid 11.

### Important decisions

1. Visual language: cool canvas, ink sidebar, pine for human actions, marigold reserved for AI content; one typeface (Public Sans) with tabular figures.
2. LoopRail as the single signature element on every idea page.
3. Incomplete AI states get their own treatment (dashed outlines, status banners); a PARTIAL report can never look complete.
4. Decision forms never pre-select an option; AI advisory tallies are hidden from idea owners and shown to the committee "for context only".
5. Reviewer sees AI criterion ratings only after setting their own (avoids anchoring).
6. Admin model changes deliberately take more clicks (draft → test → publish) to keep evaluations reproducible.

### Issues identified

- Login, role homes for reviewer/committee/owner/admin, lists and admin CRUD screens are specified but not mocked up (they reuse mocked patterns).
- Mockups are static comps, not a clickable prototype; the live interactions (agent run, dialogs) are specified in the component spec.

### Next phase prerequisites (Phase 4 — Development)

- Approval of Phase 3.
- Run the real-embedding calibration at the start of Phase 4 (sample-data-analysis §4.4).
- LLM API key available for seeding (optional; heuristic fallback otherwise).

## Phase 2 — Information Gathering

### Deliverables (`docs/02-information-gathering/`)

| File | Contents |
|---|---|
| `requirements-document.md` | Authoritative refined requirements (Phase 1 IDs kept), 5-capability anchor, new FR-30…FR-32 and AI-11/AI-12, traceability to rules, stories and acceptance criteria, changes made to Phase 1 docs |
| `user-roles-and-permissions.md` | 5 roles, permission matrix, visibility policy, AI-output visibility per role, role rules RL-01…RL-06, demo accounts |
| `business-rules.md` | 94 rules (BR-…) covering submission, scoring, classification, selection, execution, incomplete evaluations, re-runs, duplicates, suggestions, review, revisions, decisions, implementation, impact, visibility, AI admin |
| `idea-lifecycle.md` | Business view of the state machine, actions by status and role, revision cycle, evaluation-run, review and project lifecycles, timers; new transition T17 |
| `sample-data-analysis.md` | 8 ideas restored verbatim and analysed; 001/002/003 overlap analysis; duplicate calibration (lexical, measured); expected routing (simulated); seed strategy with fictional users and lifecycle placement |
| `user-stories.md` | 50 stories in 11 epics; golden-path demo map |
| `acceptance-criteria.md` | 101 testable criteria with test level; final acceptance FA-1…FA-5 + FA-G |
| `agent-specification.md` | 19 evaluator + 4 system agents: criteria (PRIMARY/SUPPORTING), priorities, context, instruction drafts, custom fields; generated from the seed spec |
| `category-mapping.md` | 8 categories with descriptions, keywords, priors, mandatory criteria; mapping matrix; coverage matrix; classification rules CL-01…CL-08 |
| `model-configuration-requirements.md` | Model tiers, fallback chains, capabilities per use, parameters, rate limits, pricing and credential rules MC-01…MC-08 |
| `evaluation-criteria.md` | Six criteria with full 1–5 rubrics, weights, aggregation parameters, worked aggregation example |
| `seed-spec/ai-config.json` | Machine-readable agents, criteria and categories for Phase 4 seeding |
| `seed-spec/lexical-glossary.json` | 41 synonym groups for the lexical duplicate fallback (ADR-030) |

Analysis scripts used for validation: `scripts/analysis/` (similarity matrix, glossary measurement, selection simulation, aggregation example, doc generators).

### Validation performed

- **Routing simulation**: the Phase 1 selection algorithm run on the Phase 2 configuration for all 8 sample ideas — all six criteria covered for every idea; at most 6 agents; Security de-duplicated across up to 3 categories (IDEA-007); IDEA-006 runs no technical agent; every category's mandatory criteria covered by its MANDATORY agents.
- **Aggregation example** computed by script (IDEA-004, illustrative ratings): overall 71.5, range 65–80, Feasibility conflict flagged.
- **Duplicate calibration (lexical path)**: plain TF-IDF fails to link 001/002/003 (0.03–0.08); with the seeded glossary, cluster 0.30–0.48 vs. all other pairs ≤ 0.11.
- **Cross-document check**: every BR/US/AC reference resolves; every story has acceptance criteria; every agent slug, permission code and settings key used in Phase 2 exists in Phase 1 or the seed spec.
- **Mermaid**: all 25 diagrams (Phase 1 + 2) parse with Mermaid 11.

### Changes made to Phase 1 documents

| File | Change |
|---|---|
| `database-design.md` | `duplicate.related_threshold` 0.60 → 0.45 (provisional); new `duplicate.lexical_related_threshold` 0.20; criteria code list fixed to 6 codes |
| `ai-architecture.md` | Thresholds and glossary-based lexical fallback |
| `ai-orchestration-architecture.md` | §8 marked superseded by the Phase 2 routing |
| `system-workflow.md` | T17: IN_IMPLEMENTATION → APPROVED when a project is cancelled |
| `architecture-decisions.md` | ADR-030 (proposed): glossary-normalised lexical fallback |
| `architecture-overview.md` | FR-30, FR-31, FR-32, AI-11, AI-12 |

### Important decisions (Phase 2)

1. QA is MANDATORY for Development, FinOps for Infrastructure, Compliance for HR, Cost Optimization for Administration (deviations from the request's table, with reasons in category-mapping §2.1).
2. `business-impact-agent` is the single baseline agent; Solution Architect and Risk are coverage agents.
3. Embedding related threshold lowered to 0.45; lexical fallback gets a glossary and its own threshold (ADR-030).
4. Each sample idea is seeded at a different lifecycle stage; IDEA-004 is a draft for the live multi-agent demo; seeded AI results come only from running the pipeline.
5. Model pricing is not seeded (admin enters it); model ids are never hard-coded (tiers + env bootstrap).
6. Employees do not see the agents' advisory tally (rationale over verdict).

### Issues identified

- **Embedding calibration not done with real embeddings**: the MiniLM model could not be downloaded in this workspace. Thresholds are provisional; procedure in sample-data-analysis §4.4, to run at the start of Phase 4.
- The glossary was drafted against the sample ideas, so its measured margin is optimistic (paraphrase tests planned for Phase 5).
- Expected score bands are analyst judgements, used as test targets with ± 1 tolerance, not ground truth.
- At the default limit of 6 agents, Cloud Architect and Performance are trimmed for several samples; admins can raise the limit (cost/latency trade-off).
- An idea matching Development + Infrastructure + Database needs 7 protected agents and exceeds the default limit (flagged by design).

### Pending items

- Approval of ADR-030 (and ADRs 001–029 move to Accepted with Phase 1 approval).
- Real-embedding calibration (Phase 4 start).
- Phase 3 deliverables per the roadmap.

### Next phase prerequisites (Phase 3 — Design)

- Approval of Phase 2.
- Inputs ready: screen requirements (requirements-document §4–5), roles and AI-output visibility (user-roles §4), golden-path story map (user-stories), lifecycle labels (idea-lifecycle §2).

## Phase 1 — Architecture

Deliverables in `docs/01-architecture/` (11 files): architecture overview, technical stack, database design (46 tables), API design (~140 endpoints), AI architecture, AI orchestration architecture, agent and model management, system workflow, architecture decisions (ADR-001…030), implementation roadmap. Decisions 1–7 of 2026-12-08 recorded (architecture-overview §10).

### Change log

**2026-12-09 — Phase 5 approved.**
**2026-12-09 — Phase 4 approved; Phase 5 deliverables** (see above).

**2026-12-08 — Phase 3 deliverables** (see above).
**2026-12-08 — Phase 2 approved; Phase 2 deliverables.**
**2026-12-08 — Phase 1 approved; open decisions resolved; multi-agent / multi-model enhancement integrated.**
**2026-12-08 — Initial Phase 1 deliverables.**
