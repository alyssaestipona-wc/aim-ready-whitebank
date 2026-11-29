# Design

## Problem

`apps/backoffice/src/lib/access.ts`'s `LANDING` map sent `approver` to
`/approvals` and `ops`/`opssup` to `/booking` - both simulated, in-memory
mock-store screens - even though real, `apps/api`-backed equivalents
(`/live-approvals`, `/live-booking`) already existed as secondary nav items.
WF-7/WF-9/BKG-1..5 were marked `done` in the Lending Tracker on the strength
of those real screens existing, but a user signing in as any of these three
roles never actually reached them by default.

## Approach

### Landing and nav

- `LANDING.approver` → `"live-approvals"`, `LANDING.ops`/`LANDING.opssup` →
  `"live-booking"`.
- `/approvals` is fully retired: deleted (`app/(console)/approvals/`),
  removed from `NAV`/`RouteKey`/`NAV_ICON`. Grepped the repo for any other
  reference - none found, safe to delete outright.
- `/booking` and `/exceptions` are **not** retired. `components/case/
  actions-card.tsx` - part of the still-existing simulated case-detail
  screen, out of this change's scope - links into both internally
  (`/exceptions` when a booking failed, `/booking?case=:id` otherwise).
  Deleting either page would 404 that still-live link. Kept, but relabeled
  "(simulated walkthrough)" in the sidebar so they read as the legacy path,
  and no longer anyone's default landing.
- `live-approvals`/`live-booking`'s nav labels and page titles drop "Real "
  now that they're each role's primary screen, not a secondary alternative.

### Pre-booking checklist (BKG-1's missing AC)

Auditing `/live-booking` against BKG-1's full AC surfaced a second, deeper
gap: the simulated `/booking` screen shows a real pass/fail checklist UI
gating its submit button (`checklist()` in `mock/actions/cases.ts`), but two
of its four items are hardcoded `true` - never actually checked. `/live-
booking` had no pre-flight checklist at all; it submits and only surfaces a
failure via toast afterward. The real backend (`submitBooking()`) already
enforces every item correctly (KYC validity, disbursement-account
verification, and implicitly approvals-complete/documents-signed via the
stage machine itself) - this change exposes those same checks read-only,
before submission, via a new `bookingChecklist()` service method:

- "Approvals complete": `application.decision.outcome === 'approve'`.
- "Documents signed": both `CLOSING_SIGNATURE_ITEM_IDS` items have status
  `'Signed'` (always true once stage is reachable - see below).
- "KYC valid within 12 months": the same `isKycValid(borrower.createdAt)`
  check `submitBooking()` already runs.
- "Disbursement account verified": the same `coreBanking
  .verifyDisbursementAccount()` call `submitBooking()` already runs - a
  pure read with no side effects (confirmed: it only reads tenant config
  and computes a deterministic result).

Gated to `Booking`/`Pending checker` stage only (matching when the checklist
is meaningful) - before `Booking` stage, "approvals complete"/"documents
signed" are definitionally false since nothing has produced that stage
transition yet, which would just restate the stage machine rather than
reveal anything new; after `Pending checker`, it's moot.

"Documents signed" and "approvals complete" are **not independently
reachable as failing** through this service's own code paths: the only way
to reach `Booking` stage is via `decide()`'s approve path or `signClosing
Documents()`'s all-signed path, so both are always true by the time the
checklist is even queryable. They're included anyway because BKG-1's AC
names them explicitly and a future stage-machine change could make them
meaningfully checkable; this mirrors `submitBooking()`'s own docstring
making the same observation.

### UI

`/live-booking` gains `selectedId`/`checklist` state: selecting a `Booking`-
stage row fetches its checklist (new `GET /applications/:id/booking-
checklist`, `@Roles('ops', 'opssup')`) and renders it with the same
`RuleRow`/`Section` components the simulated screen uses, for visual
consistency. "Submit for booking" is disabled until the selected row's
checklist is loaded and every item passes, with a `title` tooltip naming
the gap (mirroring the simulated screen's own `title={... "Complete every
checklist item first"}` pattern).

## Alternatives considered

- **Retire `/booking`/`/exceptions` too, and fix `actions-card.tsx`'s links
  to point at `/live-booking`.** Rejected for this change: `/live-booking`'s
  data is real `apps/api` applications: a simulated case's id has no
  corresponding real record, so redirecting a simulated case's "Open
  booking checklist" action there would be a broken link dressed as a
  working one, not a fix. Fully converting the simulated case-detail
  screen to the real backend is a separate, larger change, out of this
  one's scope.
- **Build a new, separate pre-booking-checklist screen/modal.** Rejected:
  the simulated screen's own in-place "select a row, see its checklist
  below" layout already reads naturally and needs no new screen; porting
  the same shape to `/live-booking` keeps the UI pattern consistent across
  both.
