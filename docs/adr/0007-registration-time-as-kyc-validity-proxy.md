# 7. Registration time stands in for KYC-validity until a real re-verification flow exists

## Status
Accepted.

## Context
BKG-1's pre-booking checklist requires the borrower's KYC to be valid
within the last 12 months. No real KYC-validity event (an initial
check, a periodic re-verification) exists anywhere in this system as its
own tracked fact — `simulateNewBorrowerProfile()` runs once, at
registration, and nothing re-runs or re-verifies it afterward.
`UserEntity.createdAt` already exists for every borrower and is the one
real moment eKYC conceptually happens today. This change uses it directly
as the KYC-validity gate for `submitBooking()`, rather than adding a new
`kycVerifiedAt` column that would, for every borrower in the system today,
simply duplicate `createdAt`.

## Decision
- **A compliance-adjacent gate may be satisfied by an existing real field
  when no dedicated field for the concept exists yet, as long as the
  approximation is named explicitly as such** — both in the requirement
  text itself ("the point at which real eKYC happens") and in code
  comments at the point of use, never presented as a stronger guarantee
  than it is.
- **A dedicated field is added only once a real event exists to populate
  it** — e.g. a future KYC re-verification flow would introduce its own
  `kycVerifiedAt` (or similar) column and this gate would switch to
  reading that instead; adding the column now, before any such flow
  exists, would be speculative schema, not a real improvement.

## Consequences
- Any future change that adds a real KYC re-verification flow should
  update `isKycValid()` (`apps/api/src/applications/applications.service.ts`)
  to read the new, more precise field, and should update the
  `real-booking-kyc-validity` spec delta's requirement text accordingly —
  this ADR's approximation is explicitly provisional, not a permanent
  design choice.
- A future reviewer encountering another compliance-adjacent gate backed
  by a general-purpose timestamp (not a dedicated field for that exact
  concept) can point to this ADR as precedent for when that's an honest
  simplification versus when it would be mislabeling.
