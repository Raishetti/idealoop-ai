# Design Review

Phase 3 — Design · 2026-12-08
Performs the brief's §3.5 checklist before development: review all screens, validate navigation, check role-based visibility, ensure consistency, identify missing screens, and verify that every mandatory requirement has a UI.

Mockups: Design canvas **IdeaLoop AI — screen mockups** (14 artboards). Specs: [screen-inventory.md](screen-inventory.md), [navigation-flow.md](navigation-flow.md), [ui-component-specification.md](ui-component-specification.md).

## 1. Mandatory requirement → UI coverage

Every mandatory requirement (requirements-document §4–6) mapped to the screen(s) where a user meets it.

| Requirement | Screens | Covered |
|---|---|---|
| FR-01 Create, draft, edit, submit | S-10, S-11 | ✓ |
| FR-02/03 Criteria scores with rationale | S-14 (Criteria, calculation table) | ✓ |
| FR-04 Strengths, concerns, risks | S-14 (Consolidated, risk register), AgentResultDrawer | ✓ |
| FR-05 Similar ideas before and after submission | S-10 (SimilarIdeasHint), S-15 | ✓ |
| FR-06 Overlap explanation with score | S-15, S-15a | ✓ |
| FR-07 Link and merge | S-15 (Link, Dismiss), S-15a, MergeDialog | ✓ |
| FR-08 Improvement suggestions | S-16, S-13 decision column | ✓ |
| FR-10 Threaded discussion, mentions | S-13 Discussion tab, S-18 | ✓ |
| FR-11 Structured review and recommendation | S-17, S-18 | ✓ |
| FR-12 Committee decision with rationale | S-19, S-20 | ✓ |
| FR-13 Status transitions with history | LoopRail (all idea screens), History tab | ✓ |
| FR-14 Project, owner, milestones, updates | S-21, S-22, S-23 | ✓ |
| FR-15 Planned vs. realised impact | S-23 MetricCards, S-24 | ✓ |
| FR-16 Impact dashboard | S-24 | ✓ |
| FR-17 Login, logout, password reset | S-01, S-02, S-03, ProfileMenu | ✓ |
| FR-18/19 Roles; users, roles, departments | Sidebar by role, S-25, S-26, S-27 | ✓ |
| FR-30 Employee dashboard | S-04 | ✓ |
| AI-08/AI-11 Fallback visible | ReportStatusBanner (heuristic), "lower-confidence" relationship badge | ✓ |
| MA-01/07 Categories and mappings | S-35 | ✓ |
| MA-02/03 Classification shown and correctable | S-12, S-14 CategoryChips, CategoryCorrectionDialog | ✓ |
| MA-04/06/15/18 Agent registry, versions, test | S-32 (Configuration, Versions, Test, Executions) | ✓ |
| MA-05/06 Models, providers, credentials, compatibility | S-33, S-34, ModelChainEditor | ✓ |
| MA-08/09 Selection modes and plan preview | S-14b, RerunDialog | ✓ |
| MA-10 Concurrent execution visible | S-12 AgentRunProgress | ✓ |
| MA-11 Partial results and retry | ReportStatusBanner, AgentProgressRow (failed + Retry), W-4c | ✓ |
| MA-12/13 Consolidated report and calculation | S-14 | ✓ |
| MA-14 Transparency vs. employee view | S-14 Transparency tab (R/C/A only) | ✓ |
| MA-16 Usage, cost, latency, failure | S-30, S-33, S-36 | ✓ |
| MA-17 Four admin screens | S-30, S-32, S-33, S-35 | ✓ |
| MA-19 Agents only advise | AI mark everywhere; DecisionForm with no pre-selection; "for context only" | ✓ |

Result: **all mandatory requirements have a UI.** Should-priority items also covered: FR-09 (S-16 apply), FR-20 (S-28), FR-21 (S-37), FR-22 (S-17), FR-23 (S-14a), FR-24 (S-15a), FR-25 (S-09), FR-26 (ClarityCallout), FR-31 (S-23 cancel project).

## 2. Navigation validation

| Check | Result |
|---|---|
| Every screen reachable from the sidebar or a parent screen | ✓ Route map in navigation-flow §3; S-14a/b and S-20 reached from S-14/S-13 |
| Every notification deep-links to its target | ✓ All 15 notification types link to their entity's page, opened at the relevant tab or anchor (rule added to navigation-flow §5 during this review) |
| Click budgets for the core tasks | ✓ navigation-flow §4; the agent model change is deliberately longer (test + version) |
| Back button and shareable URLs | ✓ tabs and filters are URL state |
| Golden-path demo flows without dead ends | ✓ user-journeys golden path walked screen by screen against the mockups |

## 3. Role-based visibility check

| Element | Employee | Reviewer | Committee | Owner | Admin | Matches roles doc §4 |
|---|---|---|---|---|---|---|
| Sidebar sections | Home, ideas | + Review, Analytics | + Committee, Projects | Projects, Analytics | + Admin | ✓ |
| Evaluation score, criteria, specialists | own ideas | assigned | all | project ideas | all | ✓ |
| Transparency tab (models, attempts) | — | ✓ | ✓ | — | ✓ | ✓ |
| Tokens and cost | — | — | — | — | ✓ | ✓ |
| Advisory recommendation tally | — | ✓ | ✓ (decision form, "for context") | — | ✓ | ✓ |
| Re-run, change categories, retry agent | — | assigned only | ✓ | — | ✓ | ✓ |
| Reviews tab on an idea | after decision | ✓ (blind until own review) | ✓ | — | ✓ | ✓ |
| Record decision | — | — | ✓ | — | — (separation of duties) | ✓ |
| AI admin screens | — | read-only agent dashboard subset | read-only subset | — | ✓ | ✓ |
| Restricted previews of invisible similar ideas | ✓ | ✓ | n/a (sees all) | ✓ | n/a | ✓ |

Mockups checked: the employee screens (S-04, S-10, S-12, S-14) show no model names, tokens or costs; the live run shows "retried once" without the model name for employees (W-4a note); the committee decision shows the advisory tally only as context; the review screen hides other reviews until submission.

## 4. Consistency review

| Check | Result / fix |
|---|---|
| One primary button per region | ✓ in all 14 artboards |
| AI content always marked (marigold rule + "AI" tag) and never in pine | ✓; the score-range band uses a pine tint because it is a measurement display, while the panel carries the AI mark |
| Status badges use glyph + text | ✓ |
| Action verbs consistent between button and outcome | ✓ "Send to review", "Submit review", "Record decision", "Link ideas", "Publish v3" |
| Sentence case, no all-caps labels | ✓ |
| Numbers right-aligned, tabular | ✓ tables use tabular figures |
| Dashed outline only for provisional/partial | ✓ (live run score placeholder, partial wireframe) |
| Contrast | ✓ computed, design-system §10; two status colours were darkened during this review (needs revision, approved) to pass AA |

## 5. Missing screens identified and resolved

| Gap found | Resolution |
|---|---|
| No place for an employee to see what happens after submission before submitting | Added "What happens after you submit" panel to S-10 |
| Restricted similar-idea preview had no defined look | Added RestrictedPreview component and shown on S-15 |
| Reviewer needed AI ratings beside their own without anchoring | ReviewForm reveals AI ratings only after the reviewer sets theirs |
| Project cancellation (T17) had no UI | "Cancel project" action on S-23 for the committee (ConfirmDialog with reason) |
| AI usage needed its own view beyond the dashboard | S-36 AI usage and cost |
| Login, role homes (R, C, O, A), lists and admin CRUD not mocked up | Intentionally not mocked; they reuse mocked patterns. Built directly from the spec in Phase 4 |

## 6. Accessibility review

Keyboard paths defined for all overlays and the agent selection dialog; live regions on agent progress and toasts; every chart has a table toggle (mocked as "Table view" links on S-24); icon-only buttons carry labels in the mockups (notifications, move up/down/remove); forms use visible labels. Mobile: read-mostly layouts specified (navigation-flow §8); artboards are fluid and wrap at narrow widths.

## 7. Open items for Phase 4

1. Exact copy for every empty and error state is drafted per component; final strings go into a frontend message file.
2. Charts: library choice (Recharts) is confirmed in Phase 4 against the chart specs here.
3. The mockups use illustrative values; Phase 4 screens show only API data (and "Demo data" badges for seeded values).
