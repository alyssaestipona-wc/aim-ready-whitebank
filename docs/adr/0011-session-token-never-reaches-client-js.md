# 11. The real session token never reaches client-side JavaScript

## Status
Accepted.

## Context
A whole-app bug scan found that `apps/web`'s real, server-issued bearer
session token was stored via a plain (non-`HttpOnly`) `document.cookie =`,
then read back by client code and manually attached as `Authorization:
Bearer <token>` on every call to `apps/api`. Any XSS on this origin could
read that cookie directly and replay the token for its full session
lifetime - full account takeover, not a cosmetic issue. The same scan found
the identical pattern in `apps/backoffice` and `apps/admin`.

`apps/backoffice`'s existing `src/proxy.ts` looked, at first read, like an
existing "safe" reference to mirror: it does real server-side signature
verification before a page renders. But that only gates *navigation* - it
never protects the bearer token itself, which `apps/backoffice`'s own
`mock/session.ts` stores the exact same (`document.cookie =`) way. There
was no existing safe pattern anywhere in this repo to copy; this ADR
records the one `apps/web` now uses, meant to be mirrored into
`apps/backoffice` and `apps/admin` next.

## Decision
- Sign-in and registration go through same-origin Next.js Route Handlers
  (`app/api/auth/login/route.ts`, `app/api/auth/register/route.ts`), which
  call apps/api's real endpoints and, on success, set the real session
  token as an `HttpOnly` cookie via the response's own `Set-Cookie` header
  - only a server can do that; client-side `document.cookie =`
  structurally cannot set `HttpOnly`. The client receives only `{ok,
  email}`, never the raw token.
- Every other authenticated call goes through a same-origin catch-all proxy
  route (`app/api/proxy/[...path]/route.ts`), which reads the `HttpOnly`
  cookie server-side (`next/headers`/`NextRequest.cookies`, which can read
  it even though client JS can't), verifies it, attaches it as
  `Authorization`, and forwards to `apps/api`. The client never constructs
  an `Authorization` header itself. A missing/invalid cookie gets a `401`
  from this route - the one reliable signal client code now uses for
  "session has ended," instead of the inconsistent generic-error handling
  this bug scan separately flagged.
- INT-1's calculator (`/calculator/estimate`) is `@Public()` on apps/api and
  must stay reachable signed out, so it gets its own unauthenticated route
  (`app/api/calculator/estimate/route.ts`) rather than going through the
  session-gated proxy.
- A separate, non-secret, non-`HttpOnly` identity cookie
  (`wbl_borrower_identity`, just the signed-in email) is set alongside the
  real cookie for the one legitimate client-side use this app had: showing
  "Signed in as ..." and deciding whether to show a sign-out control vs.
  redirect to sign-in. It carries no bearer capability - at most it tells
  an attacker an email address already visible in the page itself.
- `src/proxy.ts` (route-gating middleware) is unchanged: it already read
  and verified the cookie server-side via `NextRequest.cookies`, which
  works identically whether or not the cookie is `HttpOnly`.

## Consequences
- `apps/web/src/lib/decode-session-token.ts` is deleted: there is no longer
  a real JWT for client code to decode (and no exploitable reason to need
  one - the identity cookie supplies the one non-secret value the UI used
  from it).
- `apps/backoffice` now has the identical pattern applied (same-origin
  `api/auth/login`/`api/auth/verify-code`/`api/auth/logout` route handlers,
  a catch-all authenticated `api/proxy/[...path]` route, a non-secret
  `wbl_staff_identity` cookie carrying `{sub, role, email}` for UI-only
  reads, the same-origin `wbl_staff_session` cookie set `HttpOnly`).
  `apps/backoffice`'s two-step (password, then code) sign-in splits the
  pattern slightly from `apps/web`'s one-step flow: `api/auth/login` only
  relays the pending-login token (already safe for the client to hold,
  see `fix/mfa-code-not-in-client-token`), and `api/auth/verify-code` is
  the one that actually sets the real HttpOnly session cookie, decoding
  the freshly-issued token server-side to also return `sub` (needed by
  the live case screen's self-approval display check) in the response
  body alongside `role`/`email`. `src/lib/decode-session-token.ts` was
  deleted the same way `apps/web`'s was: no client-held real JWT is left
  to decode.
- `apps/admin` still has the original bug as of this change; it needs the
  identical pattern applied next. `apps/admin`'s distinct cookie name
  (`wbl_admin_session`) and `appScope: "admin"` check must be preserved
  when that lands.
- Every `apps/web`/`apps/backoffice` call to apps/api now has one extra
  network hop (browser → the app's own server → `apps/api`) instead of
  going directly from the browser to `apps/api`. Negligible on this scale;
  the alternative (keeping the token client-readable) is the vulnerability
  this change closes.
- A reviewer should not expect `apps/admin` changes in this PR - it's
  tracked as separate follow-up work sharing this same design.
