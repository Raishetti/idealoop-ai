# API Design

Phase 1 — Architecture · Draft for approval · 2026-12-08

REST over JSON, base path **`/api/v1`**, documented with OpenAPI (Swagger UI at `/api/docs`, JSON at `/api/docs-json`). Every endpoint below will have a DTO, Swagger decorators and backend authorization.

## 1. Authentication model

| Item | Design |
|---|---|
| Access token | JWT (HS256, secret from `JWT_ACCESS_SECRET`), 15 min TTL, sent as `Authorization: Bearer <token>`. Claims: `sub`, `email`, `roles`, `perms`, `iat`, `exp` |
| Refresh token | Opaque 256-bit random, 7-day TTL, stored hashed; delivered as `HttpOnly; Secure; SameSite=Strict` cookie scoped to `/api/v1/auth`. Rotated on every refresh; reuse of a revoked token revokes the whole family |
| Passwords | argon2id; min 10 chars, at least one letter and one digit; lockout 15 min after 5 failed attempts |
| Guards | Global `JwtAuthGuard` (opt-out with `@Public()`), then `PermissionsGuard` reading `@RequirePermissions(...)`; resource-level checks (ownership, assignment) in services |
| Rate limits | Auth endpoints 10 req/min/IP; AI-triggering endpoints 20 req/min/user; global 300 req/min/user |

Auth column legend in the tables: **Public** = no token; **Auth** = any logged-in user; otherwise the permission code(s) required. **+own** / **+assigned** = additionally checked against the resource in the service.

### 1.1 Permission catalogue and role mapping

| Permission | EMP | REV | COM | OWN | ADM |
|---|:-:|:-:|:-:|:-:|:-:|
| `ideas:create` | ✓ | ✓ | ✓ | ✓ | ✓ |
| `ideas:read` (ideas visible under the visibility policy, §1.2) | ✓ | ✓ | ✓ | ✓ | ✓ |
| `ideas:read_all` (every non-draft idea) | | | ✓ | | ✓ |
| `ideas:link` | ✓ | ✓ | ✓ | ✓ | ✓ |
| `comments:create` | ✓ | ✓ | ✓ | ✓ | ✓ |
| `comments:reviewers_only` (read/write `REVIEWERS_ONLY`) | | ✓ | ✓ | | ✓ |
| `reviews:perform` | | ✓ | ✓ | | |
| `reviews:assign` | | | ✓ | | ✓ |
| `decisions:make` | | | ✓ | | |
| `ideas:merge` | | | ✓ | | ✓ |
| `implementation:assign` | | | ✓ | | ✓ |
| `implementation:manage` | | | | ✓ | ✓ |
| `impact:record` | | | | ✓ | ✓ |
| `analytics:view` (org-wide) | | ✓ | ✓ | ✓ | ✓ |
| `ai:evaluate` (preview plan, start/re-run, HYBRID/MANUAL selection, retry failed agents) | | ✓ +assigned | ✓ | | ✓ |
| `ai:classify` (correct an idea's categories) | | ✓ +assigned | ✓ | | ✓ |
| `ai:execution_details` (models, attempts, timings, tokens) | | ✓ | ✓ | | ✓ |
| `admin:ai_agents` / `admin:ai_models` / `admin:ai_categories` | | | | | ✓ |
| `admin:users` / `admin:roles` / `admin:departments` / `admin:config` | | | | | ✓ |
| `audit:read` | | | | | ✓ |

`ai:evaluate` and `ai:classify` for Reviewers are additionally limited in the service to ideas the reviewer is assigned to (`+assigned`). The former `ai:rerun` permission is replaced by `ai:evaluate`.

Every user also holds `EMPLOYEE`, so permissions are cumulative. Admins deliberately do **not** get `decisions:make` (separation of duties: admins configure, the committee decides). This table is the seed; admins can edit role→permission mappings.

### 1.2 Idea visibility policy (decision 3, 2026-12-08)

Submitted ideas are **not** open to all employees. A single `IdeaAccessPolicy` service decides whether a user can see an idea. Every endpoint marked `ideas:read` applies it (the "+visible" check), and lists are filtered in the database query, not after loading.

| User | Can see |
|---|---|
| Any employee | Own ideas (submitter), ideas where they are a contributor (co-author or merged-from), and own drafts |
| Reviewer | + ideas currently or previously assigned to them, + ideas surfaced as **similar** to an idea assigned to them (needed to judge overlap and merges) |
| Implementation owner | + ideas of projects they own |
| Committee, Admin | All non-draft ideas (`ideas:read_all`) |

- `system_settings.ideas.employee_visibility` controls what employees see beyond their own ideas: `OWN` (default, per decision 3), `DEPARTMENT` (also non-draft ideas of their own department) or `ALL` (open innovation). This keeps the platform adaptable without code changes.
- **Duplicate detection still works across all ideas** on the server. When a match is an idea the user cannot see, it is returned as a **restricted preview**: reference code, title, department, status and similarity only — no description, submitter or overlap explanation. The UI says "A similar idea exists in another team; a reviewer will assess the overlap". Showing titles can be switched off (`ideas.restricted_preview_show_title`, default true).
- Linking requires visibility of both ideas, so in practice reviewers and the committee link and merge. Employees can flag a restricted match as "possibly the same as mine", which notifies the assigned reviewer.
- Comments and @mentions are limited to users who can see the idea (the mention picker filters accordingly).
- Analytics endpoints return aggregates only; they never expose idea content the caller cannot see. Employees' dashboards cover their own ideas.
- Invisible ideas return `404 NOT_FOUND` (not 403), so their existence is not revealed.

## 2. Conventions

### 2.1 Response envelope

Success:
```json
{
  "success": true,
  "data": { },
  "meta": { "page": 1, "pageSize": 20, "total": 57, "totalPages": 3 },
  "requestId": "b3f1c2…"
}
```
`meta` only on paginated lists.

Error:
```json
{
  "success": false,
  "error": {
    "code": "IDEA_INVALID_TRANSITION",
    "message": "Cannot move idea from APPROVED to UNDER_REVIEW.",
    "details": [ { "field": "status", "issue": "transition not allowed" } ]
  },
  "requestId": "b3f1c2…"
}
```

### 2.2 HTTP status codes

| Code | Use |
|---|---|
| 200 | Read / update success |
| 201 | Resource created |
| 202 | Accepted for async processing (submit → AI pipeline queued) |
| 204 | Delete / no body |
| 400 | Validation failed (`VALIDATION_ERROR`) |
| 401 | Missing/invalid/expired token (`AUTH_UNAUTHENTICATED`, `AUTH_TOKEN_EXPIRED`) |
| 403 | Authenticated but not permitted (`AUTH_FORBIDDEN`) |
| 404 | Not found **or** not visible to caller (drafts of others return 404, not 403, to avoid leaking existence) |
| 409 | Conflict: invalid transition (`IDEA_INVALID_TRANSITION`), stale `rowVersion` (`CONCURRENT_MODIFICATION`), duplicate (`ALREADY_EXISTS`) |
| 422 | Business rule violated (`REVISION_LIMIT_REACHED`, `WEIGHTS_MUST_TOTAL_100`, `SELF_REVIEW_NOT_ALLOWED`, `MILESTONES_INCOMPLETE`) |
| 423 | Account locked (`AUTH_ACCOUNT_LOCKED`) |
| 429 | Rate limited (`RATE_LIMITED`) |
| 500 | Unexpected (`INTERNAL_ERROR`; details never leaked) |
| 503 | AI provider unavailable **and** fallback disabled (`AI_PROVIDER_UNAVAILABLE`) — with fallback enabled (default) AI endpoints never 503 |

### 2.3 Validation (global)

- `ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true })` — unknown fields rejected.
- Strings trimmed; max lengths match the database ([database-design.md](database-design.md)).
- UUID path params validated with `ParseUUIDPipe`.
- Enums validated against Prisma enums.
- Dates ISO-8601; date ranges validated (`from ≤ to`, max 2 years).
- HTML is never accepted as HTML: text fields stored as plain text/Markdown and escaped/sanitised on render.

### 2.4 Lists

Query params: `page` (≥1, default 1), `pageSize` (1–100, default 20), `sort` (`field` or `-field`, whitelisted per endpoint), plus endpoint filters. Search: `q` (full-text over title + description).

### 2.5 Concurrency

Mutable idea and project resources return `rowVersion`. `PATCH` requests must send it back; mismatch → `409 CONCURRENT_MODIFICATION`.

## 3. Endpoint catalogue

### 3.1 Auth

| Method | Endpoint | Auth | Purpose |
|---|---|---|---|
| POST | `/auth/login` | Public | Email + password → access token + refresh cookie |
| POST | `/auth/refresh` | Public (cookie) | Rotate refresh token, new access token |
| POST | `/auth/logout` | Auth | Revoke refresh token family, clear cookie |
| POST | `/auth/forgot-password` | Public | Always returns 200 (no account enumeration); creates reset token; in `DEMO_MODE` logs the link and writes a mail-log entry |
| POST | `/auth/reset-password` | Public | Token + new password |
| GET | `/auth/me` | Auth | Current user, roles, permissions, department |
| GET | `/auth/demo-accounts` | Public, **only when `DEMO_MODE=true`** | Lists demo users for the login role switcher (no passwords returned; a shared demo password is documented in README) |

**POST /auth/login**
```json
// request
{ "email": "priya.qa@idealoop.demo", "password": "********" }
// 200
{ "success": true, "data": {
  "accessToken": "eyJ…", "expiresIn": 900,
  "user": { "id": "…", "fullName": "Priya Raman", "email": "…",
            "department": { "id": "…", "code": "QA", "name": "Quality Assurance" },
            "roles": ["EMPLOYEE"], "permissions": ["ideas:create", "…"] } } }
```
Validation: email format, password 1–128 chars. Errors: 401 `AUTH_INVALID_CREDENTIALS` (same message for unknown email and wrong password), 423 `AUTH_ACCOUNT_LOCKED`, 403 `AUTH_USER_INACTIVE`.

### 3.2 Users, roles, departments

| Method | Endpoint | Auth | Purpose |
|---|---|---|---|
| GET | `/users` | `admin:users` | List/filter (`q`, `departmentId`, `role`, `isActive`) |
| GET | `/users/lookup?q=` | Auth | Minimal `{id, fullName, department}` for mentions/assignment pickers (max 10, active only) |
| GET | `/users/:id` | `admin:users` or self | User detail |
| POST | `/users` | `admin:users` | Create user (temporary password or reset link) |
| PATCH | `/users/:id` | `admin:users` or self (limited fields: fullName, jobTitle, avatarUrl) | Update |
| PUT | `/users/:id/roles` | `admin:roles` | Replace role set (`EMPLOYEE` always retained; admin cannot remove own `ADMIN`) |
| PATCH | `/users/:id/status` | `admin:users` | Activate/deactivate (deactivation revokes tokens) |
| GET | `/roles` | `admin:roles` | Roles with permissions |
| GET | `/permissions` | `admin:roles` | Permission catalogue |
| PUT | `/roles/:id/permissions` | `admin:roles` | Replace role's permissions |
| GET | `/departments` | Auth | List (active by default) |
| POST | `/departments` | `admin:departments` | Create |
| PATCH | `/departments/:id` | `admin:departments` | Update / deactivate (cannot deactivate with active users) |

### 3.3 Ideas

| Method | Endpoint | Auth | Purpose |
|---|---|---|---|
| GET | `/ideas` | `ideas:read` (+visible) | List, filtered by the visibility policy (§1.2). Filters: `scope=mine\|visible`, `status[]`, `departmentId[]`, `minScore`, `maxScore`, `needsClarification`, `themeId`, `submittedFrom/To`, `q`. Sort: `-submittedAt`, `-latestOverallScore`, `title`, `-updatedAt`. Drafts only appear for their owner |
| POST | `/ideas` | `ideas:create` | Create draft |
| GET | `/ideas/:id` | `ideas:read` (+own for drafts) | Detail incl. current evaluation summary, open similarity count, suggestion count, review status, project summary, `allowedActions[]` for the caller |
| PATCH | `/ideas/:id` | +own; status ∈ {DRAFT, AI_EVALUATED, NEEDS_REVISION} | Edit content (requires `rowVersion`) |
| DELETE | `/ideas/:id` | +own; DRAFT only | Delete draft |
| POST | `/ideas/:id/submit` | +own; from DRAFT, AI_EVALUATED (after edits), NEEDS_REVISION | Snapshot version, transition → SUBMITTED, queue AI pipeline. **202** |
| POST | `/ideas/:id/send-to-review` | +own; from AI_EVALUATED | → UNDER_REVIEW, triggers reviewer auto-assignment |
| POST | `/ideas/:id/withdraw` | +own; from AI_EVALUATED, UNDER_REVIEW, NEEDS_REVISION (transition T16) | → WITHDRAWN (reason required) |
| GET | `/ideas/:id/versions` | `ideas:read` | Version list |
| GET | `/ideas/:id/versions/:n` | `ideas:read` | Version snapshot + its evaluation |
| GET | `/ideas/:id/history` | `ideas:read` | Status timeline (status history + key events) |
| POST | `/ideas/similar-check` | `ideas:create` | **Pre-submission** duplicate check on unsaved text (sync, embedding-only, < 1 s; no LLM call) |
| GET | `/ideas/compare?a=&b=` | `ideas:read` (+visible for both) | Side-by-side payload: both ideas, their evaluations, similarity record if any |
| GET | `/ideas/:id/links` | `ideas:read` | Links (both directions) |
| POST | `/ideas/:id/links` | `ideas:link` (+ caller must be able to see **both** ideas) | Create `RELATED` / `DEPENDS_ON` link |
| POST | `/ideas/:id/similarities/:similarityId/flag` | +own | Employee flags a restricted match as possibly the same idea; notifies the assigned reviewer (or committee if none) |
| DELETE | `/ideas/:id/links/:linkId` | creator or `ideas:merge` | Remove link (`MERGED_INTO` cannot be removed) |
| POST | `/ideas/:id/merge-into` | `ideas:merge` | Merge this idea into `targetIdeaId` (see rules in database-design §6) |

**POST /ideas** (create draft)
```json
{
  "title": "Smart Staging Lock & Auto-Teardown",
  "description": "Integrate CI/CD pipelines with a lightweight lock manager…",
  "problemStatement": "Deployments to staging interrupt running automated tests…",
  "proposedSolution": "…",
  "expectedImpact": "Cuts cloud staging costs by 25% and stops mid-test deployment failures.",
  "targetUsers": "DevOps, QA",
  "estimatedEffort": "M",
  "departmentId": "uuid",
  "tags": ["staging", "ci-cd"]
}
```
Validation: title 5–150; description 20–5000; expectedImpact ≤ 1000 (required at submit, optional for draft); tags ≤ 10, each 1–40 chars `[a-z0-9-]`; departmentId must exist and be active (defaults to user's department). Response 201 with full idea incl. `referenceCode`, `status: "DRAFT"`, `rowVersion`.

**POST /ideas/:id/submit** → 202
```json
{ "success": true, "data": {
  "idea": { "id": "…", "referenceCode": "IDEA-009", "status": "SUBMITTED", "currentVersion": 1 },
  "aiJob": { "id": "…", "status": "PENDING", "statusUrl": "/api/v1/ideas/…/ai-status" } } }
```
Errors: 409 `IDEA_INVALID_TRANSITION`; 422 `IDEA_INCOMPLETE` (missing expectedImpact) ; 422 `REVISION_LIMIT_REACHED`.

**POST /ideas/similar-check**
```json
// request
{ "title": "Staging server booking in Slack", "description": "Let QA reserve staging…", "excludeIdeaId": null }
// 200
{ "success": true, "data": {
  "method": "EMBEDDING", "model": "Xenova/all-MiniLM-L6-v2",
  "matches": [
    { "ideaId": "…", "referenceCode": "IDEA-001", "title": "Automated QA Environment Booking Bot",
      "status": "AI_EVALUATED", "similarity": 0.88, "relationship": "POTENTIAL_DUPLICATE" },
    { "ideaId": "…", "referenceCode": "IDEA-002", "title": "Shared Staging Server Scheduler in Teams",
      "similarity": 0.74, "relationship": "RELATED" } ] } }
```
The LLM explanation is not generated here (keeps typing-time checks fast and cheap); it is generated by the post-submission pipeline. Debounced from the UI (800 ms) and only when description ≥ 40 chars.

**POST /ideas/:id/merge-into**
```json
{ "targetIdeaId": "uuid", "similarityId": "uuid", "reason": "Same booking problem; IDEA-002 adds Teams channel, kept as requirement." }
```
Errors: 422 `MERGE_NOT_ALLOWED` (either idea APPROVED or later, or same idea); 409 transition.

### 3.4 AI results

| Method | Endpoint | Auth | Purpose |
|---|---|---|---|
| GET | `/ideas/:id/ai-status` | `ideas:read` | Latest AI job with per-step status (polled every 2 s by UI while running) |
| GET | `/ideas/:id/evaluations/current` | `ideas:read` | Current **consolidated** evaluation with criterion scores, report status, completeness, range, conflicts, selected categories and agent summaries (agent name, status, headline findings). Technical fields (models, attempts, tokens) are included only with `ai:execution_details` |
| GET | `/ideas/:id/evaluations` | `ideas:read` | Evaluation history (one per version / re-run) for score comparison |
| GET | `/ideas/:id/similarities` | `ideas:read` | Similar ideas with explanations (both pair directions) |
| PATCH | `/similarities/:id` | owner of either idea or `reviews:perform` | `{ "status": "DISMISSED", "reason": "…" }` (mark as not related) |
| GET | `/ideas/:id/suggestions` | +own or `reviews:perform` or `decisions:make` | Suggestions grouped by category |
| PATCH | `/suggestions/:id` | +own | `{ "status": "ACCEPTED" \| "DISMISSED" }` |
| POST | `/ideas/:id/apply-suggestions` | +own; status AI_EVALUATED or NEEDS_REVISION | Apply accepted suggestions to editable fields; returns proposed field values for the user to confirm, then a normal `PATCH` + `submit` re-runs the pipeline |
| POST | `/ideas/:id/ai/rerun` | `ai:evaluate` | `{ "jobType": "FULL_PIPELINE" \| "DUPLICATES" \| "SUGGESTIONS" }` — re-run non-evaluation steps or the whole pipeline (automatic mode). Evaluation-only re-runs with agent selection use `POST /ideas/:id/evaluation-runs` (§3.15). 202 |

**GET /ideas/:id/evaluations/current**
```json
{ "success": true, "data": {
  "id": "…", "ideaVersionNumber": 1,
  "overallScore": 74.0, "confidence": "HIGH", "clarityStatus": "CLEAR", "clarificationQuestions": [],
  "summary": "Clear, well-scoped automation of staging reservation with a quantified time saving.",
  "criteria": [
    { "code": "FEASIBILITY", "name": "Feasibility", "rating": 4, "score": 75, "weight": 20,
      "rationale": "Slack bots and idle detection use mature APIs; idle detection needs a reliable signal.",
      "evidence": ["A Slack bot that lets QA engineers reserve staging servers in 2-hour blocks"],
      "assumptions": ["Staging servers expose usage metrics"] },
    { "code": "BUSINESS_IMPACT", "...": "…" },
    { "code": "COST_EFFORT", "...": "…" },
    { "code": "STRATEGIC_ALIGNMENT", "alignedThemes": ["Engineering productivity"], "...": "…" } ],
  "strengths": ["Quantified benefit (~5 h/week, 4 squads)"],
  "weaknesses": ["Slack-only; Dev teams using Teams excluded"],
  "risks": [ { "risk": "Auto-release during a long regression run", "severity": "MEDIUM",
               "mitigation": "Activity-based idle detection plus a release warning" } ],
  "weightsSnapshot": { "FEASIBILITY": 20, "BUSINESS_IMPACT": 30, "COST_EFFORT": 15, "STRATEGIC_ALIGNMENT": 15, "TECHNICAL_COMPLEXITY": 10, "RISK_LEVEL": 10 },
  "reportStatus": "COMPLETE", "scoreRange": { "low": 68.5, "high": 79.0 },
  "completeness": { "agentCompletion": 1.0, "criterionCoverage": 1.0, "missing": [] },
  "conflicts": [],
  "categories": [ { "code": "INFRASTRUCTURE", "primary": true, "confidence": 0.82, "source": "AI" } ],
  "agents": [ { "runAgentId": "…", "agentSlug": "devops-agent", "name": "DevOps Agent", "status": "SUCCEEDED",
                "advisoryRecommendation": "PROCEED_WITH_CHANGES", "summary": "…" } ],
  "calculation": [ { "criterion": "FEASIBILITY", "contributors": [ { "agent": "devops-agent", "rating": 4, "authority": 1.0 } ],
                     "rating": 4.0, "weight": 20, "points": 15.0 } ],
  "provenance": { "method": "MULTI_AGENT", "evaluationRunId": "…", "aggregationSequence": 1, "createdAt": "2026-12-08T10:42:11Z" } } }
```
(Illustrative shape only — real values come from the pipeline. With `ai:execution_details` each agent entry also carries `agentVersion`, `model`, `usedFallback`, `attempts`, `latencyMs`.)

**GET /ideas/:id/similarities** item:
```json
{ "id": "…", "otherIdea": { "id": "…", "referenceCode": "IDEA-003", "title": "Smart Staging Lock & Auto-Teardown", "status": "UNDER_REVIEW" },
  "cosineSimilarity": 0.71, "relationship": "RELATED",
  "overlapSummary": "Both prevent conflicting use of shared staging environments.",
  "sharedConcepts": ["staging environment locking", "idle resource release"],
  "differences": [ { "aspect": "Mechanism", "thisIdea": "Manual reservation via Slack", "otherIdea": "Automatic lock driven by CI/CD test state" },
                   { "aspect": "Primary benefit", "thisIdea": "QA time saved", "otherIdea": "Cloud cost reduction" } ],
  "recommendedAction": "LINK", "recommendationRationale": "Complementary approaches to one problem; keep both, coordinate.",
  "status": "OPEN", "provenance": { "method": "LLM", "...": "…" } }
```

### 3.5 Reviews and decisions

| Method | Endpoint | Auth | Purpose |
|---|---|---|---|
| GET | `/reviews/queue` | `reviews:perform` | Caller's assignments; filters `status`, `stage`, `overdue` |
| GET | `/ideas/:id/reviews` | `reviews:perform` / `decisions:make` / +own (owner sees submitted reviews' feedback and recommendation, not `committeeNote`) | Reviews of an idea. **Blind review**: a reviewer sees others' reviews only after submitting their own |
| POST | `/ideas/:id/reviews/assign` | `reviews:assign` | `{ reviewerIds: uuid[], stage, dueAt? }` (manual assignment/override) |
| PATCH | `/reviews/:id` | `reviews:perform` +assigned | Save draft review (`status → IN_PROGRESS`) |
| POST | `/reviews/:id/submit` | `reviews:perform` +assigned | Submit; when all required reviews are in, idea transitions (see workflow) |
| POST | `/reviews/:id/decline` | +assigned | Decline with reason (conflict of interest); triggers re-assignment |
| GET | `/committee/queue` | `decisions:make` | Ideas in `COMMITTEE_REVIEW` and `PARKED` ideas due for revisit; includes AI score, reviewer recommendations summary, similar-idea flags |
| POST | `/ideas/:id/decision` | `decisions:make`; status COMMITTEE_REVIEW (or PARKED for reopen) | Record decision |
| GET | `/ideas/:id/decisions` | `ideas:read` | Decision history |

**POST /reviews/:id/submit**
```json
{
  "recommendation": "NEEDS_REVISION",
  "feedback": "Strong problem, but please define what 'idle' means and how it avoids releasing mid-run.",
  "criterionRatings": [ { "code": "FEASIBILITY", "rating": 3, "comment": "Idle detection unclear" } ],
  "revisionRequests": ["Define idle detection signal", "State which squads pilot first"],
  "committeeNote": "Coordinate with IDEA-003 owner."
}
```
Validation: recommendation required; feedback 20–5000; `revisionRequests` required (≥1) when `NEEDS_REVISION`; criterion codes must be active criteria; ratings 1–5. Errors: 403 not assigned; 409 already submitted; 422 `SELF_REVIEW_NOT_ALLOWED`.

**POST /ideas/:id/decision**
```json
{
  "decision": "APPROVED",
  "rationale": "High impact for 4 squads; approve as a 6-week MVP combined with IDEA-003's lock signal.",
  "conditions": "MVP limited to QA staging pool A.",
  "voteSummary": { "for": 3, "against": 0, "abstain": 0 },
  "implementationOwnerId": "uuid",
  "revisitOn": null
}
```
Validation: rationale ≥ 20 chars; `revisitOn` required and in the future for `PARKED`; `implementationOwnerId` must hold `IMPLEMENTATION_OWNER` role (optional at decision time; required before the project is created); decider cannot be the submitter. Side effects (one transaction): `idea_approvals` row, status change + history, `DECISION_NOTE` system comment, notifications to submitter, reviewers and owner.

### 3.6 Comments

| Method | Endpoint | Auth | Purpose |
|---|---|---|---|
| GET | `/ideas/:id/comments` | `ideas:read` (`REVIEWERS_ONLY` filtered unless `comments:reviewers_only`) | Threaded list |
| POST | `/ideas/:id/comments` | `comments:create` | `{ body, parentId?, commentType?, visibility? }` — mentions parsed from `@[Name](userId)` tokens |
| PATCH | `/comments/:id` | author, within 15 min | Edit body |
| DELETE | `/comments/:id` | author or admin | Soft delete (shows "comment removed") |

Validation: body 1–5000; parent must belong to same idea and be top-level; `REVIEWERS_ONLY` requires permission; `DECISION_NOTE`/`SYSTEM` types cannot be set by clients.

### 3.7 Implementation and impact

| Method | Endpoint | Auth | Purpose |
|---|---|---|---|
| GET | `/implementation/projects` | Auth (owners see own; `analytics:view` sees all) | List with progress, health, owner, planned vs. realised summary |
| POST | `/ideas/:id/implementation` | `implementation:assign`; idea APPROVED | Create project with owner, dates, initial milestones and planned metrics; idea → IN_IMPLEMENTATION |
| GET | `/implementation/projects/:id` | `ideas:read` | Detail: milestones, updates, metrics, timeline |
| PATCH | `/implementation/projects/:id` | `implementation:manage` +owner, or `implementation:assign` (to reassign owner) | Update status, health, dates, budget actual |
| POST | `/implementation/projects/:id/milestones` | `implementation:manage` +owner | Add milestone |
| PATCH | `/implementation/milestones/:id` | `implementation:manage` +owner | Update (status change recalculates progress; auto-creates `MILESTONE` update) |
| DELETE | `/implementation/milestones/:id` | `implementation:manage` +owner | Only `NOT_STARTED`; otherwise use `CANCELLED` |
| GET / POST | `/implementation/projects/:id/updates` | read: `ideas:read`; write: +owner | Status updates feed |
| POST | `/implementation/projects/:id/complete` | +owner | Complete project; idea → COMPLETED. 422 `MILESTONES_INCOMPLETE` |
| GET / POST | `/implementation/projects/:id/metrics` | read: `ideas:read`; write: `impact:record` +owner | Planned impact metrics (can be created from accepted `SUCCESS_METRIC` suggestions) |
| PATCH | `/impact/metrics/:id` | `impact:record` +owner | Edit metric (planned value changes are audit-logged) |
| GET / POST | `/impact/metrics/:id/measurements` | read: `ideas:read`; write: `impact:record` +owner | Record actual values |

**POST /ideas/:id/implementation**
```json
{
  "ownerId": "uuid", "title": "Staging booking MVP", "objective": "…",
  "startDate": "2026-12-15", "targetEndDate": "2027-02-15", "budgetPlanned": 150000,
  "milestones": [ { "title": "Idle signal spike", "dueDate": "2026-12-29", "weight": 2 } ],
  "metrics": [ { "name": "QA hours blocked per week", "metricType": "TIME_SAVED", "unit": "hours/week",
                 "direction": "DECREASE", "aggregation": "LATEST", "baselineValue": 5, "plannedValue": 1,
                 "targetDate": "2027-03-31", "measurementMethod": "Booking bot logs", "sourceSuggestionId": null } ]
}
```
Validation: owner has `IMPLEMENTATION_OWNER` role; `targetEndDate ≥ startDate`; ≤ 20 milestones; ≤ 10 metrics; numeric values finite; `budgetPlanned ≥ 0`.

**POST /impact/metrics/:id/measurements**
```json
{ "measuredOn": "2027-01-31", "actualValue": 2.5, "notes": "Pilot squads only", "evidenceUrl": null }
```
Validation: `measuredOn` not in the future and ≥ project start; one per metric per day (409 otherwise).

### 3.8 Analytics and dashboards

All analytics endpoints accept `from`, `to`, `departmentId[]` and return `{ data, meta: { generatedAt, filters, includesDemoData } }`. `includesDemoData: true` drives the UI's "Demo data" badge.

| Method | Endpoint | Auth | Returns |
|---|---|---|---|
| GET | `/dashboard/me` | Auth | Role-aware sections: my ideas by status, pending actions (reviews due, decisions pending, milestones due), recent activity, AI recommendations on my ideas |
| GET | `/analytics/summary` | `analytics:view` | totals: submissions, approval rate (approved ÷ decided), under review, in implementation, completed, average score |
| GET | `/analytics/submission-trend?interval=week\|month` | `analytics:view` | time series of submissions and decisions |
| GET | `/analytics/status-distribution` | `analytics:view` | count per status |
| GET | `/analytics/department-distribution` | `analytics:view` | submissions, approvals, avg score per department |
| GET | `/analytics/score-distribution` | `analytics:view` | histogram (10-point buckets) + per-criterion averages |
| GET | `/analytics/implementation-progress` | `analytics:view` | projects by status/health, avg progress, overdue milestones |
| GET | `/analytics/impact` | `analytics:view` | planned vs. realised per metric type and per project, attainment % |
| GET | `/analytics/export?type=ideas\|impact` | `analytics:view` | CSV download (optional FR-27) |

Approval rate definition: `APPROVED + IN_IMPLEMENTATION + COMPLETED` ÷ all ideas with a final decision (`… + REJECTED + PARKED`). Defined once in `AnalyticsService` and reused (no duplicated business logic).

### 3.9 Notifications

| Method | Endpoint | Auth |
|---|---|---|
| GET | `/notifications?unreadOnly=&page=` | Auth (own) |
| GET | `/notifications/unread-count` | Auth (polled every 30 s) |
| PATCH | `/notifications/:id/read` | Auth (own) |
| POST | `/notifications/read-all` | Auth |

### 3.10 Administration

| Method | Endpoint | Auth | Purpose |
|---|---|---|---|
| GET | `/admin/evaluation-criteria` | `admin:config` (read also `analytics:view`) | Criteria, rubrics, weights |
| PUT | `/admin/evaluation-criteria` | `admin:config` | Replace weights/rubric/descriptions; 422 `WEIGHTS_MUST_TOTAL_100`. Does not rescore existing ideas (old evaluations keep their `weightsSnapshot`); admin can trigger re-runs |
| GET / POST / PATCH | `/admin/strategic-themes[/:id]` | `admin:config` | Manage themes used by strategic alignment |
| GET / PATCH | `/admin/settings` | `admin:config` | Thresholds, SLA, max revisions, currency, idea visibility, blind review, **agent limits** (`selection.max_agents` 1–12, `selection.max_agents_manual` 1–15; response warns about categories whose protected agents exceed the limit), re-run limits |
| GET | `/admin/audit-logs` | `audit:read` | Filter by entity, actor, action, date |
| GET | `/admin/ai/health` | `admin:config` | Provider reachability, configured models, fallback status, last 24 h AI success/fallback counts |

### 3.11 System

| Method | Endpoint | Auth | Purpose |
|---|---|---|---|
| GET | `/health` | Public | `{ status, db, ai: { llm: "up\|down\|disabled", embeddings } }` |

### 3.12 Model management — providers and models

| Method | Endpoint | Auth | Purpose |
|---|---|---|---|
| GET | `/admin/ai/providers` | `admin:ai_models` | List providers (credential **status only**) |
| POST | `/admin/ai/providers` | `admin:ai_models` | Register provider |
| PATCH | `/admin/ai/providers/:id` | `admin:ai_models` | Update (base URL, rate limit, enabled, credential source / env var name) |
| PUT | `/admin/ai/providers/:id/credential` | `admin:ai_models` | Write-only: set encrypted credential (`ENCRYPTED_DB` source). Returns 204. Never echoed |
| DELETE | `/admin/ai/providers/:id/credential` | `admin:ai_models` | Remove stored credential |
| POST | `/admin/ai/providers/:id/health-check` | `admin:ai_models` | Test connectivity for each enabled model of the provider |
| GET | `/admin/ai/models` | `admin:ai_models` (`ai:execution_details` gets a reduced view without pricing) | List: provider, model, status, availability, assigned agents count, 7-day usage, estimated cost, failure rate |
| POST | `/admin/ai/models` | `admin:ai_models` | Register model |
| GET | `/admin/ai/models/:id` | `admin:ai_models` | Detail incl. capabilities, pricing, assigned agent versions, reliability |
| PATCH | `/admin/ai/models/:id` | `admin:ai_models` | Update capabilities, params, pricing, status. Response lists agent versions that become incompatible |
| GET | `/admin/ai/models/:id/usage?from&to&groupBy=day\|agent\|purpose` | `admin:ai_models` | Token usage, estimated cost, latency, failures |

**POST /admin/ai/providers**
```json
{ "key": "anthropic-main", "displayName": "Anthropic", "adapterType": "ANTHROPIC",
  "baseUrl": null, "credentialSource": "ENV", "credentialEnvVar": "ANTHROPIC_API_KEY", "rateLimitRpm": 50 }
// 201 → { "id": "…", "key": "anthropic-main", "adapterType": "ANTHROPIC", "credentialSource": "ENV",
//         "credentialConfigured": true, "isEnabled": true }
```
Validation: `key` `^[a-z][a-z0-9-]{2,40}$` unique; `adapterType` must be a registered adapter; `credentialEnvVar` pattern `^[A-Z][A-Z0-9_]{2,63}$`; `baseUrl` https unless localhost. `credentialConfigured` reports whether the env var is set or a ciphertext exists — the value is never returned.

**POST /admin/ai/models**
```json
{ "providerId": "uuid", "modelKey": "<provider model id>", "displayName": "Primary reasoning model",
  "capabilities": { "structuredOutput": "TOOL_USE", "supportsSystemPrompt": true, "supportsTemperature": true,
                    "temperatureRange": [0, 1], "maxContextTokens": 200000, "maxOutputTokens": 8192 },
  "defaultParams": { "temperature": 0, "maxOutputTokens": 1500 },
  "pricing": { "inputPerMillion": 3.0, "outputPerMillion": 15.0, "currency": "USD", "asOf": "2026-12-01" } }
```
Validation: capabilities validated by Zod; `defaultParams` must respect capabilities; pricing non-negative. 409 on duplicate `(providerId, modelKey)`.

### 3.13 Agent management

| Method | Endpoint | Auth | Purpose |
|---|---|---|---|
| GET | `/admin/ai/agents` | `admin:ai_agents` (read-only also `ai:execution_details`) | List with filters `kind`, `status`, `categoryId`, `q`; includes current version, model, categories, 30-day executions, avg latency, failure rate |
| POST | `/admin/ai/agents` | `admin:ai_agents` | Create agent identity + draft v1 |
| GET | `/admin/ai/agents/:id` | `admin:ai_agents` / `ai:execution_details` | Detail incl. current and draft version |
| PATCH | `/admin/ai/agents/:id` | `admin:ai_agents` | Identity fields: name, description, priority, isBaseline |
| GET | `/admin/ai/agents/:id/versions` | `admin:ai_agents` / `ai:execution_details` | Version history with change notes |
| GET | `/admin/ai/agents/:id/versions/:n` | same | Full version config (any version, for reproducing old evaluations) |
| POST | `/admin/ai/agents/:id/versions` | `admin:ai_agents` | Create draft from current version (409 if a draft exists) |
| PATCH | `/admin/ai/agents/:id/versions/:n` | `admin:ai_agents` | Edit **draft** (instructions, responsibilities, criteria, context sources, schema, custom fields, params, timeout, retries). 409 `AGENT_VERSION_IMMUTABLE` for published versions |
| PUT | `/admin/ai/agents/:id/versions/:n/model-assignment` | `admin:ai_agents` + `admin:ai_models` | Assign primary model, fallback chain and params on a draft; runs compatibility validation |
| POST | `/admin/ai/agents/:id/versions/:n/publish` | `admin:ai_agents` | Publish draft (`changeNote` required; requires passing test unless `overrideReason`) |
| POST | `/admin/ai/agents/:id/test` | `admin:ai_agents` | Run once: `{ versionNumber?, sampleIdeaId? , ideaText? }`; synchronous (≤ 60 s) |
| POST | `/admin/ai/agents/:id/activate` | `admin:ai_agents` | 422 `AGENT_NOT_TESTED` if no passing test for current version |
| POST | `/admin/ai/agents/:id/deactivate` | `admin:ai_agents` | Response warns about categories whose mandatory criteria lose coverage |
| POST | `/admin/ai/agents/:id/archive` | `admin:ai_agents` | Archive (irreversible) |
| DELETE | `/admin/ai/agents/:id` | `admin:ai_agents` | Only if never executed (409 `AGENT_IN_USE` otherwise) |
| GET | `/admin/ai/agents/:id/executions?purpose&outcome&from&to` | `admin:ai_agents` / `ai:execution_details` | Execution history |

**PATCH /admin/ai/agents/:id/versions/:n** (draft)
```json
{
  "responsibilities": "Assess database reliability, migration safety and query performance impact.",
  "systemInstructions": "You are a senior database reliability engineer…",
  "criteria": [ { "code": "FEASIBILITY", "role": "PRIMARY" }, { "code": "RISK_LEVEL", "role": "PRIMARY" },
                { "code": "TECHNICAL_COMPLEXITY", "role": "SUPPORTING" } ],
  "contextSources": ["IDEA_CORE", "EVALUATION_RUBRIC", "CATEGORY_CONTEXT"],
  "outputSchemaKey": "agent-evaluation.v1",
  "customFindingsFields": [ { "key": "lockingRisk", "label": "Locking risk", "type": "enum", "enumValues": ["LOW","MEDIUM","HIGH"], "required": false } ],
  "modelParams": { "temperature": 0.1 }, "timeoutMs": 30000, "maxRetries": 1
}
```
Validation: lengths per agent-model-management §3.1; criteria codes active and unique; `EVALUATOR` needs ≥ 1 criterion; `SYSTEM` agents may not change `outputSchemaKey`, `criteria` or `customFindingsFields` (422 `SYSTEM_AGENT_FIELD_LOCKED`); `IDEA_CORE` and `EVALUATION_RUBRIC` always present; params checked against the assigned model.

**POST /admin/ai/agents/:id/test** → 200
```json
{ "success": true, "data": { "executionId": "…", "outcome": "SUCCEEDED", "model": { "id": "…", "displayName": "…" },
  "latencyMs": 5400, "usage": { "inputTokens": 1830, "outputTokens": 610, "estimatedCost": 0.0146 },
  "validated": { "criterionAssessments": [ "…" ], "advisoryRecommendation": "PROCEED_WITH_CHANGES" },
  "validationErrors": [], "rawOutput": { } } }
```

### 3.14 Category management and classification

| Method | Endpoint | Auth | Purpose |
|---|---|---|---|
| GET | `/categories` | Auth | Active categories (code, name, description) — used for submitter hints and display |
| GET | `/admin/ai/categories` | `admin:ai_categories` | All categories with mappings, mandatory criteria, selection mode, usage counts |
| POST | `/admin/ai/categories` | `admin:ai_categories` | Create |
| PATCH | `/admin/ai/categories/:id` | `admin:ai_categories` | Update fields, activate/deactivate |
| DELETE | `/admin/ai/categories/:id` | `admin:ai_categories` | Only if never assigned (409 `CATEGORY_IN_USE`) |
| PUT | `/admin/ai/categories/:id/agents` | `admin:ai_categories` | Replace mappings `{ agents: [{ agentId, role }] }` |
| GET | `/admin/ai/category-mappings` | `admin:ai_categories` / `ai:execution_details` | Matrix of categories × agents (roles) and categories × criteria coverage, with gaps flagged |
| GET | `/ideas/:id/categories` | `ideas:read` | Active assignments with confidence, rationale, source; history with `?includeHistory=true` (requires `ai:classify`) |
| PUT | `/ideas/:id/categories` | `ai:classify` (+assigned for reviewers); idea pre-decision | Manual override `{ categories: [{ categoryId, isPrimary }], reason, rerunEvaluation: boolean }` |
| POST | `/ideas/:id/classify` | `ai:classify` | Re-run AI classification (replaces AI assignments; MANUAL assignments are kept unless `replaceManual: true`) |

**PUT /admin/ai/categories/:id/agents**
```json
{ "agents": [ { "agentId": "uuid-dba", "role": "MANDATORY" }, { "agentId": "uuid-perf", "role": "DEFAULT" },
              { "agentId": "uuid-security", "role": "MANDATORY" } ] }
```
Validation: agents exist and are not archived; no duplicates; ≥ 1 MANDATORY or DEFAULT agent if the category is active; the response includes coverage warnings for the category's `mandatoryCriteria`.

**PUT /ideas/:id/categories** — validation: 1–3 categories, all active, exactly one primary, reason 10–500 chars. Effects: previous active assignments deactivated (history kept), audit log, `CATEGORY_CHANGE` re-run if requested (202 with run id).

### 3.15 Evaluation orchestration

| Method | Endpoint | Auth | Purpose |
|---|---|---|---|
| POST | `/ideas/:id/evaluation-runs/preview` | `ai:evaluate` | Dry-run plan (no LLM calls except classification if no categories exist): categories, selected agents with reasons, excluded agents, models, coverage, estimated calls/cost |
| POST | `/ideas/:id/evaluation-runs` | `ai:evaluate`; idea status ∈ {AI_EVALUATED, UNDER_REVIEW, NEEDS_REVISION, COMMITTEE_REVIEW} | Start a run (`MANUAL_RERUN`). 202 |
| GET | `/ideas/:id/evaluation-runs` | `ideas:read` | Run history (status, mode, trigger, timestamps, report status) |
| GET | `/evaluation-runs/:runId` | `ideas:read` (technical fields with `ai:execution_details`) | Status + plan + per-agent status (polled by the UI) |
| PUT | `/evaluation-runs/:runId/selection` | `ai:evaluate`; run `AWAITING_SELECTION` | Override selection `{ addAgentIds, removeAgentIds, acknowledgeCoverageGaps, reason }` |
| POST | `/evaluation-runs/:runId/start` | `ai:evaluate`; run `AWAITING_SELECTION` | Start execution |
| POST | `/evaluation-runs/:runId/cancel` | `ai:evaluate` | Cancel a non-terminal run |
| GET | `/evaluation-runs/:runId/agents` | `ideas:read` | Individual agent results (employee view: findings; technical fields with `ai:execution_details`) |
| GET | `/evaluation-runs/:runId/agents/:runAgentId` | same | One agent's full result + attempts (attempts require `ai:execution_details`) |
| GET | `/evaluation-runs/:runId/consolidated` | `ideas:read` | Consolidated evaluation for that run (latest aggregation sequence, or `?sequence=n`) |
| POST | `/evaluation-runs/:runId/agents/:runAgentId/retry` | `ai:evaluate`; entry `FAILED`; idea pre-decision | Retry with the pinned version. 202; re-aggregation follows |

**POST /ideas/:id/evaluation-runs**
```json
{ "mode": "HYBRID", "categoryIds": null, "addAgentIds": ["uuid-qa"], "removeAgentIds": [],
  "acknowledgeCoverageGaps": false, "reasonCode": "MISSING_PERSPECTIVE",
  "reason": "Idea changes how QA test data is refreshed; QA perspective was not included." }
```
- `AUTOMATIC`: no agent lists allowed; runs immediately.
- `HYBRID`: engine recommendation ± `addAgentIds`/`removeAgentIds`; created in `AWAITING_SELECTION` unless `startImmediately: true`.
- `MANUAL`: `agentIds` (1–10) required; engine validates coverage.
- **Re-runs need a valid reason** (decision 7): every `MANUAL_RERUN` — any mode — requires `reasonCode` (`NEW_INFORMATION`, `INCORRECT_CATEGORY`, `AGENT_FAILURE`, `MISSING_PERSPECTIVE`, `SUSPECTED_AI_ERROR`, `OTHER`) and `reason` (20–500 chars, must not be only whitespace/punctuation; `OTHER` requires ≥ 40 chars). The reason is stored on the run, audit-logged, shown in the run history to the committee and the idea owner, and included in the reviewer's activity.
- Re-run limits: a reviewer may start at most `rerun.max_per_reviewer_per_idea_per_day` (default 3) re-runs per idea per day (422 `RERUN_LIMIT_REACHED`). Previous reports are always kept, so a mistaken re-run can be compared against and does not erase anything.
- Removing MANDATORY or coverage agents, or leaving a weighted criterion uncovered, requires `acknowledgeCoverageGaps: true` — otherwise 422 `AGENT_SELECTION_INVALID` with the uncovered criteria listed.
- 409 `RUN_ALREADY_ACTIVE` if the idea has an active run.

Response 202:
```json
{ "success": true, "data": { "runId": "…", "status": "AWAITING_SELECTION", "mode": "HYBRID",
  "plan": { "agents": [ { "agentSlug": "dba-agent", "reasons": [ { "type": "CATEGORY", "categoryCode": "DATABASE", "role": "MANDATORY" } ] } ],
            "excluded": [], "uncoveredCriteria": [], "estimate": { "llmCalls": 6, "estimatedCost": 0.05, "currency": "USD" } },
  "statusUrl": "/api/v1/evaluation-runs/…" } }
```

**GET /evaluation-runs/:runId** (employee view excerpt)
```json
{ "id": "…", "status": "RUNNING", "mode": "AUTOMATIC",
  "categories": [ { "code": "DATABASE", "confidence": 0.86, "primary": true } ],
  "agents": [ { "runAgentId": "…", "name": "Database Agent", "status": "SUCCEEDED", "reasons": ["Database category (mandatory)"] },
              { "runAgentId": "…", "name": "Security Agent", "status": "RUNNING", "reasons": ["Database (mandatory)", "Development (default)"] } ] }
```

### 3.16 AI monitoring

| Method | Endpoint | Auth | Returns |
|---|---|---|---|
| GET | `/admin/ai/dashboard?from&to` | `admin:ai_agents` | Total/active/inactive agents, categories covered, execution count, avg & p95 latency, failure rate, fallback usage, top failing agents/models |
| GET | `/admin/ai/usage?from&to&groupBy=model\|agent\|provider\|purpose\|day` | `admin:ai_models` | Tokens, estimated cost, calls, failures |
| GET | `/admin/ai/health` | `admin:ai_models` | (extends §3.10) provider reachability, model availability, circuit-breaker states, recent fallback-produced results |

## 4. Error code catalogue

| Code | HTTP | Meaning |
|---|---|---|
| `VALIDATION_ERROR` | 400 | DTO validation failed; `details[]` per field |
| `AUTH_INVALID_CREDENTIALS` | 401 | Wrong email/password |
| `AUTH_UNAUTHENTICATED` / `AUTH_TOKEN_EXPIRED` | 401 | No/expired token |
| `AUTH_REFRESH_REUSED` | 401 | Refresh token reuse detected; family revoked |
| `AUTH_FORBIDDEN` | 403 | Missing permission or not owner/assignee |
| `AUTH_USER_INACTIVE` | 403 | Deactivated user |
| `AUTH_ACCOUNT_LOCKED` | 423 | Too many failed logins |
| `NOT_FOUND` | 404 | Resource missing or not visible |
| `IDEA_INVALID_TRANSITION` | 409 | State machine forbids it |
| `CONCURRENT_MODIFICATION` | 409 | Stale `rowVersion` |
| `ALREADY_EXISTS` | 409 | Unique constraint |
| `IDEA_INCOMPLETE` | 422 | Missing fields required for submission |
| `REVISION_LIMIT_REACHED` | 422 | > `workflow.max_revisions` |
| `SELF_REVIEW_NOT_ALLOWED` | 422 | Reviewer/decider is the submitter |
| `MERGE_NOT_ALLOWED` | 422 | Merge rule violated |
| `MILESTONES_INCOMPLETE` | 422 | Completing with open milestones |
| `WEIGHTS_MUST_TOTAL_100` | 422 | Criteria config invalid |
| `AI_PROVIDER_UNAVAILABLE` | 503 | Only if fallback disabled |
| `AGENT_VERSION_IMMUTABLE` | 409 | Editing a published version |
| `DRAFT_EXISTS` | 409 | Creating a second draft version |
| `AGENT_IN_USE` | 409 | Deleting an agent with executions |
| `AGENT_NOT_TESTED` | 422 | Activating/publishing without a passing test |
| `SYSTEM_AGENT_FIELD_LOCKED` | 422 | Changing schema/criteria of a SYSTEM agent |
| `MODEL_INCOMPATIBLE` | 422 | Model lacks capabilities required by the agent version; `details[]` lists failed checks |
| `MODEL_DISABLED` / `PROVIDER_DISABLED` | 422 | Assigning a disabled model or provider |
| `CREDENTIAL_MISSING` | 422 | Enabling a provider whose credential is not configured |
| `CATEGORY_IN_USE` | 409 | Deleting a used category |
| `AGENT_SELECTION_INVALID` | 422 | Empty selection, inactive agent, over the limit, or uncovered criteria without acknowledgement |
| `RUN_ALREADY_ACTIVE` | 409 | An evaluation run is already active for the idea |
| `RUN_NOT_RETRYABLE` | 409 | Retry on a non-failed entry, a cancelled run, or a decided idea |
| `RUN_STATE_INVALID` | 409 | Selection/start/cancel not allowed in the run's state |
| `RERUN_LIMIT_REACHED` | 422 | Reviewer exceeded the daily re-run limit for an idea |
| `RERUN_REASON_INVALID` | 400 | Missing or insufficient re-run reason |
| `RATE_LIMITED` | 429 | Throttled |
| `INTERNAL_ERROR` | 500 | Unexpected |

## 5. Error handling implementation

- `AllExceptionsFilter` maps: `DomainException` subclasses → their code/status; `HttpException` → envelope; Prisma `P2002` → 409 `ALREADY_EXISTS`, `P2025` → 404; anything else → 500 with the error logged (stack + requestId) and a generic message returned.
- No silent catch blocks: every caught error is either rethrown as a domain error or logged with context and surfaced (Global rule 14).
- AI failures inside the async pipeline never surface as HTTP errors; they are recorded on `ai_jobs.steps` and the result is produced by the fallback (see [ai-architecture.md](ai-architecture.md)).
