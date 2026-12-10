# Navigation Flow

Phase 3 — Design · Draft for approval · 2026-12-08
Screen IDs: [screen-inventory.md](screen-inventory.md). Permissions: [user-roles-and-permissions.md](../02-information-gathering/user-roles-and-permissions.md).

## 1. App layout

```text
┌──────────────┬──────────────────────────────────────────────────────────────┐
│ IdeaLoop AI  │ Ideas / IDEA-004  ·····  [ / Search ideas ]   🔔3   (NI) ▾    │  top bar 56
│              ├──────────────────────────────────────────────────────────────┤
│ ▸ Home       │ Demo environment with fictional data                         │  demo strip
│ ▸ My ideas   ├──────────────────────────────────────────────────────────────┤
│ ▸ Submit     │  page title                                  primary action  │
│ ─ Review ─── │                                                              │
│ ▸ Reviews 2  │  content (12-col grid, max 1360)                             │
│ ▸ Committee  │                                                              │
│ ▸ Projects   │                                                              │
│ ▸ Analytics  │                                                              │
│ ─ Admin ──── │                                                              │
│ ▸ Users…     │                                                              │
│ ▸ AI agents  │                                                              │
│              │                                                              │
│ (NI) Neha ▾  │                                                              │
└──────────────┴──────────────────────────────────────────────────────────────┘
 sidebar 240 (ink)
```

## 2. Sidebar by role

Items appear only if the user holds a role that grants them; section headings appear only when the section has items. Counts show work waiting for the user.

| Item | Route | E | R | C | O | A | Count badge |
|---|---|:-:|:-:|:-:|:-:|:-:|---|
| Home | `/` | ✓ | ✓ | ✓ | ✓ | ✓ | — |
| My ideas | `/ideas?view=mine` | ✓ | ✓ | ✓ | ✓ | ✓ | ideas needing my action |
| Submit an idea | `/ideas/new` | ✓ | ✓ | ✓ | ✓ | ✓ | — |
| All ideas | `/ideas` | (if visibility ≠ OWN) | ✓ | ✓ | | ✓ | — |
| **Review** section | | | | | | | |
| Reviews | `/reviews` | | ✓ | ✓ | | ✓ | assigned open reviews |
| Committee | `/committee` | | | ✓ | | | ideas awaiting decision |
| **Delivery** section | | | | | | | |
| Projects | `/implementation` | | (read) | ✓ | ✓ | ✓ | my milestones due |
| Analytics | `/analytics` | | ✓ | ✓ | ✓ | ✓ | — |
| **Admin** section | | | | | | | |
| Users and roles | `/admin/users` | | | | | ✓ | — |
| Departments | `/admin/departments` | | | | | ✓ | — |
| Evaluation settings | `/admin/evaluation` | | | | | ✓ | config warnings |
| AI agents | `/admin/ai` | | | | | ✓ | agents needing attention |
| Models | `/admin/ai/models` | | | | | ✓ | models down |
| Categories | `/admin/ai/categories` | | | | | ✓ | coverage gaps |
| AI usage | `/admin/ai/usage` | | | | | ✓ | — |
| Audit log | `/admin/audit` | | | | | ✓ | — |

## 3. Route map

```mermaid
flowchart LR
    L[S-01 Login] --> H{Home by role}
    H --> E4[S-04 Employee]
    H --> R5[S-05 Reviewer]
    H --> C6[S-06 Committee]
    H --> O7[S-07 Owner]
    H --> A8[S-08 Admin]
    E4 --> N10[S-10 Create idea] --> C12[S-12 Live run] --> D13[S-13 Idea details]
    E4 --> L9[S-09 Idea list] --> D13
    D13 --> T14[S-14 Evaluation] & T15[S-15 Similar] & T16[S-16 Suggestions]
    T15 --> CMP[S-15a Compare]
    T16 --> ED11[S-11 Edit] --> C12
    R5 --> Q17[S-17 Review queue] --> RV18[S-18 Review details]
    C6 --> Q19[S-19 Committee queue] --> DEC20[S-20 Decision]
    DEC20 --> P22[S-22 Create project] --> P23[S-23 Project]
    O7 --> P21[S-21 Projects] --> P23
    A8 --> AI30[S-30 Agent dashboard] --> AG32[S-32 Agent config]
    A8 --> M33[S-33 Models] & CT35[S-35 Categories] & EV28[S-28 Evaluation settings]
```

## 4. Click budgets (minimal unnecessary clicks)

| Task | Path | Clicks |
|---|---|---|
| Submit an idea from login | Login → Submit an idea → fill → Submit idea | 3 + typing |
| See why my idea scored what it did | Notification → idea (Evaluation tab opens by default after AI_EVALUATED) | 1 |
| Read one specialist's findings | Evaluation → specialist card | 1 |
| Reviewer: open and submit a review | Reviews → idea row (opens S-18 split view) → Submit review | 2 + form |
| Committee: decide | Committee → idea → Record decision | 2 + form |
| Owner: mark a milestone done | Home → project → status select | 2 |
| Admin: switch an agent's model | AI agents → agent → Model & execution → choose model → Save draft → Run test → Publish | 6 (deliberate: model changes must be tested and versioned) |

## 5. Deep links and notifications

Every notification links to the exact place: `REVIEW_ASSIGNED` → S-18; `AI_EVALUATION_READY` → S-14; `DUPLICATE_FOUND` → S-15; `REVISION_REQUESTED` → S-11 with requests pinned; `AGENT_SELECTION_REQUIRED` → S-14 with S-14b open; `EVALUATION_PARTIAL` → S-14 Overview with the banner; `MILESTONE_DUE` → S-23. The other types (`IDEA_SUBMITTED`, `STATUS_CHANGED`, `DECISION_MADE`, `COMMENT_REPLY`, `MENTION`, `IMPLEMENTATION_ASSIGNED`, `IMPACT_RECORDED`, `REVIEW_DUE_SOON`) follow one rule: link to the entity's page, opened at the relevant tab or anchor. Tabs and filters are URL state, so links and the browser back button work.

## 6. Role-based visibility rules in navigation

1. Navigation, buttons and tabs render from the backend: the session's permissions for sidebar items, `allowedActions` for idea actions. The UI never decides authorisation on its own (BR-G05).
2. Hidden rather than disabled: an action the user can never take is not shown; an action that is temporarily unavailable (e.g. re-run limit reached) is shown disabled with the reason in a tooltip.
3. Direct URLs to screens without permission show S-39 (same page as not found).
4. The Reviews tab on an idea is hidden from the owner until the committee decides (blind review keeps reviewers separate from each other; owners see the collated revision requests instead).
5. The Transparency sub-tab appears only with `ai:execution_details`; token and cost columns only with `admin:ai_models`.

## 7. Global search

`/` focuses search. Results grouped: Ideas (code or title, scoped by visibility), People (admins only), Projects. Enter on an exact code (IDEA-004) opens the idea.

## 8. Responsive navigation

| Width | Behaviour |
|---|---|
| ≥ 1280 | Sidebar expanded |
| 1024–1279 | Sidebar collapsed to icons with tooltips; decision column stays |
| 768–1023 | Sidebar as overlay (hamburger); decision column moves above tabs |
| < 768 | Bottom bar with Home, My ideas, Submit, Notifications; read-mostly; admin screens show a "use a larger screen" notice |
