# User Roles and Permissions

Phase 2 — Information Gathering · Draft for approval · 2026-12-08
Builds on: [api-design.md §1.1–1.2](../01-architecture/api-design.md) (permission catalogue, visibility policy), decisions 2, 3 and 7 (2026-12-08)

## 1. Roles

A user can hold several roles; permissions are cumulative. Every user holds EMPLOYEE.

| Role | Purpose | Typical holders | Key restriction |
|---|---|---|---|
| **Employee** | Submit and refine ideas, follow their progress, discuss | Everyone | Sees own ideas (and contributions) by default |
| **Reviewer** | Assess assigned ideas and recommend a decision | Senior engineers, team leads, finance analysts | Acts only on ideas assigned to them; cannot review own ideas |
| **Innovation Committee** | Decide on reviewed ideas; merge duplicates; start implementation | Cross-department leadership panel | Cannot decide on ideas they submitted or co-authored |
| **Implementation Owner** | Deliver approved ideas and report impact | Engineers/managers named at approval | Manages only projects they own |
| **Administrator** | Configure the platform, users and AI | Platform owner | Does **not** make decisions on ideas (separation of duties) |

## 2. Permission catalogue

Seeded role → permission mapping (editable by admins; changes are audit-logged). +assigned / +own = additional per-resource check in the backend.

| Permission | Employee | Reviewer | Committee | Impl. owner | Admin |
|---|:-:|:-:|:-:|:-:|:-:|
| `ideas:create` | ✓ | ✓ | ✓ | ✓ | ✓ |
| `ideas:read` (visibility policy) | ✓ | ✓ | ✓ | ✓ | ✓ |
| `ideas:read_all` | | | ✓ | | ✓ |
| `ideas:link` | ✓ | ✓ | ✓ | ✓ | ✓ |
| `ideas:merge` | | | ✓ | | ✓ |
| `comments:create` | ✓ | ✓ | ✓ | ✓ | ✓ |
| `comments:reviewers_only` | | ✓ | ✓ | | ✓ |
| `reviews:perform` | | ✓ +assigned | ✓ | | |
| `reviews:assign` | | | ✓ | | ✓ |
| `decisions:make` | | | ✓ | | |
| `implementation:assign` | | | ✓ | | ✓ |
| `implementation:manage` | | | | ✓ +own | ✓ |
| `impact:record` | | | | ✓ +own | ✓ |
| `analytics:view` (org-wide) | | ✓ | ✓ | ✓ | ✓ |
| `ai:evaluate` | | ✓ +assigned | ✓ | | ✓ |
| `ai:classify` | | ✓ +assigned | ✓ | | ✓ |
| `ai:execution_details` | | ✓ | ✓ | | ✓ |
| `admin:ai_agents`, `admin:ai_models`, `admin:ai_categories` | | | | | ✓ |
| `admin:users`, `admin:roles`, `admin:departments`, `admin:config` | | | | | ✓ |
| `audit:read` | | | | | ✓ |

Ownership rules that are not permissions: only the submitter edits, submits, applies suggestions to or withdraws an idea; only the project owner (or admin) updates its milestones and impact.

## 3. Visibility (decision 3, ADR-027)

| User | Sees |
|---|---|
| Employee | Own ideas, contributions, own drafts. Setting `ideas.employee_visibility`: OWN (default), DEPARTMENT, ALL |
| Reviewer | + ideas assigned (now or before) + ideas surfaced as similar to an assigned idea |
| Implementation owner | + ideas of their projects |
| Committee, Admin | All non-draft ideas |

Drafts are visible only to their owner (not even admins see draft content; admins see draft counts). Similar ideas outside a user's visibility appear as restricted previews. Invisible ideas return 404.

## 4. What each role sees of AI output

| Element | Employee (owner) | Reviewer | Committee | Admin |
|---|:-:|:-:|:-:|:-:|
| Overall score, range, confidence, status | ✓ | ✓ | ✓ | ✓ |
| Criterion scores and rationale | ✓ | ✓ | ✓ | ✓ |
| Categories and why | ✓ | ✓ | ✓ | ✓ |
| Specialists selected and why; each one's findings | ✓ | ✓ | ✓ | ✓ |
| Conflicts between specialists | ✓ | ✓ | ✓ | ✓ |
| Advisory recommendation distribution | — (shown as "Specialist view: proceed with changes", no voting tally) | ✓ | ✓ | ✓ |
| Calculation table | ✓ (simplified) | ✓ | ✓ | ✓ |
| Models used, attempts, timings, retries | — | ✓ | ✓ | ✓ |
| Tokens and estimated cost | — | — | — | ✓ |
| Raw model output | — | — | — | ✓ (30-day retention) |

Reason for hiding the advisory tally from the owner: the PDF asks for rationale, not a verdict; showing "3 of 6 agents say not recommended" before human review invites the owner to treat AI as the decider.

## 5. Role rules

| ID | Rule |
|---|---|
| RL-01 | Admins assign roles; a user cannot change their own roles. |
| RL-02 | At least one active admin must exist (removing the last admin role is blocked). |
| RL-03 | Admin and Committee roles may be held by the same person only if an admin explicitly confirms the conflict warning; that person still cannot decide on ideas they submitted. |
| RL-04 | Deactivated users cannot log in; their ideas, reviews and comments remain with their name marked "(inactive)"; their open review assignments are reassigned. |
| RL-05 | An implementation owner must hold the IMPLEMENTATION_OWNER role when assigned; removing the role is blocked while they own an active project. |
| RL-06 | Reviewer-specific AI powers (`ai:evaluate`, `ai:classify`) apply only to ideas assigned to the reviewer; re-runs need a reason and are limited to 3 per idea per day (decision 7). |

## 6. Demo accounts

Fourteen fictional users across 8 departments (full list in [sample-data-analysis.md §6.1](sample-data-analysis.md)). Quick-switch accounts on the login page in demo mode:

| Role switcher button | Account | Lands on |
|---|---|---|
| Employee | neha.iyer@northwind.demo | My ideas (IDEA-004 draft ready for the live demo) |
| Reviewer | arjun.patel@northwind.demo | Review queue (IDEA-001 assigned) |
| Committee | priya.menon@northwind.demo | Committee queue (IDEA-005) |
| Implementation owner | kiran.rao@northwind.demo | My projects (IDEA-003) |
| Admin | admin@northwind.demo | Admin dashboard / Agent dashboard |
