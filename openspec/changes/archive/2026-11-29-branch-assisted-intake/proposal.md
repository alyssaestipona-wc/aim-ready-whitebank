# Proposal

## Why

INT-2 ("a branch officer captures a walk-in application for a new-to-bank customer") was investigated as the next core Epic 1 feature per the user's standing priority ("core features first"). It was blocked on a deeper gap: no real borrower registration/identity-provisioning primitive existed anywhere in the codebase. The user chose to build that primitive first (`2026-11-29-borrower-registration`, already merged and archived). This change builds INT-2 itself on top of it: a real, tenant-enforced endpoint and staff-console screen for a branch officer to capture a walk-in, new-to-bank customer's application, reusing the real decision pipeline and the real borrower-provisioning logic exactly, not a parallel implementation of either.

## What Changes

- A new `POST /applications/branch-assisted` endpoint, `@Roles('branch', 'officer')`, that provisions (or, for a returning email, reuses) a real borrower identity and then submits an application through the exact same validation/decision/transaction pipeline the digital borrower channel's own `create()` already uses.
- `ApplicationsService.create()`'s body is extracted into a new private `submitApplication(borrowerId, tenantId, dto)`, parameterized instead of hardcoded to the caller's own id, so both paths share one real implementation.
- Customer provisioning reuses `AuthService.register()`'s own shape (one transaction, `simulateNewBorrowerProfile()` for every decisioning-profile field except self-reported `age`) - except the officer chooses no password on the customer's behalf, so the new account's `passwordHash` is left `null`.
- `UserEntity.passwordHash` becomes nullable (migration), and `AuthService.login()` refuses any login attempt against a null-password account with the same generic incorrect-credentials error, checked before `bcrypt.compare()` is ever called (never a guessable placeholder hash).
- Every call is audit-logged against the acting officer (action `branch_application_submitted`), regardless of the application outcome, reusing `AuditLogService`'s existing `record()`.
- A new real staff-console screen, `/live-applications/new` (role-scoped `branch`/`officer`), capturing customer identity (email, name, age) and the same loan-request/consent fields the digital channel's own form uses, submitting through a new real action module function.

## Capabilities

### New Capabilities
(none)

### Modified Capabilities
- `application-intake`: gains a branch-assisted submission path alongside the existing self-service one.
- `api-auth`: login gains an explicit refusal for a not-yet-password-set account.
- `staff-console`: gains a real branch-assisted intake screen alongside the existing real applications list/detail.

## Impact

- `apps/api/src/database/migrations/1795852900000-MakeUserPasswordHashNullable.ts` (new), `apps/api/src/users/user.entity.ts` (`passwordHash: string | null`).
- `apps/api/src/auth/auth.service.ts` (`login()`'s null-password guard).
- `apps/api/src/applications/applications.service.ts` (`submitApplication()` extraction, new `createBranchAssisted()`), `applications.module.ts` (`UserEntity` added to `forFeature`), `applications.controller.ts` (`POST /applications/branch-assisted`), `dto/create-branch-application.dto.ts` (new).
- `packages/contracts/src/index.ts`: new `createBranchApplicationRequestSchema`/`CreateBranchApplicationRequest`, reusing the existing `createApplicationResponseSchema`.
- `apps/backoffice/src/app/(console)/live-applications/new/page.tsx` (new), `apps/backoffice/src/mock/actions/applications.ts` (`submitBranchApplication()`), `apps/backoffice/src/lib/access.ts` + `components/nav-icons.tsx` (new `live-new-app` route key, roles `branch`/`officer`).
- Not touching: the existing simulated `/applications/new` assisted-application screen (`apps/backoffice`'s own prototype, unaffected) - this change's real screen is a separate route, per this repo's established "real" vs simulated screen split (`/live-applications` alongside `/applications`, etc.).
- Explicit non-goals this round (see design.md): customer-reference lookup/prefill from core banking, OCR document capture, income-mismatch flagging, a future "claim your account" flow for a branch-provisioned customer, and INT-3 (bulk/email intake).
