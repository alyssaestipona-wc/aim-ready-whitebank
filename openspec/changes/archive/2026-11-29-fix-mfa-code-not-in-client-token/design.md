# Design

## Problem

`pendingTokenPayloadSchema` (packages/contracts) included `code: z.string().length(6)` as a token claim. `TokenService`'s tokens are HMAC-signed JWTs (`encode()`/`decode()` in `token.service.ts`) - signed, not encrypted. Signing proves integrity (the payload wasn't tampered with), not confidentiality. Anyone holding `pendingToken` can split it on `.`, base64url-decode the middle segment, and read `code` directly - no secret needed. `verify-code` then only compared the submitted code against this same recoverable value.

## Approach

Move the code out of any client-held artifact entirely.

- New `PendingLoginStore` (`apps/api/src/auth/pending-login.store.ts`), an in-memory, per-process `Map<pendingId, entry>`. `create(claims)` generates a random `pendingId` (`crypto.randomUUID()`) and the six-digit code, stores `{...claims, code, attempts: 0, expiresAt}`, and returns `{pendingId, code}`. `consume(pendingId, code)` looks the entry up, checks expiry, compares the code, and on success deletes the entry and returns the claims (single-use); on mismatch it increments an attempt counter and deletes the entry outright once a 5-attempt cap is hit (brute-force containment within the existing 5-minute TTL window).
- `pendingTokenPayloadSchema` now carries only `{pendingId, iat, exp}` - no claims that were only there for the client to carry back (`sub`/`tenantId`/`appScope`/`role`/`email`/`code`), since `PendingLoginStore.consume()` returns all of that from its own entry once the code is confirmed.
- `AuthService.login()` calls `pendingLogins.create(...)` instead of generating a code inline and signing it into the token; `verifyCode()` calls `pendingLogins.consume(pending.pendingId, dto.code)` instead of comparing against a token-embedded `code` field.
- `devCode` in the login response is unaffected - it is still the server-generated code, just now sourced from the store's return value instead of a local variable that also went into the token.

## Why in-memory, not persisted

This build is explicitly single-instance (see existing simulated-adapter and mock-data-only ADRs for this same rationale elsewhere in the codebase); a 5-minute TTL means a process restart mid-login is equivalent to the code simply expiring, which the flow already handles as an ordinary "expired, log in again" case. A persisted entity/migration would be over-engineering for a short-lived, single-process credential.

## Why the client-visible token shape can drop sub/tenantId/role/email

Every consumer of `pendingToken` (`apps/web`, `apps/backoffice`, `apps/admin`'s sign-in flows) only ever passes it through opaquely between the login and verify-code calls - none of the three decode it or read any field from it. Confirmed by grep across all three apps' `src/`.

## Alternatives considered

- **Encrypt the code within the token (JWE instead of JWS).** Rejected: adds a second crypto primitive and key-management surface for no benefit over simply not shipping the secret to the client at all.
- **Keep the code in the token but hash it, compare hashes.** Rejected: a hash of a 6-digit code is still brute-forceable offline in microseconds (only 1,000,000 possibilities); the point is to never let the client hold anything equivalent to the code, not to slow down guessing it.
