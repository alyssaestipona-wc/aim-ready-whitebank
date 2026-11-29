# Tasks

## 1. KYC-validity gate on submit-booking

- [x] 1.1 In `submitBooking()`, after the existing stage check, look up the application's borrower via the already-injected `users` repository and refuse (naming the KYC-validity condition) if `UserEntity.createdAt` is more than 12 months before now; verify integration tests cover a within-12-months pass and an over-12-months refusal, and confirm the application's stage is unchanged on refusal
- [x] 1.2 Verify the full `apps/api` test suite passes and `openspec validate --specs` passes

## Workflow follow-up

- Run spec-review against this change's deltas.
- Manually walk every new Scenario by hand.
- Run code-review in a fresh, independent session.
- Open a PR (do not self-merge) and archive the change once merged.
- Update the Lending Tracker (BKG-1 stays in_progress — disbursement-account verification remains a documented non-goal/blocked item; note the KYC-validity condition is now real).
