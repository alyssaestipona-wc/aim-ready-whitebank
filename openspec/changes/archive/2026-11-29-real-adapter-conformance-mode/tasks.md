# Tasks

## 1. Shared adapter-mode type and declarations

- [x] 1.1 Add `export type AdapterMode = 'simulated' | 'sandbox' | 'live';` to `packages/core/src/index.ts`
- [x] 1.2 Add a co-located `<NAME>_MODE: AdapterMode = 'simulated'` constant next to each of `simulateDecision`, `simulateNewBorrowerProfile`, `simulateBankStatementAnalysis` in `packages/core/src/index.ts`
- [x] 1.3 Add a `get mode(): AdapterMode { return 'simulated'; }` getter to `CoreBankingService` (`apps/api/src/core-banking/core-banking.service.ts`)
- [x] 1.4 Add one new conformance test (e.g. `packages/core/src/__tests__/adapter-conformance.test.ts` plus a small `apps/api` counterpart for `CoreBankingService`) asserting every adapter's declared mode is a valid `AdapterMode` and currently reads `'simulated'`
- [x] 1.5 Verify the full `packages/core` and `apps/api` test suites pass, typecheck is clean, and `openspec validate --specs` passes

## Workflow follow-up

- Run spec-review against this change's deltas.
- Manually walk every new Scenario by hand.
- Run code-review in a fresh, independent session.
- Open a PR (do not self-merge) and archive the change once merged.
- Update the Lending Tracker (IH-5 → done).
