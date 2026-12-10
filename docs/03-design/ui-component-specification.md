# UI Component Specification

Phase 3 — Design · Draft for approval · 2026-12-08
Tokens: [design-system.md](design-system.md). Location in code: `frontend/src/components/ui/` (primitives) and `frontend/src/features/<feature>/components/` (domain components).

Every component lists its props, states and accessibility notes. States that apply to all interactive components (hover, focus-visible, pressed, disabled) follow design-system §5 and §10 and are not repeated.

## 1. Primitives

| Component | Variants / props | States and rules |
|---|---|---|
| **Button** | `variant`: primary (pine), secondary (surface + line-strong border), ghost, danger; `size`: sm 32 px / md 36 px / lg 44 px; `icon`, `loading` | Loading keeps width and shows a spinner + label ("Submitting…"). One primary button per view region. Danger buttons always open a ConfirmDialog. AI-triggering buttons (re-run, retry) are secondary, never primary |
| **IconButton** | `label` (required, used as `aria-label`), `icon` | 32 px hit area minimum (36 px on touch) |
| **TextField / TextArea** | `label`, `helper`, `error`, `maxLength`, `counter` | Label above; helper below; error replaces helper in danger colour with icon; counter shows at 80% of max |
| **Select / Combobox** | single, multi, searchable, async | Keyboard: arrows, type-ahead, Enter, Esc. Multi shows chips |
| **Checkbox / Radio / Switch** | `label`, `description` | Switch only for immediate settings (admin config), never inside forms that need Save |
| **Badge** | `tone`: neutral, info, success, warning, danger, ai; `glyph` | Sentence case, `micro` type |
| **StatusBadge** | `status: IdeaStatus` | Glyph + label from design-system §2.3; tooltip with the status meaning (idea-lifecycle §2) |
| **Avatar** | initials, size 24/32/40 | Name in tooltip; "(inactive)" suffix when deactivated |
| **Panel** | `title`, `actions`, `footer`, `variant`: default / ai / provisional | Border 1 px line, radius 8. `ai` adds the AI mark; `provisional` uses a dashed border |
| **Tabs** | `items` with counts | Roving tabindex; URL-synced (`?tab=evaluation`) |
| **Table** | columns (sortable, align), row selection, pagination, sticky header, row actions menu | Numbers right-aligned with tabular figures; empty, loading (skeleton rows) and error states built in; becomes a stacked list below 768 px |
| **Modal** | `title`, `size` sm 440 / md 640 / lg 880 | Focus trap, Esc closes (except while saving), returns focus |
| **Drawer** | right side, 480 / 720 px | Used for compare, agent detail, notification list on mobile |
| **ConfirmDialog** | `title`, `body`, `confirmLabel`, `tone`, `requireReason` | Confirm button repeats the action verb ("Merge ideas"); with `requireReason` the button stays disabled until the reason meets its minimum length |
| **Toast** | success, info, warning, error; optional action ("Undo", "View") | Bottom-left, 5 s (errors stay until dismissed), max 3 stacked, `aria-live` |
| **Tooltip / Popover** | | Tooltip text only, on hover and focus; popover for interactive content |
| **Skeleton** | line, block, table rows, chart | Shown after 150 ms to avoid flicker |
| **EmptyState** | `icon`, `title`, `body`, `action` | Direct copy that invites the next step |
| **ErrorState** | `title`, `body`, `retry` | Says what failed and what to do; includes request id for support |
| **Breadcrumbs** | from route config | Last item is the page title, not a link |
| **Pagination** | page size 20 / 50 | Shows "1–20 of 57" |
| **DateRangePicker** | presets: last 30 / 90 days, this quarter, custom | Used in dashboard filters |

## 2. App shell

| Component | Spec |
|---|---|
| **Sidebar** | Ink background, white text. Sections by role (navigation-flow §2). Active item: pine-tint pill with pine left bar. Collapses to icons at < 1280 px or on toggle; collapsed state remembered per user |
| **TopBar** | White, 56 px: breadcrumbs (left), global search (centre, `/` shortcut), notifications bell with unread count, profile menu (right) |
| **ProfileMenu** | Name, roles, department; "Switch role" (demo mode only); Profile; Sign out |
| **NotificationPanel** | Popover 400 px wide, grouped Today / Earlier; each item: icon by type, one-line text, time, link; "Mark all as read"; empty state "You're all caught up" |
| **DemoBanner** | Thin marigold-tint strip under the top bar in demo mode: "Demo environment with fictional data" |

## 3. Idea components

| Component | Props | Spec |
|---|---|---|
| **LoopRail** (signature) | `status`, `history`, `revisionCount`, `stageAges` | 8 nodes connected by a 2 px track. Done = solid pine node + pine track; current = 14 px node with ring + label + age; future = outlined grey. Revision shown as a return arc above the track with "Revised n×". Terminal outcomes (rejected, parked, merged, withdrawn) replace the remaining track with their glyph and label. Below 768 px it becomes a vertical list. `aria-label` describes the full journey in one sentence |
| **IdeaHeader** | idea | Reference code, title (`h1`), StatusBadge, department, submitter, submitted date; LoopRail below |
| **DecisionColumn** | `allowedActions` | Right column (4 of 12): "What happens next" text, the primary action for this user, secondary actions, assigned reviewers with due dates, linked ideas. Buttons render only from `allowedActions` |
| **IdeaForm** | mode create / edit | Fields per BR-S01; character counters; category hints (optional chips); inline SimilarIdeasHint; sticky footer with "Save draft" and "Submit idea" |
| **SimilarIdeasHint** | matches | Inline notice under the description: "3 similar ideas exist" with expandable list; restricted previews shown as "A similar idea exists in another team" |
| **VersionTimeline** | versions | Vertical list of versions with change summary and score delta (+6) |
| **IdeaCard** (lists, dashboards) | idea | Code, title, status, score chip, age, next step; whole card is one link |

## 4. AI evaluation components

| Component | Props | Spec |
|---|---|---|
| **AiMark** | `method`, `agentCount` | Marigold rule + "AI" tag + method text. Tooltip: "Generated by AI to help reviewers. People make the decision." |
| **ScoreWithRange** | `score`, `low`, `high`, `confidence`, `provisional` | Score in `score` type; 0–100 bar with range band and point tick; confidence text. Provisional → dashed bar, label "Provisional". `score = null` (INSUFFICIENT) → "Not scored: not enough evidence" |
| **ReportStatusBanner** | `status`, `missingAgents`, `uncoveredCriteria` | COMPLETE: none. PARTIAL: warning banner "Partial evaluation: 1 of 6 specialists failed (Security). Risk level has no specialist view." + "Retry agent" for authorised users. INSUFFICIENT: danger banner, score hidden. HEURISTIC: info banner "AI specialists were unavailable. This is a rule-based estimate." Reduced scope: warning banner listing uncovered criteria |
| **ClarityCallout** | questions | Shown above the score when NEEDS_CLARIFICATION: "Add a few details to get a reliable evaluation", numbered questions (a real sequence), "Edit idea" button |
| **CriterionRow** | criterion, consolidated rating, score, weight, rationale digest, contributors, conflict | Name + weight; 5-segment rating bar (inverted criteria labelled "lower is better"); one-line rationale; expand for contributors table and evidence quotes |
| **CalculationTable** | rows | The aggregation explanation (evaluation-criteria §5 layout); footer with overall and range |
| **ConflictCallout** | criterion, agents, ratings, rationales | Warning-tint panel: two (or more) rationales side by side with ratings; synthesis explanation below |
| **RiskRegister** | risks | Table: risk, domain, severity, likelihood, mitigation, raised by (agent chips) |
| **CategoryChips** | categories with confidence, source | Chip per category; primary marked; MANUAL source shows a person icon; popover with rationale; "Change categories" for `ai:classify` users |
| **SpecialistGrid** | agent results | Cards per agent (the one place where repeated cards fit: the content is genuinely parallel): name, why selected, criteria ratings, top findings, status. Click opens AgentResultDrawer |
| **AgentResultDrawer** | agent result, role | Full findings, risks, recommendations, clarification questions, custom findings; for authorised roles: model, attempts, timings |
| **AgentRunProgress** | run, agents | The live run view: list of AgentProgressRow + overall step indicator (Classify → Select → Specialists → Combine). `aria-live` announcements per completed agent |
| **AgentProgressRow** | agent, status, elapsed, model?, retries | States: waiting (grey), running (animated marigold ring), succeeded (✓ + time), retried (↻ n), failed (✕ + reason + Retry), skipped (capacity limit, muted) |
| **ExecutionTransparency** | plan, attempts | Table of planned and excluded agents with reasons; per attempt: model, start, duration, outcome; timeline view toggle. Hidden for employees |
| **AgentSelectionDialog** | recommended plan, extras, limits | HYBRID/MANUAL: list with checkboxes grouped Mandatory / Default / Suggested extras; protected agents show a lock and require acknowledgement + reason to remove; live coverage check per criterion; cost and time estimate; "Start evaluation" |
| **RerunDialog** | mode, reason codes | Mode (automatic / hybrid / manual), reason code select, written reason (min 20, 40 for Other), remaining re-runs today |
| **CategoryCorrectionDialog** | current, catalogue | Multi-select (max 3), primary radio, reason, option "Re-run evaluation now" |
| **EvaluationCompare** | two evaluations | Side-by-side criterion scores with deltas, version labels |

## 5. Duplicate components

| Component | Spec |
|---|---|
| **SimilarIdeaRow** | Code, title, status, similarity % (bar), relationship badge (Related / Potential duplicate / Possibly related — lower confidence), recommended action, "Compare", "Link", "Dismiss" |
| **OverlapExplanation** | AI panel: overlap summary, shared concepts (chips), differences table across problem, users, mechanism, channel, benefit |
| **CompareView** | Drawer 720 px or full page: two columns aligned by field, differences highlighted with a subtle tint, evaluation summary per idea, overlap panel at the top, actions (Link, Propose merge, Merge for committee) |
| **RestrictedPreview** | Muted row: code, title (if allowed), department, similarity; text "A reviewer will assess the overlap"; "Flag as possibly the same as mine" |
| **MergeDialog** | ConfirmDialog with target selector, reason, preview of what happens ("IDEA-002 will be marked merged; Rohan Mehta will be credited on IDEA-001") |

## 6. Suggestion components

| Component | Spec |
|---|---|
| **SuggestionList** | Grouped by type (problem statement, MVP scope, edge cases, risks, success metrics, clarification questions); each item AI-marked with source agents, priority, Accept / Dismiss; filter "Show dismissed" |
| **ApplySuggestionsPanel** | Shows the field-level diff of accepted suggestions before applying; "Apply and resubmit" creates a new version |

## 7. Review and decision components

| Component | Spec |
|---|---|
| **ReviewQueueTable** | Columns: idea, department, AI score + status, clarity flag, due (overdue in warning), assigned on; filters: due soon, overdue, all |
| **ReviewForm** | Recommendation (radio cards: Approve, Needs revision, Park, Reject — no default), feedback (min 20), revision requests (repeatable, required for Needs revision), optional criterion ratings (1–5 per criterion with the AI rating shown beside after the reviewer sets theirs), committee note. "Submit review" |
| **ReviewSummary** | After blind period: each reviewer's recommendation, feedback, ratings; agreement indicator with AI per criterion |
| **CommentThread** | Comments with one reply level, type tag (question, feedback, decision note, system), reviewers-only lock icon, @mention autocomplete (visible users only), edit within 15 min, Markdown subset |
| **DecisionForm** | Committee only: decision radio (no default), rationale (min 20), conditions (for approve), revisit date (for park, default +90 d), implementation owner (for approve), vote summary (optional). Shows AI advisory distribution in a muted side note labelled "For context only" |

## 8. Implementation and impact components

| Component | Spec |
|---|---|
| **ProjectHeader** | Title, owner, status, health badge, progress ring with %, start/target dates |
| **MilestoneList** | Ordered rows with status select, owner, due date (overdue warning), weight; drag to reorder (keyboard: move up/down buttons) |
| **MilestoneTimeline** | Horizontal Gantt-lite bars by due date with today marker |
| **UpdateFeed** | Append-only timeline: type icon, body, health and progress snapshots |
| **MetricCard** | Name, unit, direction arrow, baseline → planned, realised, attainment % bar, target date; "Demo data" badge when flagged; "Record measurement" |
| **MeasurementDialog** | Date, value, notes, evidence link |
| **PlannedVsRealisedChart** | Grouped bars per metric: planned outline/hatch, realised solid; attainment labels; table toggle |

## 9. Dashboard components

| Component | Spec |
|---|---|
| **StatTile** | Label, value (tabular), comparison with previous period (text, not just colour), link to the filtered list |
| **FilterBar** | Date range, department, category (analytics), reset |
| **TrendChart** | Line chart of submissions per week/month |
| **DistributionChart** | Bars: status distribution, department distribution, score histogram (10-point buckets) |
| **PipelineFunnel** | Count per lifecycle stage with conversion between stages (one horizontal stacked bar per stage) |
| **DemoDataBadge** | Small marigold-tint badge "Demo data" with tooltip "Seeded fictional values for demonstration" |

## 10. AI administration components

| Component | Spec |
|---|---|
| **AgentStatusChip** | Draft / Active / Inactive / Archived with glyph |
| **AgentTable** | Name, kind, status, current version, model, categories, executions (30 d), avg response, failure rate |
| **AgentEditor** | Tabbed form (Identity, Responsibilities & instructions, Criteria, Context & output, Model & execution, Categories); draft banner; "Publish version" requires change note and a passing test |
| **AgentTestPanel** | Sample idea select or free text, version select, "Run test"; results: validated output, validation errors, raw output (collapsible), model, latency, tokens, estimated cost |
| **VersionDiff** | Two-column diff of version fields with changed lines highlighted |
| **ModelChainEditor** | Primary model select + ordered fallback list (max 3, drag/keyboard reorder); compatibility check result per model (pass / fail with reasons) |
| **ProviderCredentialField** | Source select (environment variable / encrypted); env var name input or write-only secret input; shows only "Configured · updated 2 Dec" afterwards; never displays a value |
| **AvailabilityBadge** | Up / Degraded / Down / Unknown + last checked |
| **CoverageMatrix** | Grid categories × criteria; cells show PRIMARY coverers, warning cell when uncovered; categories × agents view with role toggles |
| **UsageChart** | Tokens and estimated cost by day, stacked by model/agent; "Estimated" label on every cost |
