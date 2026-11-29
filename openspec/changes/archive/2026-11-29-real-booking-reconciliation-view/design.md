# Design

## Context

`real-booking-and-disbursement` (archived) already built the real maker-checker booking flow: `submitBooking()`, `checkBooking()`, `BookingState` (idempotency key, submitter, submission time, last failure reason), and `CoreBankingService.createAccount()` with a per-application uniqueness guarantee (`LoanAccountEntity`'s `(tenantId, applicationId)` unique index — a retry can never create a second account). BKG-4's AC asked for an exceptions queue (error, idempotency key, attempt count, retry action) and a reconciliation view (bookings sent, accounts confirmed, open exceptions, duplicates detected). Neither was built for real; only a simulated version exists at `apps/backoffice/src/app/(console)/exceptions/page.tsx`, reading the mock store.

## Goals / Non-Goals

- Goal: surface the already-real booking-failure state (recorded by the existing `checkBooking()`) in a real screen, plus one new field (`attempts`) needed to satisfy the AC.
- Goal: compute reconciliation counts live, from real stored data, including "duplicates detected" — computed as a real query against `LoanAccountEntity`, not a hardcoded `0`.
- Non-goal: changing `checkBooking()`'s failure-handling behavior, retry eligibility rules, or the idempotency-key no-op logic in `submitBooking()` — all already correct and shipped.
- Non-goal: touching the simulated `/exceptions` screen — it serves the separate simulated walkthrough and is unaffected.
- Non-goal: a scheduled/cron reconciliation job. The AC's "refreshed daily" is satisfied by a view that computes fresh counts on every load; nothing in this codebase runs scheduled jobs today, so introducing one here would be a new pattern this slice doesn't need.

## Decisions

- **`attempts` lives on `BookingState`, incremented only on failure.** `submitBooking()` already fully replaces `booking` on every (re)submission; it now carries the previous `attempts` value forward (`application.booking?.attempts ?? 0`) instead of starting over at 0, so attempts counts failures across the lifetime of a case, not just since the last submit.
- **Retry reuses the existing idempotency key at the client, not a new backend code path.** `submitBooking()` already accepts a caller-supplied idempotency key and already no-ops safely on a repeat. The only change needed is that the *retry* action (new, exceptions-queue-specific) resends the application's own stored key instead of generating a fresh one — a frontend behavior distinction between "first submit" (always a new key) and "retry an exception" (always the existing key). This satisfies BKG-3's "a retry reuses the same idempotency key" at the point that previously didn't (the generic `/live-booking` "Submit for booking" button, which always minted a new key, including when re-clicked on a reverted application).
- **Duplicates detected is a real query, not a literal.** Even though `LoanAccountEntity`'s unique index makes a duplicate structurally impossible, the count is computed by grouping `loan_account` rows by `(tenant_id, application_id)` and counting groups with more than one row. This will always return `0` in practice, but it is an honest assertion of the real invariant (consistent with this build's rule that nothing simulated is ever faked), not a cosmetic hardcode, and it would surface a real problem if the invariant were ever broken by a future migration.
- **New reads live on `ApplicationsService` (exceptions, reconciliation's own counts) and `CoreBankingService` (duplicate count)**, matching each service's existing repository ownership — `ApplicationsService` already owns `ApplicationEntity`; `CoreBankingService` already owns `LoanAccountEntity`. No new repository injection across capability boundaries.
- **New routes follow the existing `segregation-of-duties`/`consent-records` pattern**: declared in the controller before the `:id` wildcard route, each role-gated with `@Roles(...)`.
- **Contracts addition, not modification**: two new response schemas in `packages/contracts`; no existing schema's shape changes, so no consumer of the existing `StaffApplicationListItem`/`SubmitBookingDto` contracts is affected.

## Risks / Trade-offs

- Minor: `attempts` has no upper bound or alerting threshold. Out of scope here — BKG-4's AC asks only that the count be visible, not that it trigger an escalation; a future story can add that if needed.

## Migration Plan

None. `attempts` is a new field inside an existing nullable `jsonb` column (`BookingState`); no column migration is needed, and existing rows with `booking: null` or a pre-existing `BookingState` missing `attempts` are handled by reading it with `?? 0` everywhere it's consumed.

## Open Questions

None.
