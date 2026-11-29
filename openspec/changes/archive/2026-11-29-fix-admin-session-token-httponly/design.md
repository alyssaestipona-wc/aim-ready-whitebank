# Design

## Problem

`apps/admin/src/mock/session.ts`'s `setSessionToken()`/`getSessionToken()`
stored and read the real session token via `document.cookie =`. Every
authenticated call (`tenant-config.ts`) read it back client-side and
manually attached `Authorization: Bearer <token>`. Any XSS on this origin
could read `wbl_admin_session` directly and impersonate the signed-in
tenant administrator for the token's full lifetime.

## Approach

Mirror `apps/web`'s shipped pattern (PR #45, docs/adr/0011):

- `api/auth/verify-code/route.ts` (new): calls apps/api's real
  `/auth/verify-code` server-side. On success it sets the real token as an
  `Set-Cookie: ...; HttpOnly` response header - only a server can do this -
  and returns `{ok: true, role: 'admin'}` to the client, never the token.
- `api/auth/logout/route.ts` (new): clears the HttpOnly `SESSION_COOKIE` via
  `Set-Cookie: ...; Max-Age=0`.
- `api/proxy/[...path]/route.ts` (new): reads the HttpOnly cookie
  server-side (`NextRequest.cookies`, which works regardless of the
  `HttpOnly` flag - that flag only blocks client JS), verifies it with the
  existing `verifySessionToken()`, attaches it as `Authorization`, and
  forwards to apps/api. A missing/invalid cookie 401s before any upstream
  call.
- `tenant-config.ts`'s two functions now call `/api/proxy/tenant-config`
  instead of attaching a manually-read bearer token.
- A new, non-secret `IDENTITY_COOKIE` (`wbl_admin_identity`) replaces
  decoding the real token for UI purposes (`getSessionRole()`/
  `useSessionRole()`, used only to know "is someone signed in," since this
  console has exactly one role). It is written client-side by
  `setIdentitySignedIn()` - the two new routes only touch the real
  `HttpOnly` cookie, so the client still needs to update its own
  UI-rendering signal once a sign-in/sign-out call resolves. It carries no
  bearer capability.
- `src/lib/decode-session-token.ts` is deleted: nothing decodes the real
  token client-side any more.
- `src/proxy.ts` (route-gating middleware) and `src/lib/session-token.ts`
  (signature verification) are unchanged.

## Why the client still writes the identity cookie (not the server)

An earlier draft of this change had the two new routes set the identity
cookie themselves via `Set-Cookie`, alongside the real one. That breaks
testability and, more importantly, doesn't actually work the way intended:
a `fetch()` response's `Set-Cookie` headers are not applied to
`document.cookie` by `jsdom` (this project's test environment) the way a
real browser applies them for a real network round-trip, so the UI's
"signed in" signal never updated in tests. Mirroring web's actual shipped
code (not just its ADR's prose) confirmed the identity cookie is the one
piece the client writes itself upon a successful response - the server
response body (`{ok, role}`) carries no secret, so there is nothing unsafe
about the client doing this write.

## Why `checkCredentials` (password step) is untouched

The password step's response (`pendingToken`) is the already-fixed opaque
token from PR #44 - it carries only a `pendingId`, nothing a holder could
use to derive the code or any session capability. Routing it through a
local handler would add a hop for no security benefit, so it stays a direct
client call to apps/api, same as before.

## Alternatives considered

- **Route the password step through a local handler too, for symmetry with
  apps/web's login route.** Rejected: apps/web's single-step `/api/auth/login`
  is the point where its session gets minted, so it needs the server-only
  `Set-Cookie`. Admin's password step never mints anything sensitive; adding
  a handler there would be surface area with no corresponding risk reduction.
