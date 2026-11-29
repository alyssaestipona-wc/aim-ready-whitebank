# Design

## Context

`ApplicationStage` already includes `Booking` (reachable via the real
Documentation e-sign flow) and `Disbursed` (pre-anticipated, unused). Nothing
transitions out of `Booking` today. No loan/account/ledger entity exists
anywhere in `apps/api/src`. `writeDocumentsAndStage()`
(`apps/api/src/applications/applications.service.ts`) establishes the
race-safe pattern every prior stage transition in this codebase reuses: a
single conditional `UPDATE ... WHERE id=:id AND stage=:from AND <guard>`,
`affected !== 1` ⇒ refused. `TenantConfigEntity` establishes the pattern for a
per-tenant simulated-failure toggle (`killSwitch`, `bureauDown`) that `decide()`
reads live. `packages/core`'s `monthlyPayment()`/`disclosure()` are the real,
already-shared repayment math (used by DOC-5's disclosure preview and the
simulated console's `repaymentSchedule()`).

See proposal.md - Why, Non-goals.

## Goals / Non-Goals

**Goals:**
- A real, simulated core-banking adapter that is the single source of truth
  for a booked loan account's balance, schedule, and transactions (P2).
- A real maker-checker booking workflow reusing every established pattern in
  this codebase (conditional-UPDATE stage transitions, tenant-config-backed
  simulated failure, audit logging by actor id only).

**Non-Goals:**
- A real external core-banking integration (always simulated, per the
  adapter-isolation principle already set for bureau/eKYC).
- Any borrower-facing read screen (SS-3, next slice).
- A general-purpose idempotency-key framework; this reuses the narrow,
  existing per-write pattern (a stored key column, not a shared middleware).

## Decisions

**New module `apps/api/src/core-banking/`, not fields on `ApplicationEntity`.**
A real core-banking system is a separate system of record in production
(P2). A separate `LoanAccountEntity` + `CoreBankingService` is the honest
shape even in simulated form, and mirrors the existing
`TenantConfigEntity`/`TenantConfigService` adapter-isolation precedent.
Alternative considered: adding `loanAccount` jsonb fields directly to
`ApplicationEntity` (less code) - rejected, since it blurs the P2 boundary
this change exists to establish, and SS-3 (the next slice) needs a clean
read surface to extend, not an ad-hoc application field.

**Simulated failure via a `core_banking_down` tenant-config flag**, exactly
like `bureauDown`. `CoreBankingService.createAccount()` checks it first and
returns a typed failure instead of calling into the (simulated) write path.
Exposed the same way `killSwitch`/`bureauDown` already are: a new optional
field on `UpdateTenantConfigDto`, read/written by the existing
`TenantConfigService.get()`/`set()` and the existing admin-only
`GET`/`PATCH /tenant-config` routes (`@Roles('admin')`), with a toggle added
to the real Decisioning controls screen in `apps/admin` (confirm-gated, same
as the kill switch and bureau-down flag it sits beside) - not a new route or
screen. Alternative considered: a random/timed failure injector (closer to
the mock console's `coreFailNext`) - rejected for this slice; a deterministic,
toggleable flag is easier to test and matches this codebase's own established
convention more closely than the console prototype's.

**`disbTo` is a simulated, deterministic placeholder**, not a real captured
bank-account number (none exists anywhere in this codebase - see proposal.md
Non-goals on disbursement-account verification). It is generated the same
way `simulateNewBorrowerProfile()` generates other simulated fields: a fixed
format derived from the borrower's own id (e.g. `SIM-{borrowerId}`),
deterministic and reproducible, never a value the caller supplies.

**`Pending checker` added to the real `ApplicationStage` union**, between
`Booking` and `Disbursed`. The duplicate-open-application guard is the
explicit `OPEN_STAGES` allowlist in `applications.service.ts` (`Review`,
`Info requested`, `Approval`, `Offer`, `Documentation`, `Booking`), not a
denylist of terminal stages - so `'Pending checker'` must be added to that
array as its own task; it does not become open automatically just by
joining the `ApplicationStage` union.

**Idempotency via a stored key column on the application row** (e.g.
`bookingIdempotencyKey`), checked by `submitBooking()` before writing:
matching key on an already-`Pending checker` application ⇒ no-op success.
Mirrors the narrow, per-feature pattern this codebase already uses rather
than introducing new shared middleware.

**Same-actor refusal for `check-booking`** by storing the submitting user's
id alongside the idempotency key and comparing it to the checking session's
id - the same shape as `decide()`'s existing self-approval refusal, not a
new mechanism.

**Roles: `ops` submits, `opssup` checks.** These are real entries in
`staffRoleSchema` already (`packages/contracts/src/index.ts`); no schema
change needed.

## Risks / Trade-offs

- [Pre-booking checklist only checks 2 of 4 conceptual conditions
  (KYC-validity and account-verification have no real backing data)] →
  Mitigated by stating this plainly as a non-goal in both proposal and spec
  scenarios, rather than faking a check against data that doesn't exist.
- [A single simulated-failure flag is coarser than the mock console's
  randomized `coreFailNext`] → Acceptable for this slice: it still fully
  exercises the revert-and-retry path end to end; a richer failure-injection
  model can be added later without a spec change (it is an implementation
  detail of `CoreBankingService`).
- [Schedule/transactions computed on every read rather than cached] →
  Intentional per P2; acceptable cost given `monthlyPayment()`/`disclosure()`
  are cheap, pure functions already used this way elsewhere.

## Migration Plan

New TypeORM migration: `loan_account` table (id, application_id FK, tenant_id,
loan_no, principal, tenor, monthly_payment, disbursed_at, disb_to, status) and
a `core_banking_down` boolean column (default `false`) added to
`tenant_config`, mirroring `kill_switch`/`bureau_down`'s own migration shape.
Additive only; no backfill needed (no existing application has reached
`Booking` with real data before this change, since nothing previously acted
on that stage). Rollback: drop both via a down-migration; no data loss risk
since the feature is net-new.
