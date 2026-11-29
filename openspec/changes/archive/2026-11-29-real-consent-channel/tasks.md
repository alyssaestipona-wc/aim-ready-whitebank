# Tasks

## 1. Channel on consent capture

- [x] 1.1 Add TypeORM migration: `channel` column on `consents` (varchar, not null), best-effort-backfilling existing rows to `'digital'` with an explicit comment that this is a backfill, not an observed fact; verify migration runs clean up and down
- [x] 1.2 Add `channel: 'digital' | 'branch'` to `ConsentEntity`; verify it loads via TypeORM without error
- [x] 1.3 Add a `channel` parameter to `submitApplication()`; `create()` passes `'digital'`, `createBranchAssisted()` passes `'branch'`; verify integration tests cover both call sites recording the correct channel

## 2. Channel on the compliance read

- [x] 2.1 Add `channel` to `ConsentRecordView` and `consentRecords()`'s response; add a channel filter parameter; verify integration tests cover the unfiltered list including channel, and filtering by channel
- [x] 2.2 Add `channel` to `packages/contracts`' consent-record response schema, and add a `channel` filter field to the local `ListConsentRecordsDto` (`apps/api/src/applications/dto/list-consent-records.dto.ts`, not a contracts-package schema); verify controller tests
- [x] 2.3 Add a channel column/filter to `apps/backoffice`'s real consent-records screen; verify a component test covers filtering by channel
- [x] 2.4 Verify the full `apps/api` and `apps/backoffice` test suites pass and `openspec validate --specs` passes

## Workflow follow-up

- Run spec-review against this change's deltas.
- Manually walk every new Scenario by hand.
- Run code-review in a fresh, independent session.
- Open a PR (do not self-merge) and archive the change once merged.
- Update the Lending Tracker (INT-4 → done; Epic 1 core-complete).
