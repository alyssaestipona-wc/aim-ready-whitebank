# Proposal

## Why

WF-7/WF-9 (approver review and decide, core MVP) and BKG-1..5 (booking and
disbursement, core MVP) were marked `done` in the Lending Tracker because
real, `apps/api`-backed screens (`/live-approvals`, `/live-booking`) exist -
but the `approver`, `ops` and `opssup` roles still *land by default* on the
original simulated screens (`/approvals`, `/booking`), which read from the
in-memory mock engine, not the real backend. A user signing in as any of
these roles experiences the simulated walkthrough first, not the real
MVP functionality the tracker credits them for.

This mirrors the exact gap already found and fixed for WF-1 (`/queues` vs
`/live-applications`, a parallel change) - a real screen was built, but
never made the thing a user actually reaches.

Separately, auditing `/live-booking` against BKG-1's full AC found it is
missing the pre-booking checklist's pass/fail visibility entirely (it
submits and only shows an error after the fact) - the simulated `/booking`
screen's own checklist UI has this, though two of its four items are
hardcoded `true` and never really checked. The real backend
(`submitBooking()`) already enforces every item correctly server-side; this
change exposes those same real checks read-only, before submission, closing
BKG-1's literal AC rather than leaving it as a submit-and-see interaction.

## What Changes

- `approver` now lands on `/live-approvals` by default; `ops`/`opssup` now
  land on `/live-booking` by default.
- The simulated `/approvals` screen is retired (deleted) - nothing else in
  the codebase links to it.
- The simulated `/booking` and `/exceptions` screens are **kept, not
  retired** - the still-existing simulated case-detail screen's own
  booking-stage action (`components/case/actions-card.tsx`) links into them
  internally, and deleting them would break that still-live simulated flow,
  which is out of this change's scope. They are relabeled in the sidebar
  ("... (simulated walkthrough)") so they read as the legacy path, not a
  competing real option, and are no longer any role's default landing.
- New `GET /applications/:id/booking-checklist` (apps/api), read-only,
  returning the same four checklist items (approvals complete, documents
  signed, KYC valid, disbursement account verified) that `submitBooking()`
  itself enforces - computed live, no side effects.
- `/live-booking` now shows this checklist when a `Booking`-stage row is
  selected, and gates "Submit for booking" on every item passing, with a
  tooltip naming what's outstanding when it doesn't.

## Capabilities

### Modified Capabilities
- `staff-console`: approver/ops/opssup default landing changes to the real
  screens; the real booking queue requirement gains the pre-booking
  checklist's real, visible pass/fail state.

## Impact

- `apps/backoffice/src/lib/access.ts` (`LANDING`, `NAV`, `RouteKey`)
- `apps/backoffice/src/app/(console)/approvals/` (deleted)
- `apps/backoffice/src/app/(console)/live-approvals/page.tsx`,
  `live-booking/page.tsx` (relabeled; live-booking gains the checklist UI)
- `apps/backoffice/src/components/nav-icons.tsx`
- `apps/api/src/applications/applications.service.ts`,
  `applications.controller.ts` (new `bookingChecklist()` method/route)
- `packages/contracts/src/index.ts` (new `bookingChecklistResponseSchema`)
- `apps/backoffice/src/mock/actions/applications.ts` (new
  `getBookingChecklist()`)
- Test files: `sign-in.test.tsx`, `proxy.test.ts`, `live-booking.test.tsx`
  (apps/backoffice); `applications.service.integration.spec.ts` (apps/api)
