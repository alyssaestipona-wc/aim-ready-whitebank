# Proposal

## Why

Epic 7 (Booking & Disbursement) is entirely unbuilt. `ApplicationStage` already
anticipates `Booking` and `Disbursed` (reachable today via the real
Documentation e-sign flow), but nothing transitions an application out of
`Booking` — there is no loan account, no maker-checker booking action, and no
core-banking read/write adapter anywhere in the codebase. Per P2 ("core owns
the booked loan account... read live from core, never duplicated"), lending
and core banking must stay on separate sides of a clear line, and every
external system this platform touches ships a simulated adapter (P3 / the
bureau, eKYC, AML precedent already set by `TenantConfigService`). This change
builds that adapter and the maker-checker booking workflow on top of it,
closing the single largest fully-unbuilt core epic.

## What Changes

- New simulated core-banking adapter: a `LoanAccountEntity` (one per booked
  application) and a `CoreBankingService` with a write side (`createAccount`,
  simulating account creation with a configurable simulated-failure mode) and
  read side (`getAccount`/`getSchedule`/`getTransactions`, schedule and
  transactions computed on read from `packages/core`'s existing
  `monthlyPayment()`/`disclosure()` math — never persisted as a second source
  of truth).
- `ApplicationStage` gains a new `Pending checker` value, between `Booking`
  and `Disbursed`.
- New maker-checker booking actions on the applications API:
  - `POST /applications/:id/submit-booking` (`ops` role) — pre-booking
    checklist gate, idempotency key, `Booking` → `Pending checker`.
  - `PATCH /applications/:id/check-booking` (`opssup` role) — refuses the
    original submitter acting as their own checker; on success, creates the
    core-banking account and advances to `Disbursed`; on simulated
    core-banking failure, records the failure reason and reverts to
    `Booking` (the minimal exceptions-queue behavior).
- Pre-booking checklist (BKG-1): checked conditions are approvals-complete
  and documents-signed, both already real facts on the application. KYC
  validity and disbursement-account verification have no real backing data
  anywhere in the system and are explicit non-goals this round (see below).
- Disbursement destination (BKG-5) is the borrower's own account only;
  split/third-party disbursement (secured/home-loan shape) is out of scope.
  No real bank-account number exists anywhere in this codebase, so the
  recorded destination is a simulated, deterministic placeholder derived
  from the borrower's id (same style as `simulateNewBorrowerProfile()`'s
  other simulated fields) - never a value the caller supplies, and never
  presented as a verified, real account number.
- New real backoffice screen for `ops`/`opssup` staff to submit and check
  bookings, reusing existing shared UI primitives (`bits.tsx`).
- Every submit/check call is audit-logged against the acting staff member's
  id only — never the borrower's email or name.

**Non-goals (explicit, this round):**
- KYC-validity-within-12-months tracking (no real KYC-validity data exists).
- Disbursement-account verification/ownership-matching (no real backing data).
- Split or third-party disbursement destinations (needs Epic 6 Collateral,
  entirely unbuilt).
- Any borrower-facing live-loan view (Epic 8's SS-3) — planned as the
  immediate next slice, reusing this adapter's read side; not part of this
  change.
- A full exceptions-queue workflow screen beyond the single
  revert-with-reason behavior that `check-booking` already produces.

## Capabilities

### New Capabilities
- `core-banking`: the simulated core-banking adapter — the loan account
  system of record once a loan is booked, and the read/write boundary
  lending talks through (never duplicates balance/schedule/transaction data).

### Modified Capabilities
- `application-intake`: adds the maker-checker booking actions
  (`submit-booking`, `check-booking`), the `Pending checker` stage, the
  pre-booking checklist gate, and audit logging for both actions. The audit
  logging follows the same pattern `branch-assisted-intake` and
  `segregation-of-duties-screen` already established (business-outcome audit
  requirements declared under the owning capability's own delta, reusing the
  existing generic `AuditLogService`) - `audit-log`'s own capability is not
  touched, consistent with both of those prior changes.
- `staff-console`: adds a real booking queue screen for `ops`/`opssup` roles.
- `admin-console`: adds a `core_banking_down` toggle to the existing real
  Decisioning controls screen, alongside the kill switch and bureau-down
  flag it already shows (DEC-7's established pattern).

## Impact

- `apps/api/src/core-banking/` (new module): `LoanAccountEntity`, migration,
  `CoreBankingService`.
- `apps/api/src/applications/`: `application.entity.ts` (`ApplicationStage`
  union), `applications.service.ts` (two new actions, reusing the
  conditional-UPDATE optimistic-concurrency pattern), `applications.controller.ts`,
  role-enforcement e2e table.
- `packages/contracts`: new request/response schemas for the two actions and
  the core-banking read shapes.
- `apps/backoffice`: new booking queue screen.
- No changes to credit policy, decision bands, or scoring — out of scope for
  this change.
- RBAC: affects `ops` (new maker action) and `opssup` (new checker action)
  roles only; no other role's visibility changes.
- Maker-checker: enforced server-side (same-actor refusal), per P1/P3.
