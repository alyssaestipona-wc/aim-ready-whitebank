# Tasks

## Backend

- [x] 1. Add `attempts: number` to `BookingState` in `apps/api/src/applications/application.entity.ts`.
- [x] 2. `ApplicationsService.submitBooking()`: carry forward `application.booking?.attempts ?? 0` into the new `BookingState` instead of implicitly resetting it.
- [x] 3. `ApplicationsService.checkBooking()`: on a core-banking failure, set `attempts: (application.booking.attempts ?? 0) + 1` in the reverted `BookingState`.
- [x] 4. `CoreBankingService`: add `duplicateCount(tenantId): Promise<number>` — groups `loan_account` by `(tenant_id, application_id)`, counts groups with more than one row.
- [x] 5. `ApplicationsService`: add `bookingExceptions(tenantId): Promise<BookingExceptionItem[]>` — `Booking`-stage applications with `booking.lastFailureReason` set.
- [x] 6. `ApplicationsService`: add `bookingReconciliation(tenantId): Promise<BookingReconciliationView>` — bookings sent (`booking IS NOT NULL`), accounts confirmed (`stage = 'Disbursed'`), open exceptions (count from task 5's query), duplicates detected (`this.coreBanking.duplicateCount(tenantId)`).
- [x] 7. `packages/contracts/src/index.ts`: add `bookingExceptionItemSchema`/`bookingExceptionListResponseSchema` and `bookingReconciliationResponseSchema`.
- [x] 8. `ApplicationsController`: add `GET /applications/booking-exceptions` and `GET /applications/booking-reconciliation`, both `@Roles('ops', 'opssup')`, declared before `GET :id`.
- [x] 9. Jest coverage: attempt-count increments across repeated failures and resets correctly carry forward on resubmit; exceptions queue includes/excludes the right applications; reconciliation counts are correct against a seeded scenario; wrong-role refusal for both new routes.

## Frontend

- [x] 10. `apps/backoffice/src/mock/actions/applications.ts`: add `listBookingExceptions()` and `getBookingReconciliation()` client functions, matching the existing fetch/zod-gate style (e.g. `listApplications`).
- [x] 11. `apps/backoffice/src/app/(console)/live-booking/page.tsx`: add an Exceptions section (error, idempotency key, attempt count, Retry button that resubmits with the existing idempotency key) and a Reconciliation section (the four counts).
- [x] 12. Vitest coverage for the new sections (render, retry action, loading/error states).

## Close-out

- [x] 13. Run `spec-review` against this change's delta and fix any findings.
- [x] 14. Run a fresh-session `code-review` and fix any real findings.
- [x] 15. Archive the change (sync specs) once both reviews are clean and tests pass.
