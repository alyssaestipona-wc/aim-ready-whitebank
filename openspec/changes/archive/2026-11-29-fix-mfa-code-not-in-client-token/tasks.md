# Tasks

- [x] Add `PendingLoginStore` (`apps/api/src/auth/pending-login.store.ts`): `create()`/`consume()`, single-use, 5-minute TTL, 5-attempt lockout.
- [x] Change `pendingTokenPayloadSchema` (packages/contracts) to carry only `{pendingId, iat, exp}`.
- [x] Update `AuthService.login()`/`verifyCode()` to use `PendingLoginStore` instead of embedding/reading `code` from the token.
- [x] Register `PendingLoginStore` as a provider in `AuthModule`.
- [x] Update `token.service.spec.ts`'s pending-token tests for the new payload shape.
- [x] Update `auth.service.integration.spec.ts`'s `AuthService` constructor calls for the new dependency.
- [x] Add a regression test proving the code is not recoverable from the decoded pendingToken payload.
- [x] Add a regression test proving the 5-attempt lockout.
- [x] Add `pending-login.store.spec.ts` unit tests (single-use, wrong code, unknown id, expiry, lockout, distinct ids).
- [x] Confirm no frontend (`apps/web`/`apps/backoffice`/`apps/admin`) decodes `pendingToken` itself (grep-confirmed: all three treat it as opaque) - no frontend changes needed.
- [x] Run `apps/api`'s full test suite; confirm green aside from the known pre-existing pollution-class failures.
