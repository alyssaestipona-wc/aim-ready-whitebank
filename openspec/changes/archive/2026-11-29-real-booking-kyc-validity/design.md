# Design

## Context

`submitBooking()` (`apps/api/src/applications/applications.service.ts`
~line 2517) currently only gates on `application.stage === 'Booking'` -
no KYC-validity check. `ApplicationsService` already injects `users:
Repository<UserEntity>` (used by `consentRecords()`). `UserEntity.createdAt`
(`apps/api/src/users/user.entity.ts`) is the borrower's real registration
timestamp. See proposal.md - Why, Non-goals.

## Goals / Non-Goals

**Goals:** close BKG-1's KYC-validity checklist condition with a real,
if approximate, data point.

**Non-Goals:** disbursement-account verification, split/third-party
disbursement (both still blocked, unchanged).

## Decisions

**`createdAt` as the KYC-validity proxy, not a new field** - registration
is the one real moment eKYC conceptually happens in this system
(`simulateNewBorrowerProfile()` runs at registration); a dedicated
"KYC completed at" timestamp would just duplicate `createdAt` for every
borrower that exists today, since no re-verification flow exists.
Alternative considered: adding a new `kycVerifiedAt` column - rejected as
needless duplication until a real re-verification flow exists to justify
a field distinct from registration time.

**12 months computed inline**, same style as the booking-and-disbursement
change's own date math, not a new tenant-config value - matches this
checklist condition's own tracker wording ("KYC valid within 12 months")
literally; making it tenant-configurable is a natural but separate future
change, not required to close this gap honestly.

## Risks / Trade-offs

- [`createdAt` is registration time, not a real "last verified" event -
  an approximation] → Explicitly named as such in the requirement text
  itself ("the point at which real eKYC happens"), not presented as a
  stronger guarantee than it is.

**Worth an ADR**: treating registration time as a proxy for a compliance
gate (KYC validity) is a reusable pattern, not a one-off implementation
detail - record it in `docs/adr/` during implementation, same as
ADR-0006's comparably narrow-scoped decision.
