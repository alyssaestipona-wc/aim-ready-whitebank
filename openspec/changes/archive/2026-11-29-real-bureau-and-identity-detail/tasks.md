# Tasks

## 1. Bureau-detail, relationship, and government-ID fields

- [x] 1.1 Add TypeORM migration: 8 new columns on `borrower_profiles` (`bureau_score`, `trade_lines`, `utilisation_pct`, `delinquencies`, `deposit_balance`, `monthly_inflows`, `existing_loans`, `government_id_number`), following design.md's Migration Plan exactly — add nullable, backfill every existing row to the documented defaults, then `SET NOT NULL`; verify migration runs clean up and down against a database with pre-existing `borrower_profiles` rows (not an empty table)
- [x] 1.2 Add the 8 new columns to `BorrowerProfileEntity`; verify it loads via TypeORM without error
- [x] 1.3 Extend `NewBorrowerProfile` type and `simulateNewBorrowerProfile()` in `packages/core` to generate all 8 new fields as fixed, deterministic defaults (consistent with the function's existing style); verify a unit test asserts the full shape
- [x] 1.4 Thread the new fields through wherever `simulateNewBorrowerProfile()`'s result is persisted (registration, branch-assisted provisioning) so every new `BorrowerProfileEntity` row gets them; verify integration tests cover both call sites

## 2. Staff detail read and government-ID reveal

- [x] 2.1 Add a `borrowerProfile` section to `findOneForTenant()`'s response: bureau score, trade lines, utilisation, delinquencies, deposit balance, monthly inflows, existing loans, and the government ID masked (last 4 characters visible only); verify an integration test asserts the masked shape and that another tenant's application is still refused the same way as before
- [x] 2.2 Implement `revealGovernmentId(user, applicationId)`: same ownership/tenant check as `findOneForTenant()`, returns the real unmasked ID, audit-logs every attempt (success or refusal) against the acting staff member and application id, never the ID value; verify integration tests cover success and cross-tenant refusal, and assert the audit entry has no ID value
- [x] 2.3 Add `GET /applications/:id/government-id` to `applications.controller.ts` (`@Roles(...STAFF_ROLES)`, same set as the existing detail route, deliberately not narrowed — record this role-scope decision as a new ADR in `docs/adr/`, per design.md's explicit instruction); add matching `packages/contracts` schemas for both the detail response's new section (`bureauScore: number`, `tradeLines: number`, `utilisationPct: number` 0-100, `delinquencies: number`, `depositBalance`/`monthlyInflows: number` in centavos, `existingLoans: number`, masked ID as `string` in the exact `•••• •••• 1234` format) and the reveal response (`governmentId: string`, the real unmasked value); verify controller tests
- [x] 2.4 Add the new route to the live-HTTP role-enforcement e2e table (`applications.role-enforcement.e2e.spec.ts`)
- [x] 2.5 Verify the full `apps/api` and `packages/core` test suites pass and `openspec validate --specs` passes

## Workflow follow-up

- Run spec-review against this change's deltas.
- Manually walk every new Scenario by hand.
- Run code-review in a fresh, independent session.
- Open a PR (do not self-merge) and archive the change once merged.
- Update the Lending Tracker (WF-4 stays in_progress — the immediate follow-up slice, wiring this into the real backoffice screen, is what actually closes it).
