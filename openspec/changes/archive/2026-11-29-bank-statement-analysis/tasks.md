# Tasks

## 1. packages/core: simulated analysis function

- [x] 1.1 Add `simulateBankStatementAnalysis(declaredIncome: Centavos, declaredObligations: Centavos, requestedAmount: Centavos): BankStatementAnalysis` (pure, deterministic - no I/O, no randomness) and its result type (`estimatedMonthlySalaryCredit`, `monthsOfCoverage`, `recurringObligations`, `averageDailyBalance`, `returnedItemsCount`, `recommendedAmount`). Vitest/Jest unit tests: correct ratios applied; `recommendedAmount` never exceeds `requestedAmount`.

## 2. apps/api: entity, migration, service, controller

- [x] 2.1 Add nullable `bankStatementAnalysis` jsonb column to `ApplicationEntity`; new migration. Run it against both the dev and test databases locally.
- [x] 2.2 Add `ApplicationsService.analyzeBankStatement(user, applicationId, dto)`: requires `stage === 'Info requested'` and `'ri1'` in `infoRequestItems` (else refuse); validates file type/size via the same `ACCEPTED_DOCUMENT_TYPES`/`DOCUMENT_SIZE_LIMIT_MB` constants `uploadDocument()` already uses; computes the analysis via `simulateBankStatementAnalysis()`; writes it with an optimistic-concurrency guard pinned to the previously-read `bankStatementAnalysis` value (same pattern as `writeDocuments()`). Never touches `decision`. Jest integration tests: successful analysis with correct values; refused when `ri1` not requested; refused when not `Info requested`; refused for wrong file type; refused for oversized file; refused for non-officer role; concurrent-write guard test; store-unreachable failure mode.
- [x] 2.3 Add `POST /applications/:id/analyze-bank-statement` to `ApplicationsController`, `@Roles('officer')`. Controller-metadata test; live-HTTP role-enforcement row.
- [x] 2.4 Add `bankStatementAnalysis: BankStatementAnalysis | null` to `StaffApplicationDetail` and its read path (`findOneForTenant()`).

## 3. packages/contracts

- [x] 3.1 Add `bankStatementAnalysisSchema`, `analyzeBankStatementRequestSchema`/`Response`, and add `bankStatementAnalysis` to `staffApplicationDetailSchema`.

## 4. apps/backoffice: real action and detail-screen section

- [x] 4.1 Add `analyzeBankStatement(id, dto)` to `apps/backoffice/src/mock/actions/applications.ts`, matching the existing `Result<T>`/`uploadDocument()` conventions in that file.
- [x] 4.2 Add a "Bank statement analysis" section to the real detail screen (`live-applications/[id]/page.tsx`): an upload form visible to the officer while `Info requested` with `ri1` pending and no analysis yet; the rendered analysis (all fields + recommended amount) once present; read-only (no upload action) for non-officers. Vitest coverage: officer sees and uses the upload form; analysis renders after a successful upload; non-officer sees no upload action; a refused upload (wrong type/size/not-requested) shows its specific error.

## 5. Cleanup and verification

- [x] 5.1 `npx eslint --fix` on apps/api, apps/backoffice, packages/core; `npx tsc --noEmit` on apps/api, apps/backoffice, packages/core, packages/contracts.
- [x] 5.2 Full monorepo `turbo run typecheck lint build test` (`DB_NAME=aimready_test` for apps/api's test step, migrated against both dev and test databases), confirming all green, including a repeated isolated `turbo run test --filter=api --force` and `--filter=backoffice --force` run.

## Workflow follow-up

- Run `openspec validate bank-statement-analysis --strict`.
- Run the `proposal-verifier` check against this proposal before any code is written.
- Run spec-review, then code-review (fresh session if possible), fixing findings until each reports clean.
- Manually walk every Scenario in both spec deltas by hand against a real running `apps/api` + Postgres (and the real screen if practical).
- Archive the change, syncing `application-intake` and `staff-console` into `openspec/specs/`.
- Branch, commit, push, open a PR using `.github/pull_request_template.md`. Do NOT merge - a human merges.
- Update the Lending Tracker: mark `DEC-3` `done` if the core AC (as scoped and non-goaled above) is fully met; otherwise leave it honestly `not_started`/`in_progress` with the specific remaining gap named.
