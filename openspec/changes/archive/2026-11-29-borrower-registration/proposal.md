# Proposal

## Why

No real borrower registration/sign-up endpoint exists anywhere in this codebase, for any channel. Every real application tested this session runs against exactly two pre-seeded fixture borrowers (`juan`, `carmela`), created once by `apps/api/src/database/seed.ts`, never through any runtime code path. A prior investigation into INT-2 ("branch officer captures a walk-in application") surfaced this as a blocker: a branch-assisted flow would need to fabricate decisioning inputs for a new customer with no real onboarding behind them. The user explicitly chose to build real borrower registration first, as its own foundational initiative, before attempting INT-2 or any other story that needs to create a new borrower at runtime.

## What Changes

- A new real `POST /auth/register` endpoint for the digital borrower channel, creating a real `UserEntity` (role `borrower`, `bcryptjs`-hashed password) and a real `BorrowerProfileEntity` in one transaction.
- `age` is the only self-reported decisioning input. The rest of `BorrowerProfileEntity`'s fields (`bureau`, `stable`, `sanctions`, `defaulted`) are not things a real user would self-report - they are the output of a bureau/eKYC/AML check, which this codebase always represents as a simulated adapter. A new `simulateNewBorrowerProfile()` in `@aim-ready/core` produces realistic values for a brand-new registrant (a "Thin file" bureau tier, zero `yearsAsCustomer`, no sanctions/default hits - there is nothing to check yet), clearly labeled as simulated.
- Database-level email uniqueness (the existing `UserEntity` unique index on `(tenantId, email)`), with a generic, non-enumerating error on collision.
- A new real `/sign-up` screen in `apps/web`, linked from the existing real `/sign-in` screen.
- Issues a real session immediately on success (the same one-step shape a borrower login already returns), landing the new borrower on the real `/my-applications` screen.

## Capabilities

### New Capabilities
(none)

### Modified Capabilities
- `api-auth`: gains a real registration requirement alongside the existing login/session requirements.
- `borrower-portal`: gains a real sign-up screen requirement alongside the existing real sign-in requirement.

## Impact

- `apps/api/src/auth/dto/register.dto.ts` (new), `apps/api/src/auth/auth.service.ts` (`register()`), `apps/api/src/auth/auth.controller.ts` (`POST /auth/register`, public + throttled like login/verify-code), `apps/api/src/auth/auth.module.ts` (registers `BorrowerProfileEntity`).
- `packages/core/src/index.ts`: new `simulateNewBorrowerProfile()` + `NewBorrowerProfile` type.
- `packages/contracts/src/index.ts`: new `registerRequestSchema`/`registerResponseSchema`.
- `apps/web/src/lib/auth.ts` (new real action module), `apps/web/src/app/sign-up/page.tsx` (new), `apps/web/src/proxy.ts` (public path), `apps/web/src/components/shell.tsx` (redirect fix so a real-but-not-simulated session isn't bounced to sign-in).
- No schema migration needed - reuses the existing `UserEntity`/`BorrowerProfileEntity` tables as-is.
- Not touching: the existing simulated `BORROWERS` dict or any simulated post-apply screen (home/loan/offer/inbox) - a newly-registered borrower's real session works with every real screen (`/my-applications`) but not those simulated ones, a known and named limitation (see design.md), not a silent gap. INT-2 (branch-assisted intake) itself remains separate future work that can build on this primitive.
