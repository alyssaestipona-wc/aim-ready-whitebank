# Design

## Problem

`AuthService.login()` branched on `appScope`: borrower got a session
immediately (`kind: 'session'`); staff/admin got a `kind: 'code-required'`
result carrying an opaque `pendingToken`, and had to call `verifyCode()`
with a six-digit code (generated and held server-side in
`PendingLoginStore`, consumed by `verifyCode()`) to get the actual session.
This was a real, correctly-implemented second factor - not a bug. It is
being removed as a deliberate scope decision: the seeded staff/admin
accounts this build ships are fixture emails with no real mailbox behind
them, so the only way to ever retrieve the code in a non-production
environment was a `devCode` field surfaced in the login response outside
`NODE_ENV=production` - a convenience that only works because the
environment already controls access another way. The project owner judged
the friction wasn't worth it for this build.

## Approach

Collapse `AuthService.login()`'s two branches into one: every scope gets a
`kind: 'session'` result on correct credentials, exactly the shape
borrower already had. Delete everything the removed branch depended on
rather than leave it unreachable:

- `verifyCode()` method, the `/auth/verify-code` controller route, and its
  DTO.
- `PendingLoginStore` (and its own spec file) - nothing calls
  `create()`/`consume()` once `login()` no longer does.
- `TokenService.signPending()`/`verifyPending()` and the `pending` token
  type - only `session` tokens exist now.
- `packages/contracts`'s `pendingTokenPayloadSchema`,
  `loginCodeRequiredResultSchema`, `verifyCodeRequestSchema`,
  `verifyCodeResponseSchema`, and their inferred types. `loginResponseSchema`
  simplifies from a 3-member `z.union` to a 2-member
  `z.discriminatedUnion("ok", ...)` (session result | error result).

## Frontend changes

`apps/backoffice` and `apps/admin` each had a two-step sign-in form (a
credentials step, then a code step) backed by `checkCredentials()`/
`verifyCode()` actions and (for backoffice) two same-origin Route Handlers
(`api/auth/login` relaying a `pendingToken`, `api/auth/verify-code` setting
the real HttpOnly session cookie). Both collapse to one step, mirroring
`apps/web`'s existing single-step pattern exactly:

- **`apps/backoffice`**: `api/auth/login/route.ts` now does what its own
  `api/auth/verify-code/route.ts` used to do - calls apps/api's
  `/auth/login`, and on a `session` result, sets the real token as an
  HttpOnly cookie directly and returns `{ok, role, email, sub}`.
  `api/auth/verify-code/route.ts` is deleted. The sign-in action collapses
  `checkCredentials()`+`verifyCode()` into one `signIn()`.
- **`apps/admin`**: previously, step 1 (`checkCredentials()`) called
  apps/api directly from the client (safe, since it only ever got back an
  opaque pending-login token) - there was no local `api/auth/login` route
  at all. Collapsing to one step changes that: the client now needs a
  same-origin route to set the HttpOnly cookie, so a new
  `api/auth/login/route.ts` is added (mirroring backoffice's), and the old
  `api/auth/verify-code/route.ts` is deleted. The sign-in action collapses
  `checkCredentials()`+`verifyCode()` into one `signIn()`.

Both sign-in forms drop the code-entry step entirely (no `devCode` display
either, since there is no longer a code to display).

## What's unaffected

ADR-0011's HttpOnly-cookie-only session architecture, the distinct
`wbl_staff_session`/`wbl_admin_session` cookie names, the `appScope`
separation between staff and admin, password hashing, session TTL, and
borrower sign-in (`apps/web`, already one step) are all unchanged.
