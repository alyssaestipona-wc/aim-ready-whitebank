# Proposal: Admin console's real session token must never reach client JS

## What

Stop storing the admin console's real, server-issued bearer session token
in a plain (non-`HttpOnly`) `document.cookie`. Apply the shared pattern
already shipped for `apps/web` (PR #45, docs/adr/0011): sign-in's code-step
(`api/auth/verify-code`) and sign-out (`api/auth/logout`) move to same-origin
Next.js Route Handlers that set/clear the real token via `Set-Cookie:
HttpOnly`, and every other authenticated call (`tenant-config`) goes through
a same-origin catch-all proxy route (`api/proxy/[...path]`) that attaches
the real bearer token server-side. The client never receives or holds the
raw token.

## Why

A whole-app bug scan found the admin console storing its real bearer token
(`wbl_admin_session`) via client-side `document.cookie =`, then reading it
back to manually attach `Authorization: Bearer <token>` on every call to
`apps/api`. Any XSS on this origin could read the cookie directly and
replay the token for its full 4-hour lifetime - full admin account
takeover, not a cosmetic issue. The same scan found the identical pattern
in `apps/web` (fixed in PR #45) and `apps/backoffice` (tracked separately).

`apps/backoffice`'s `src/proxy.ts` is not a safe reference despite looking
like one at first read: it verifies the token server-side only to gate
*navigation*, never protects the bearer token itself. There is no existing
safe pattern to mirror other than the one `apps/web` now uses.

## Scope

In scope: `apps/admin/src/mock/session.ts`, `apps/admin/src/mock/actions/session.ts`
(`verifyCode`/`signOut`), `apps/admin/src/mock/actions/tenant-config.ts`, new
`apps/admin/src/app/api/auth/verify-code/route.ts`,
`apps/admin/src/app/api/auth/logout/route.ts`,
`apps/admin/src/app/api/proxy/[...path]/route.ts`, a new non-secret
`IDENTITY_COOKIE` (`wbl_admin_identity`) for UI-only "signed in" rendering.

Out of scope: `apps/backoffice` (tracked as separate follow-up work sharing
this same design), `apps/admin`'s password-step (`checkCredentials`, calls
apps/api directly) - the pending-login token it returns carries no
recoverable secret since PR #44, so routing that specific call through a
local handler isn't required for this fix's threat model. `src/proxy.ts`
(route-gating middleware) and `src/lib/session-token.ts` (server-side
signature verification) are unchanged - they already read the cookie
server-side, which works identically whether or not it's `HttpOnly`.

## Non-goals

Does not change the two-step sign-in UX, the six-digit code format, or the
`admin`/`staff` `appScope` session-separation check (preserved exactly).
Does not touch `apps/backoffice`.
