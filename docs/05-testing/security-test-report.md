# Security Test Report

Phase 5 — Testing · 2026-12-09
Suite: `backend/test/security.int-spec.ts` (28 tests, all passing), plus the authorization cases in `auth-ideas`, `ai-admin` and `workflow`. Scope follows the security design in the architecture documents and AC-41.1.

## Approach

The route list is not maintained by hand. The suite reads every controller's metadata at runtime (method, path, `@Public`, `RequirePermissions`, `RequireAnyPermission`), so a new endpoint is covered automatically and an unreviewed public or permission-less route fails the suite.

**Inventory:** 147 routes. 7 public, 26 open to any signed-in user with object-level checks in the services, 114 guarded by permissions.

## Results

| Area | Test | Result |
|---|---|---|
| Public surface | Exactly the reviewed public routes: login, refresh, logout, forgot/reset password, demo accounts (404 unless `DEMO_MODE`), health (coarse up/down only) | ✓ |
| Admin surface | Every `/admin` route requires an `admin:*` permission (or `audit:read`, held only by Admin); read-only technical views also accept `ai:execution_details` by design | ✓ |
| Authentication | Every non-public route returns 401 without a token | ✓ 140/140 |
| Authorization | A valid token with no permissions gets 403 on every permission-guarded route | ✓ 114/114 |
| Role matrix | Employee, implementation owner, reviewer, committee and admin each call every guarded route; each is denied exactly the routes its roles lack, and no route returns 5xx | ✓ 570 calls |
| Signed-in-only routes | The 26 routes are a reviewed list; cross-user attempts on suggestions, similarities, comments (edit, delete), links, review decline, profiles and projects are refused (403/404) | ✓ |
| Object access (IDOR) | Another employee cannot read, edit, delete or submit a draft (404, existence not disclosed), nor withdraw, send to review, apply suggestions on or delete a submitted idea; categories of an invisible idea are 404 (D-09) | ✓ |
| Private data | Notifications scoped to their owner; another user's profile is 403; user lookup returns no email, roles or permissions; reviewers-only comments are absent for the owner | ✓ |
| Token integrity | Edited payload (added permission) rejected; `alg: none` rejected; wrong secret rejected; HS512 with the right secret rejected (algorithm pinned to HS256); expired token gives `AUTH_TOKEN_EXPIRED` | ✓ |
| Refresh tokens | Rotated on every use; reusing a rotated token revokes the whole family; logout revokes; cookie is `HttpOnly`, `SameSite=Strict`, path `/api/v1/auth`; never in the response body | ✓ |
| Credentials (AC-41.1) | A sentinel key stored encrypted and another in an environment variable never appear in any admin GET response, audit entry or the provider row (ciphertext only); the credential endpoint is write-only (PUT, DELETE) | ✓ |
| Technical AI detail | Submitters get the report without models, tokens, cost, raw output, agent versions or timings (D-06 fixed); the committee's technical view still has them; run detail is filtered | ✓ |
| Input handling | Unknown fields rejected (no mass assignment of `status` or `submitterId`); sort outside the allow-list rejected; `' OR 1=1 --` in search returns nothing and changes nothing; malformed ids rejected with 400; errors carry no stack traces or SQL | ✓ |
| Brute force | 5 failed logins lock the account for 15 minutes (423, even with the right password); more than 10 login attempts per minute per client get 429 | ✓ |
| Secrets configuration | A malformed `SECRETS_ENCRYPTION_KEY` now fails at startup instead of silently disabling encrypted storage (D-07) | ✓ |

## Findings

- **D-06** (fixed): employees received agent versions and timings, which the design reserves for the technical view.
- **D-07** (fixed): malformed encryption key silently ignored.
- **D-09** (fixed): the categories endpoint hid every error behind an empty list.
- **O-02** (accepted): the 423 lockout response shows that an account exists. This is inherent to the documented lockout; messages and timing are otherwise identical for unknown and known emails.

## Not covered here

- Dependency vulnerability scanning in CI (`npm audit` reports advisories in development dependencies; none were triaged in this phase).
- Transport security and headers at the reverse proxy (nginx config written; Docker images not built in this environment).
- A penetration test by someone other than the authors.
- Permission changes take effect when the access token is refreshed (15-minute lifetime), by design.
