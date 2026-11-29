# Proposal

## Why

BKG-1's pre-booking checklist (Epic 7, core/non-stretch) only checks
approvals-complete and documents-signed (both already real, via stage
gating) — its KYC-validity-within-12-months condition was explicitly
named a non-goal when `real-booking-and-disbursement` shipped, since no
real KYC-validity data existed. A real, honest proxy does exist: a
borrower's `UserEntity.createdAt` (their real registration timestamp,
when eKYC conceptually happens) already exists for every borrower. This
change closes that one remaining checklist condition.

## What Changes

- `submitBooking()` additionally refuses (naming the reason) when the
  borrower's `UserEntity.createdAt` is more than 12 months before now -
  i.e. the pre-booking checklist now has a real, if approximate, KYC-
  validity gate, not just approvals/documents.

**Non-goals (unchanged from the archived `real-booking-and-disbursement`
change):** disbursement-account verification (BKG-1's other remaining
checklist item - still no real bank-account data exists) and split/
third-party disbursement destinations (BKG-5 - still Epic 6/Collateral-
dependent, unbuilt). Neither is touched by this change.

## Capabilities

### Modified Capabilities
- `application-intake`: adds the KYC-validity condition to the existing
  `submitBooking()` requirement.

## Impact

- `apps/api/src/applications/applications.service.ts`: `submitBooking()`
  gains one additional check, reading the borrower's `UserEntity.createdAt`
  (already injected - `users` repository already exists on
  `ApplicationsService`).
- No schema change (reuses an existing column).
- No RBAC change.
