# Proposal

## Why

Epic 3 (Case Review & Credit Decisioning)'s `DEC-3` ("Analyse uploaded bank statements automatically") was deferred earlier this session specifically because it was blocked on real document infrastructure that didn't exist yet. `document-checklist` (DOC-1/DOC-2, merged) has since shipped a real document upload/validation/simulated-scan mechanism, and `real-case-activity-history` confirmed `resolveInfo()`'s own doc comment already names itself as "a manual stand-in for a real borrower response, since document upload doesn't exist yet." Both blockers are now gone. This closes DEC-3, the last incomplete core story in Epic 3 (`DEC-1`, `DEC-2`, `DEC-4`, `DEC-7` are already `done`; `DEC-5` is deferred and `DEC-6` is stretch, neither counts).

## What Changes

- A new, narrowly-scoped endpoint: an officer uploads a bank statement specifically against an active "Bank statements, last 3 months" info request (`ri1`, from the already-shipped `requestInfo()`/`resolveInfo()` flow), distinct from the structural per-product document checklist (`document-checklist`'s `gov-id`/`income-proof` items) - these are two different concepts (an ad-hoc borrower-response request vs. a fixed product checklist) and this change does not merge them.
- A simulated bank-statement analysis (no real OCR/parsing - that's `DOC-3`, already stretch-tier and untouched here) producing an estimated verified monthly salary credit, months of coverage, recurring obligations, average daily balance, and a returned-items count, plus a recommended amount suggestion derived from the verified income.
- The analysis result is stored in its own new field, separate from the application's existing immutable `decision` record (`DecisionRecord`) - **not** a mutation of `decision.reasons`/`decision.rules`, both of which an already-shipped requirement ("Decision record is reproducible... SHALL NOT change afterwards") guarantees never change after the fact. The analysis is shown to the officer as its own distinct section, informationally, before they call `recommend()` - it augments what the officer sees, it does not retroactively edit the original decision.
- A new real "Bank statement analysis" section on the real application detail screen (`apps/backoffice`), visible to the officer while the application is `Info requested` with `ri1` pending, or after analysis has run.

## Capabilities

### New Capabilities
(none)

### Modified Capabilities
- `application-intake`: gains the real bank-statement-upload-and-analyze endpoint.
- `staff-console`: gains the real "Bank statement analysis" section on the detail screen.

## Impact

- `apps/api/src/applications/application.entity.ts`: new nullable `bankStatementAnalysis` jsonb column (migration required).
- `apps/api/src/applications/applications.service.ts`: new `analyzeBankStatement()` method - requires `stage === 'Info requested'` and `'ri1'` present in `infoRequestItems` (officer-only, same role scope as the existing `uploadDocument()`/`requestInfo()`/`resolveInfo()`), validates file type/size the same way `uploadDocument()` already does, runs the simulated scan, computes the analysis via a new pure function in `packages/core`, writes it with the same optimistic-concurrency guard `writeDocuments()` already established for `documents`.
- `packages/core/src/index.ts`: new `simulateBankStatementAnalysis(declaredIncome, declaredObligations)` pure function and its result type - a simulated provider, same "every adapter ships a simulated provider" principle as `simulateDecision()`/bureau/eKYC elsewhere in this codebase.
- `apps/api/src/applications/applications.controller.ts`: new `POST /applications/:id/analyze-bank-statement`, `@Roles('officer')`.
- `packages/contracts/src/index.ts`: new `analyzeBankStatementRequestSchema`/`analyzeBankStatementResponseSchema`, and `StaffApplicationDetail`'s own response schema gains the new `bankStatementAnalysis` field.
- `apps/backoffice/src/mock/actions/applications.ts`: new `analyzeBankStatement()` real action.
- `apps/backoffice/src/app/(console)/live-applications/[id]/page.tsx`: new "Bank statement analysis" section, an upload form visible to the officer while `ri1` is an active pending info-request item, and the resulting analysis (plus recommended amount) shown once it has run.
- Non-goals (explicit): OCR/real statement parsing (`DOC-3`, stretch-tier, untouched); changing `resolveInfo()`'s manual-resolve mechanics (uploading a bank statement does not auto-resolve the info request - that stays a separate, already-shipped officer action, per `WF-5`'s own already-closed scope); any mutation of the existing immutable `decision` field; a borrower-facing upload UI in `apps/web` (uploads stay officer-only, same scope `document-checklist` already established).
