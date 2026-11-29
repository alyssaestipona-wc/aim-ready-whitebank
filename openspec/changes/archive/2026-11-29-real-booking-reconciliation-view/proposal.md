# Proposal

## Why

BKG-4 ("Route failed bookings to an exceptions queue") shipped its core maker-checker failure-handling in `real-booking-and-disbursement`: a failed `checkBooking()` call records the reason and reverts the application to `Booking` so it's eligible for resubmission. What's still missing is BKG-4's own two remaining acceptance criteria: a dedicated exceptions view (error, idempotency key, attempt count, retry action) and a reconciliation view (bookings sent, accounts confirmed, open exceptions, duplicates detected). Today the only screen showing these is `apps/backoffice/src/app/(console)/exceptions/page.tsx`, which is 100% simulated — it reads the mock store (`ctx.s.apps`), not `apps/api`. This change closes that gap with a real, non-simulated exceptions + reconciliation view, the last piece of BKG-4 and the last blocking gap in Epic 7 (Booking & Disbursement) for MVP.

## What Changes

- Add an `attempts` counter to the existing `BookingState` (apps/api), incremented each time `checkBooking()` hits a core-banking failure, preserved across resubmission/retry.
- Add `GET /applications/booking-exceptions` (roles: `ops`, `opssup`): lists `Booking`-stage applications currently carrying a recorded failure reason, with idempotency key, failure reason, and attempt count (plus product, amount, and tenor for display — see the spec delta for the exact contract shape).
- Add `GET /applications/booking-reconciliation` (roles: `ops`, `opssup`): returns real, live-computed counts — bookings sent, accounts confirmed (Disbursed), open exceptions, and duplicates detected (a structural invariant of `LoanAccountEntity`'s unique `(tenantId, applicationId)` index, computed by query, never hardcoded).
- Extend the existing real `/live-booking` backoffice screen with an Exceptions section (reusing the stored idempotency key on retry, per BKG-3) and a Reconciliation section, replacing the simulated `/exceptions` screen's remaining real-MVP purpose. The simulated `/exceptions` screen itself is left as-is (out of scope — it serves the separate simulated demo walkthrough, not this real slice).
- No new external dependency, no new entity: this is pure aggregation over `ApplicationEntity.booking` and `LoanAccountEntity`, both already real.

## Capabilities

### Modified Capabilities
- `application-intake`: "A different loan operations user must check a submitted booking" gains the attempt-count field; a new requirement, "Loan operations can view booking exceptions and reconciliation counts," is added.
- `staff-console`: "Real booking queue screen for loan operations" gains an exceptions section and a reconciliation section.
- `core-banking`: a new requirement, "A tenant's duplicate-account count is queryable," is added — the adapter-level read the reconciliation view's "duplicates detected" count delegates to.

## Impact

- `apps/api/src/applications/application.entity.ts` — `BookingState` gains `attempts: number`.
- `apps/api/src/applications/applications.service.ts` — `checkBooking()` increments `attempts` on failure; `submitBooking()` preserves it across resubmission; two new read methods.
- `apps/api/src/applications/applications.controller.ts` — two new `GET` routes, declared before `GET :id` per the existing pattern.
- `apps/api/src/core-banking/core-banking.service.ts` — one new read method (`duplicateCount`) reusing the existing `loanAccounts` repository.
- `packages/contracts/src/index.ts` — two new response schemas (API-surface addition, no existing schema changed).
- `apps/backoffice/src/mock/actions/applications.ts` — two new client functions, same existing fetch/zod-gate style.
- `apps/backoffice/src/app/(console)/live-booking/page.tsx` — new Exceptions and Reconciliation sections.
- Roles affected: `ops`, `opssup` (loan operations and loan operations supervisor) gain read access to the new routes; no other role's visibility changes.
- Not a credit-policy, decisioning, or external-adapter change; maker-checker is unaffected (this only surfaces already-recorded failure state, it does not re-decide or re-book anything).
