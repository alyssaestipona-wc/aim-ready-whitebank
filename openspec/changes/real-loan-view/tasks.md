# Tasks

## 1. Real loan-view endpoint

- [ ] 1.1 Implement `loanForBorrower(user, applicationId)` on `ApplicationsService`: ownership check (same shape as `disclosureForBorrower()`), stage must be `Disbursed`, else refused; on success calls `CoreBankingService.getAccount()`/`getSchedule()`/`getTransactions()` for the account/schedule/transaction data, AND calls the same shared `disclosure()` (from `packages/core`, the function `disclosureForBorrower()` already uses) with the loan account's own `principal`/`tenor`/`grade` and the application's own stored `productCode` (for `feeRate`) to compute net proceeds and effective rate; returns one combined response; verify integration tests cover success (including the release-details figures), not-yet-disbursed, and another-borrower's/tenant's-application cases
- [ ] 1.2 Add `GET /applications/:id/loan` to `applications.controller.ts` (borrower is the class default, no new `@Roles()`); add matching `packages/contracts` response schema; verify controller tests
- [ ] 1.3 Add the new route to the live-HTTP role-enforcement e2e table (`applications.role-enforcement.e2e.spec.ts`); verify it passes

## 2. Real loan view on the status screen

- [ ] 2.1 Add a real loan section to `apps/web`'s application-status screen for a `Disbursed`-stage application, porting the existing simulated `/loan` page's UX (loan number, outstanding balance, release details, effective rate, repayment schedule paginated 12 per page) to read from the new endpoint — do NOT carry over the simulated page's "everything is core banking" copy; release details/effective rate must NOT be labeled as core-banking data, per the "Release details on the real loan view are not labeled as core-banking data" requirement; verify a component test covers rendering, pagination, the non-disbursed no-loan-view case, and that release details carry no core-banking label while the loan number/balance/schedule do
- [ ] 2.2 Verify the full `apps/api` and `apps/web` test suites pass and `openspec validate --specs` passes

## Workflow follow-up

- Run spec-review against this change's deltas.
- Manually walk every new Scenario by hand.
- Run code-review in a fresh, independent session.
- Open a PR (do not self-merge) and archive the change once merged.
- Update the Lending Tracker (SS-3 → done; Epic 8 core-complete).
