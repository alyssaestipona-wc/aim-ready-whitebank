# Tasks

## 1. Real estimate endpoint

- [ ] 1.1 Implement `estimate({product, amount, tenor})` reusing `PRODUCTS`' real limits for validation and `monthlyPayment()` with `GRADE_RATE.C` for the figure; verify unit tests cover a valid estimate, an out-of-range amount, and an out-of-range tenor
- [ ] 1.2 Add `POST /calculator/estimate`, overridden with `@Public()` to escape the controller's class-level `@Roles('borrower')` (or a small dedicated controller if that reads cleaner); add matching `packages/contracts` request/response schema; verify controller tests explicitly cover the no-authentication-required scenario
- [ ] 1.3 Verify no application, draft, or other record is created by this endpoint (a test asserting the applications table is unchanged after a call)

## 2. Real apply-form integration

- [ ] 2.1 Replace `estimateMonthly()` with a call to the real endpoint in `apps/web/src/app/apply/page.tsx`, adding UI copy that the rate shown is illustrative pending the applicant's approved grade; verify a component test covers the real call and the copy
- [ ] 2.2 Verify the full `apps/api` and `apps/web` test suites pass and `openspec validate --specs` passes

## Workflow follow-up

- Run spec-review against this change's deltas.
- Manually walk every new Scenario by hand.
- Run code-review in a fresh, independent session.
- Open a PR (do not self-merge) and archive the change once merged.
- Update the Lending Tracker (INT-1 stays in_progress unless draft/resume is also done; note the calculator AC as satisfied).
