# Tasks

## 1. Bureau-detail, relationship, and government-ID fields

- [ ] 1.1 Add TypeORM migration: 8 new not-null columns on `borrower_profiles` (`bureau_score`, `trade_lines`, `utilisation_pct`, `delinquencies`, `deposit_balance`, `monthly_inflows`, `existing_loans`, `government_id_number`); verify migration runs clean up and down
- [ ] 1.2 Add the 8 new columns to `BorrowerProfileEntity`; verify it loads via TypeORM without error
- [ ] 1.3 Extend `NewBorrowerProfile` type and `simulateNewBorrowerProfile()` in `packages/core` to generate all 8 new fields as fixed, deterministic defaults (consistent with the function's existing style); verify a unit test asserts the full shape
- [ ] 1.4 Thread the new fields through wherever `simulateNewBorrowerProfile()`'s result is persisted (registration, branch-assisted provisioning) so every new `BorrowerProfileEntity` row gets them; verify integration tests cover both call sites

## 2. Staff detail read and government-ID reveal

- [ ] 2.1 Add a `borrowerProfile` section to `findOneForTenant()`'s response: bureau score, trade lines, utilisation, delinquencies, deposit balance, monthly inflows, existing loans, and the government ID masked (last 4 characters visible only); verify an integration test asserts the masked shape and that another tenant's application is still refused the same way as before
- [ ] 2.2 Implement `revealGovernmentId(user, applicationId)`: same ownership/tenant check as `findOneForTenant()`, returns the real unmasked ID, audit-logs every attempt (success or refusal) against the acting staff member and application id, never the ID value; verify integration tests cover success and cross-tenant refusal, and assert the audit entry has no ID value
- [ ] 2.3 Add `GET /applications/:id/government-id` to `applications.controller.ts` (`@Roles(...STAFF_ROLES)`, same set as the existing detail route); add matching `packages/contracts` schemas for both the detail response's new section and the reveal response; verify controller tests
- [ ] 2.4 Add the new route to the live-HTTP role-enforcement e2e table (`applications.role-enforcement.e2e.spec.ts`)
- [ ] 2.5 Verify the full `apps/api` and `packages/core` test suites pass and `openspec validate --specs` passes

## Workflow follow-up

- Run spec-review against this change's deltas.
- Manually walk every new Scenario by hand.
- Run code-review in a fresh, independent session.
- Open a PR (do not self-merge) and archive the change once merged.
- Update the Lending Tracker (WF-4 stays in_progress — the immediate follow-up slice, wiring this into the real backoffice screen, is what actually closes it).
