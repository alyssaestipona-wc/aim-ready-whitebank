# Tasks

- [x] Add `bookingChecklist()` to `apps/api/src/applications/applications.service.ts`: real, read-only, four items (approvals complete, documents signed, KYC valid, disbursement account verified), gated to `Booking`/`Pending checker` stage.
- [x] Add `GET /applications/:id/booking-checklist` route (`apps/api/src/applications/applications.controller.ts`), `@Roles('ops', 'opssup')`.
- [x] Add `bookingChecklistResponseSchema`/`BookingChecklistResponse` to `packages/contracts/src/index.ts`.
- [x] Add `getBookingChecklist()` action to `apps/backoffice/src/mock/actions/applications.ts`.
- [x] Wire `/live-booking` to select a row, fetch its checklist, render pass/fail rows, and gate "Submit for booking" on every item passing.
- [x] Update `apps/backoffice/src/lib/access.ts`: `LANDING.approver` → `live-approvals`, `LANDING.ops`/`opssup` → `live-booking`; remove `approvals` from `RouteKey`/`NAV`; relabel `live-approvals`/`live-booking` (drop "Real "); relabel `booking`/`exceptions` as "(simulated walkthrough)".
- [x] Delete `apps/backoffice/src/app/(console)/approvals/` (confirmed via repo-wide grep: no other reference).
- [x] Fix `apps/backoffice/src/components/nav-icons.tsx`'s `NAV_ICON` map for the removed `approvals` key.
- [x] Update `live-approvals/page.tsx`/`live-booking/page.tsx`'s titles/labels/doc comments to reflect default-landing status.
- [x] Update `apps/backoffice/src/__tests__/sign-in.test.tsx` and `proxy.test.ts` for the new landing routes.
- [x] Update `apps/backoffice/src/__tests__/live-booking.test.tsx` for the new checklist-gated submit flow; add coverage for the gating itself (disabled until selected/passing, tooltip on failure).
- [x] Add `apps/api/src/applications/applications.service.integration.spec.ts` coverage for `bookingChecklist()`: all-pass, KYC-fail, disbursement-fail (read-only, no stage change), pre-Booking-stage refusal.
- [x] Run `apps/backoffice` and `apps/api` full test suites; confirm green (apps/api's known 5-test shared-DB pollution class excepted, confirmed unrelated).
- [x] `pnpm turbo run lint typecheck build` for `backoffice`, `api`, `@aim-ready/contracts`; confirm green.
- [x] `openspec validate --specs`; confirm green.
