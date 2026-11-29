# Proposal

## Why

BKG-1's pre-booking checklist ("approvals complete, documents signed, KYC valid within 12 months, disbursement account verified, plus any collateral conditions") currently enforces only the KYC-validity item (`real-booking-kyc-validity`). The disbursement-account-verification item does not exist anywhere: `submitBooking()` has no account-verification step at all, and the disbursement destination (`CoreBankingService.createAccount()`'s `disbTo`) is only ever generated later, silently, at the checker step - with no failure path if core banking cannot actually resolve a destination for the borrower at that point. A booking can be submitted and reach `Pending checker` even while core banking is unreachable, only to fail later when the checker approves it (already handled by BKG-4's exceptions queue) - one stage later than necessary.

## What Changes

- Add `CoreBankingService.verifyDisbursementAccount(tenantId, borrowerId)`: a simulated, deterministic pre-booking check that the core-banking adapter can resolve a disbursement destination for this borrower. It fails exactly when the tenant's existing `coreBankingDown` simulated-outage flag is on (the same flag `createAccount()` already checks), returning a reason; otherwise it succeeds and returns the same deterministic `SIM-<borrowerId>` reference `createAccount()` already derives as `disbTo` - verification confirms resolvability of the very value that will later be stored, it does not invent a second, different simulated value.
- `submitBooking()` calls this check, after the existing KYC-validity check and before advancing the application to `Pending checker`. A failed verification refuses the submission with a specific message and leaves the application's stage unchanged, the same shape as the existing KYC-validity refusal.
- This is a genuine new gate, not a duplicate of BKG-4's existing core-banking-down handling: today an outage is only discovered at the checker step (one stage later); this lets `ops` discover it at submission time instead.
- No new caller input, no new schema/migration. No change to `createAccount()`'s own behavior or its existing simulated-failure requirement.

## Capabilities

### New Capabilities
(none)

### Modified Capabilities
- `core-banking`: add a disbursement-account-verification operation to the adapter, alongside its existing account-creation and simulated-failure behavior.
- `application-intake`: extend the pre-booking checklist requirement ("Loan operations can submit a Documentation-complete application for booking") to include the disbursement-account-verification condition, with a new refusal scenario.

## Impact

- `apps/api/src/core-banking/core-banking.service.ts`: new `verifyDisbursementAccount()` method.
- `apps/api/src/applications/applications.service.ts`: `submitBooking()` gains one new check.
- No DTO, contract, entity, or migration changes - this reuses the existing `coreBankingDown` tenant-config flag and the existing deterministic `disbTo` derivation.
- Roles affected: `ops` only (the existing submit-booking caller); no RBAC change.
- Maker-checker: unaffected - this is a pre-submission gate on the maker's own submission, not a new sign-off step.
