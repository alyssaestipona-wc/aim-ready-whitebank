# Tasks

## 1. apps/api: nullable password + null-password login refusal

- [x] 1.1 Migration `MakeUserPasswordHashNullable`: drop `NOT NULL` on `users.password_hash`. Run against `aimready` and `aimready_test`.
- [x] 1.2 `UserEntity.passwordHash: string | null`.
- [x] 1.3 `AuthService.login()`: refuse with the generic incorrect-credentials error when `passwordHash` is `null`, checked before `bcrypt.compare()`.

## 2. apps/api: shared submission logic + branch-assisted endpoint

- [x] 2.1 Extract `ApplicationsService.create()`'s body into a private `submitApplication(borrowerId, tenantId, dto)`; `create()` becomes a thin wrapper.
- [x] 2.2 Add `CreateBranchApplicationDto extends CreateApplicationDto` (`customerEmail`, `customerName`, `customerAge`).
- [x] 2.3 Add `ApplicationsService.createBranchAssisted(officer, dto)`: look up or provision the customer (same one-transaction shape as `AuthService.register()`, `passwordHash: null`), race-safe on a concurrent provision of the same email, then call `submitApplication()`.
- [x] 2.4 Audit-log every call (`branch_application_submitted`, `branch_assisted_intake`), success or failure, log-and-continue on an audit-log failure.
- [x] 2.5 Add `POST /applications/branch-assisted`, `@Roles('branch', 'officer')`. Register `UserEntity` in `ApplicationsModule`'s `forFeature`.
- [x] 2.6 `packages/contracts`: `createBranchApplicationRequestSchema` (extends `createApplicationRequestSchema`), reusing `createApplicationResponseSchema`.

## 3. apps/api: tests

- [x] 3.1 Integration tests: new-customer provisioning + decision + audit log; returning-email reuse (no duplicate account); shared validation still enforced (missing consent).
- [x] 3.2 Role-enforcement e2e row: `POST /applications/branch-assisted` refused for a non-branch/non-officer role.
- [x] 3.3 Auth integration tests: a null-password account refuses any password (including empty string) with the generic error, never reaching `bcrypt.compare()`.

## 4. apps/backoffice: real screen

- [x] 4.1 `submitBranchApplication()` in `mock/actions/applications.ts`, matching the `Result<T>` real-fetch pattern every other real action already uses.
- [x] 4.2 `/live-applications/new` screen: customer identity + loan-request + consent fields, client-side required-field/consent checks, real submit, navigates to the real detail view on success.
- [x] 4.3 `lib/access.ts` + `nav-icons.tsx`: new `live-new-app` route key, roles `branch`/`officer`.
- [x] 4.4 Vitest coverage: successful submission and navigation, missing-consent inline refusal with no network call, server-refusal shown inline.

## 5. Cleanup and verification

- [x] 5.1 `npx eslint --fix` + `npx tsc --noEmit` on `apps/api`, `apps/backoffice`, `packages/contracts`.
- [x] 5.2 Full suites: `apps/api` (`DB_NAME=aimready_test pnpm run test`), `apps/backoffice` (`pnpm run test`) - both fully green, no regressions.

## Workflow follow-up

- Run `openspec validate branch-assisted-intake --strict`.
- Manual test: curl the real endpoint end-to-end against local Postgres.
- Code review (self-review, explicitly disclosed as such - this session is a subagent-spawn-restricted fork, so a genuinely independent fresh-session review could not be run; flagged for the coordinating session/human reviewer to follow up on, same as AGENTS.md's "fresh session" rule asks for).
- Archive the change, syncing `application-intake`, `api-auth`, and `staff-console` into `openspec/specs/`.
- Branch, commit, push, open a PR with a test-plan body. Do NOT merge - a human merges.
