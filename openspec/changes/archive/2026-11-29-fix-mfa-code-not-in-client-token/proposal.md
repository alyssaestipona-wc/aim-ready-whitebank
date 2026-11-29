# Proposal: MFA code must never be recoverable from a client-held token

## What

Stop embedding the staff/admin two-step verification code as a plaintext
claim inside `pendingToken`. The token is only HMAC-signed, not encrypted,
so any holder of the token (the legitimate client, or anything that
intercepts it) can base64url-decode its payload with no secret and read the
code directly - defeating the second factor in production, not just dev.
Generate and store the code server-side only, keyed by an opaque
`pendingId` that `pendingToken` carries instead.

## Why

A whole-app bug scan found this as the most severe finding of the sweep:
`apps/api/src/auth/auth.service.ts` + `apps/api/src/auth/token.service.ts`
signed the code into the token's own payload. Since the signature only
proves the token wasn't tampered with - it does not hide the payload - the
code was fully recoverable without the signing secret. This is a real
production vulnerability, not a theoretical one: `devCode` is correctly
gated on non-production, but the real code was never actually hidden from
a client holding the real `pendingToken`.

## Scope

In scope: `apps/api/src/auth/auth.service.ts`, `token.service.ts`, a new
`PendingLoginStore`, and `packages/contracts`' `pendingTokenPayloadSchema`.

Out of scope: the invite/claim-account flow (PLT-4/PLT-5, already deferred
elsewhere), session-cookie storage on the frontends (a separate finding
from the same scan, not addressed by this change), and any multi-instance/
distributed deployment concern (the store is in-memory and per-process,
matching this build's existing single-instance deployment model).

## Non-goals

Does not change the six-digit code's format, the 5-minute TTL, or the
existing `devCode` dev-convenience response field. Does not add a new
persistent entity/migration - the store is in-memory, consistent with the
code step's own short lifetime.
