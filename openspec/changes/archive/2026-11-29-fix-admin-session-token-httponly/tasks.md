# Tasks

- [x] Add `IDENTITY_COOKIE` (`wbl_admin_identity`) constant to `apps/admin/src/lib/access.ts`.
- [x] Add `apps/admin/src/app/api/auth/verify-code/route.ts`: calls apps/api's real `/auth/verify-code`, sets the real token as `HttpOnly` via `Set-Cookie`, returns only `{ok, role}`.
- [x] Add `apps/admin/src/app/api/auth/logout/route.ts`: clears the `HttpOnly` session cookie.
- [x] Add `apps/admin/src/app/api/proxy/[...path]/route.ts`: reads the `HttpOnly` cookie server-side, verifies it, attaches `Authorization`, forwards to apps/api; 401s on a missing/invalid cookie before any upstream call.
- [x] Rewrite `apps/admin/src/mock/session.ts`: remove `getSessionToken()`/token-based `getSessionRole()`; add `setIdentitySignedIn()` and an identity-cookie-based `getSessionRole()`/`useSessionRole()`.
- [x] Update `apps/admin/src/mock/actions/session.ts`'s `verifyCode()` to call the new route and `setIdentitySignedIn(true)`; update `signOut()` to call `api/auth/logout` then `setIdentitySignedIn(false)` unconditionally.
- [x] Update `apps/admin/src/mock/actions/tenant-config.ts`'s `getTenantConfig()`/`updateTenantConfig()` to call `/api/proxy/tenant-config` instead of manually attaching a bearer header.
- [x] Delete `apps/admin/src/lib/decode-session-token.ts` (no longer used).
- [x] Update `apps/admin/vitest.setup.ts`'s `/auth/verify-code` fixture to return the new `{ok, role}` shape (what the client now actually receives from its own route, not apps/api's raw shape).
- [x] Add `apps/admin/src/__tests__/api-auth-routes.test.ts`: dedicated tests for `verify-code`/`logout` routes (HttpOnly cookie set/cleared, error passthrough, non-admin role refused, network-failure handling).
- [x] Add `apps/admin/src/__tests__/api-proxy.test.ts`: dedicated tests for the proxy route (401 on missing/tampered/expired/wrong-scope cookie, correct forwarding of method/body/headers, upstream error/network-failure passthrough).
- [x] Add a regression assertion in `apps/admin/src/__tests__/sign-in.test.tsx` that `document.cookie` never contains anything token-shaped after a successful sign-in.
- [x] Confirm `apps/admin/src/proxy.ts` and `apps/admin/src/lib/session-token.ts` need no changes (already server-side, unaffected by `HttpOnly`).
- [x] Run `apps/admin`'s full test suite, typecheck, lint, and build via `turbo`; confirm all green.
- [x] Grep-confirm no remaining client-side `document.cookie` read/write of `SESSION_COOKIE`, and no remaining `getSessionToken`/manual `Authorization: Bearer` client-side call.
