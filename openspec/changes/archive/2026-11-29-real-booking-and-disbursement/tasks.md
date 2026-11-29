# Tasks

## 1. Core-banking adapter module

- [x] 1.1 Add TypeORM migration: `loan_account` table (id, application_id FK, tenant_id, loan_no, principal, tenor, monthly_payment, disbursed_at, disb_to, status) and `core_banking_down` boolean column (default false) on `tenant_config`; verify migration runs clean up and down
- [x] 1.2 Add `LoanAccountEntity` in `apps/api/src/core-banking/`; verify it loads via TypeORM without error
- [x] 1.3 Implement `CoreBankingService.createAccount()`: checks `core_banking_down`, idempotent per application (returns existing account on retry), else creates the row with a simulated `disbTo` placeholder derived from the borrower id (e.g. `SIM-{borrowerId}`); verify with a unit/integration test covering first-creation, retried-creation, and simulated-failure cases
- [x] 1.4 Implement `CoreBankingService.getAccount()`/`getSchedule()`/`getTransactions()`, computing schedule/transactions on read from `monthlyPayment()`/`disclosure()` in `packages/core`; verify a test confirms two reads return identical computed output with no persisted cache, and reading a nonexistent account is refused
- [x] 1.5 Expose `coreBankingDown` on `TenantConfig`/`TenantConfigService.get()`/`set()` and `UpdateTenantConfigDto`, reusing the existing admin-only `GET`/`PATCH /tenant-config` routes (same surface as `killSwitch`/`bureauDown`); verify an integration test covers reading and toggling it
- [x] 1.6 Add a confirm-gated core-banking simulated-failure toggle to the real Decisioning controls screen in `apps/admin`, alongside the existing kill-switch/bureau-down toggles; verify a component test covers viewing and toggling it

## 2. Booking workflow on the applications API

- [x] 2.1 Add `Pending checker` to `ApplicationStage` in `apps/api/src/applications/application.entity.ts` AND to the `OPEN_STAGES` allowlist in `applications.service.ts` (the duplicate-open-application guard is an allowlist, not a terminal-stage denylist - adding the stage to the union alone does not make it count as open); add a stored `bookingIdempotencyKey`/submitting-user-id column for the booking action; verify existing tests still pass plus a new test confirms a `Pending checker` application blocks a duplicate submission
- [x] 2.2 Implement `submitBooking()` on `applications.service.ts`: checklist gate (approvals complete + documents signed), idempotency-key check, conditional `Booking` → `Pending checker` UPDATE reusing the `writeDocumentsAndStage()` pattern; verify integration tests cover success, wrong-stage refusal, and idempotent resubmission
- [x] 2.3 Implement `checkBooking()`: refuses same-actor-as-submitter, on success calls `CoreBankingService.createAccount()` and advances to `Disbursed`, on simulated failure records the reason and reverts to `Booking`; verify integration tests cover both outcomes and the same-actor refusal
- [x] 2.4 Add `POST /applications/:id/submit-booking` (`@Roles('ops')`) and `PATCH /applications/:id/check-booking` (`@Roles('opssup')`) to `applications.controller.ts`; add matching `packages/contracts` request/response schemas; verify controller unit tests
- [x] 2.5 Audit-log both actions against the acting user's id only (no borrower contact detail), naming application id and outcome; verify an integration test asserts the audit entry shape for success and failure
- [x] 2.6 Add both new routes to the live-HTTP role-enforcement e2e table (`applications.role-enforcement.e2e.spec.ts`); verify it passes

## 3. Real booking queue screen

- [x] 3.1 Add a real `/live-booking` (or similarly named) screen in `apps/backoffice`, reachable only by `ops`/`opssup`, listing `Booking`/`Pending checker` applications, reusing shared primitives from `bits.tsx`; verify a component/page test covers role-gating and the submit/check actions
- [x] 3.2 Verify the full `apps/api`, `apps/web`, `apps/backoffice` test suites pass and `openspec validate --specs` passes

## Workflow follow-up

- Run spec-review against this change's deltas.
- Manually walk every new Scenario by hand.
- Run code-review in a fresh, independent session.
- Open a PR (do not self-merge) and archive the change once merged.
- Update the Lending Tracker (BKG-1 through BKG-5 → done or in_progress per actual scope landed).
