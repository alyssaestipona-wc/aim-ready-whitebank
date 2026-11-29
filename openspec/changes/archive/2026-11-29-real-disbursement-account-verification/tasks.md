# Tasks

- [x] 1. Add `CoreBankingService.verifyDisbursementAccount(tenantId, borrowerId)`: checks `tenantConfig.coreBankingDown`; returns `{ok:false, reason}` if on, else `{ok:true, accountRef: 'SIM-' + borrowerId}` (same derivation `createAccount()` already uses for `disbTo`).
- [x] 2. Call it from `submitBooking()` after the existing `isKycValid()` check; on failure, return `{ok:false, error: ...}` naming the disbursement-account condition, same shape as the KYC-validity refusal, with no stage change.
- [x] 3. Unit/integration tests in `apps/api`: verification succeeds when the outage flag is off; submission is refused (and stage unchanged) when the flag is on; existing KYC-validity and booking tests still pass.
- [x] 4. Run `spec-review` against `application-intake` and `core-banking` deltas.
- [x] 5. Fresh-session `code-review`.
- [x] 6. `openspec-archive-change` (sync specs).
