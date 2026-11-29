# Proposal: Remove the staff/admin two-step verification-code sign-in

## What

Remove the six-digit verification-code step from staff (`apps/backoffice`)
and admin (`apps/admin`) sign-in. Both now sign in with email and password
only, one step, identical in shape to how borrower sign-in (`apps/web`)
already works. `AuthService.login()` issues a session immediately for
every scope (borrower, staff, admin) on correct credentials - there is no
longer a `code-required` result at all.

## Why

This is a deliberate product decision, confirmed directly with the project
owner (not a bug fix): the verification-code step added real friction with
no corresponding benefit in this build. Seeded/fixture staff and admin
accounts (`branchofficer@kalinawbank.ph` etc.) are not real mailboxes - no
email or SMS provider is wired up anywhere in the codebase to deliver a
real code to them, and none ever will be for these specific fixture
accounts. The only way to ever see a code was a dev-only `devCode` value
surfaced in the login response outside `NODE_ENV=production`, which the
project owner judged not worth keeping, given it only works at all for an
environment (local dev, this demo) that already controls who can reach the
app another way.

## Scope

In scope:
- `apps/api/src/auth/auth.service.ts` (collapse `login()`'s two branches
  into one, remove `verifyCode()`)
- `apps/api/src/auth/auth.controller.ts` (remove the `/auth/verify-code`
  route)
- `apps/api/src/auth/pending-login.store.ts` (deleted - no longer referenced
  anywhere)
- `apps/api/src/auth/token.service.ts` (remove `signPending`/`verifyPending`)
- `packages/contracts` (remove `pendingTokenPayloadSchema`,
  `loginCodeRequiredResultSchema`, `verifyCodeRequestSchema`,
  `verifyCodeResponseSchema`, and their inferred types)
- `apps/backoffice` and `apps/admin`'s sign-in forms, same-origin auth
  routes, and sign-in actions (collapse to one step, matching
  `apps/web`'s existing one-step pattern)
- The `api-auth` main spec (remove the "Two-step verification" requirement;
  update the login requirement's own staff/admin scenario)

Out of scope: the HttpOnly-cookie-only, never-reaches-client-JS session
architecture (ADR-0011) - unaffected, this removes only the second factor,
not how the resulting session token is stored or transported. Borrower
sign-in (`apps/web`) is unaffected - it already only ever had one step.

## Non-goals

Does not add any real email/SMS delivery mechanism (that gap, if ever
revisited, is now moot for these fixture accounts - there is no code to
deliver at all). Does not change password handling, session TTL, the
distinct per-app cookie names, or the `appScope` separation between staff
and admin sessions.
