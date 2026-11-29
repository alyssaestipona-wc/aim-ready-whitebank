# Proposal

## Why

A live end-to-end simulation of both MVP golden flows just found a real bug: the real pre-booking checklist's "Approvals complete" item checks `application.decision.outcome === 'approve'` - the ORIGINAL automated decision pipeline's result. That field is never updated by `recommend()`/`decide()` and stays `'refer'` forever once a human reviews a case. So this checklist item shows a false "No approved offer" for every booking that went through officer-recommend/approver-decide review - not just the ones that failed to get approved, but every single one that genuinely *was* approved by a human rather than straight-through automation. Confirmed advisory-only (`submitBooking()`'s own separate enforcement is correct and unaffected), but it's a real, misleading false negative shown to loan-ops staff on a significant share of real bookings.

## What Changes

- `ApplicationsService.bookingChecklist()`'s "Approvals complete" item now checks `application.decision.grade != null` instead of `application.decision.outcome === 'approve'`. A case that reaches this method's own earlier stage guard (`Booking`/`Pending checker`) has, by the stage machine's own construction, already passed through `Offer` with a real grade - via either a straight-through auto-approve or a human officer-recommend + approver-decide approval - so this is the correct, stage-machine-backed signal, not the pipeline's own stale `outcome` field.
- The item's displayed value now shows the actually-approved amount/tenor (`application.recommendation?.amount ?? application.amount`, the same fallback already used elsewhere in this file for the identical reason - e.g. `disclosureForBorrower()`, `acceptOffer()`) instead of always the originally-requested figures, which could differ after an officer/approver override.
- A new regression test proves a human-reviewed, override-approved booking (not a straight-through auto-approval) now correctly reports `Approvals complete: true` with the approved (not originally-requested) figures.

No new scope, no role/RBAC change, no schema change, no API contract change - this is a pure correctness fix to an existing advisory read, already implemented and verified (`apps/api` test suite 350/350, twice in a row with no DB reset in between).

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

- `staff-console`: the real pre-booking checklist requirement (the one specifying "approvals complete, documents signed, KYC valid within 12 months, disbursement account verified") gets a clarifying scenario stating that a human-reviewed approval must be recognized the same as a straight-through auto-approval - closing the gap this bug exploited, so it can't silently regress.

## Impact

- `apps/api/src/applications/applications.service.ts` (`bookingChecklist()` only - no other method touched).
- `apps/api/src/applications/applications.service.integration.spec.ts` (one new regression test, plus its fixture emails added to the existing cleanup list).
- No schema, migration, API contract, or `packages/contracts` change. No RBAC/role change - this is a read-only advisory item every role that could already see the booking checklist (`ops`, `opssup`) still sees the same way, just correctly now.
