# Tasks

## 1. Fix the checklist logic

- [x] 1.1 Change `bookingChecklist()`'s `approvalsComplete` to check `application.decision.grade != null` instead of `application.decision.outcome === 'approve'`.
- [x] 1.2 Change the item's displayed value to use `application.recommendation?.amount ?? application.amount` / `?.tenor ?? application.tenor` instead of always the originally-requested figures.

## 2. Prove it with a test

- [x] 2.1 Add a regression test: submit a referred application, officer-recommend via a counter at a different amount/tenor with a reason code, approver-decide approve, accept-offer, sign-documents, then assert `bookingChecklist()` reports `Approvals complete: true` with the approved (not originally-requested) figures.
- [x] 2.2 Register the test's new fixture emails in the file's existing `EXTRA_TEST_EMAILS` cleanup list and clean them up inline at the end of the test, matching this file's established rerun-safety convention.
- [x] 2.3 Run the full `apps/api` suite twice in a row with no DB reset between runs, confirm 350/350 both times.
- [x] 2.4 Run lint/typecheck/build for `apps/api`, confirm clean.
