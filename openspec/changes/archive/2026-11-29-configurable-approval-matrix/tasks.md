# Tasks

## 1. apps/api: real tenant-configured delegated authority

- [x] 1.1 Add `approverAmountLimit`/`approverGrades` columns to `TenantConfigEntity` via a new migration, seeding the existing tenant row with `APPROVER_AUTHORITY`'s old values (`toCentavos(1000000)`, `['A','B','C']`). Run the migration against both dev and test databases.
- [x] 1.2 Extend `TenantConfig`/`TenantConfigPatch` types and `TenantConfigService.get()`/`set()` to carry both new fields through unchanged otherwise. Jest integration test: reading/writing both fields round-trips correctly; a tenant-missing-row read still throws `NotFoundException` as before.
- [x] 1.3 Extend `UpdateTenantConfigDto` with validated optional `approverAmountLimit`/`approverGrades` fields (positive integer; grades from the real `Grade` union). Controller-metadata/role tests unaffected (same `@Roles('admin')` class-level scope).
- [x] 1.4 Update `decide()` in `applications.service.ts` to read the limit/grades from `TenantConfigService.get(user.tenantId)` instead of the `APPROVER_AUTHORITY` constant; remove the now-unused constant from `policy.ts`. Jest integration tests: approving above the tenant-configured limit is refused naming that limit; raising the limit via `TenantConfigService.set()` immediately allows a previously-refused amount, with no other change to the application.

## 2. packages/contracts

- [x] 2.1 Add `approverAmountLimit: z.number().int().positive()` and `approverGrades: z.array(z.enum(['A','B','C','D','E']))` to `tenantConfigResponseSchema` and as optional fields to `updateTenantConfigRequestSchema`. Also added a narrower `approvalAuthorityResponseSchema` (just the two authority fields, not killSwitch/bureauDown) for the new staff-facing read-only endpoint - see task 3.2.

## 3. apps/backoffice: real read-only view

- [x] 3.1 Add `live-matrix` to `RouteKey`/`NAV` in `apps/backoffice/src/lib/access.ts` (roles: approver, risk, compliance - the same audience the existing simulated `/config/matrix` entry already serves) and its icon in `nav-icons.tsx`.
- [x] 3.2 Add a real read action for apps/backoffice. Investigated `apps/api/src/tenant-config/tenant-config.controller.ts`'s RBAC (`@Roles('admin')` class-level) and added a narrowly-scoped `GET /tenant-config/approval-authority` with a `@Roles('approver','risk','compliance')` method override and its own narrower `approvalAuthorityResponseSchema` (no killSwitch/bureauDown), rather than opening the admin-only surface.
- [x] 3.3 Add `apps/backoffice/src/app/(console)/live-matrix/page.tsx`: real, read-only, shows the current amount limit and allowed grades. Vitest coverage: renders real data; a store-unreachable response shows a distinct error.
- [x] 3.4 Add a proxy/route-access test: the route is reachable for approver/risk/compliance and refused for a role outside that set.

## 4. apps/admin: real editable control

- [x] 4.1 No change needed: `getTenantConfig()`/`updateTenantConfig()` already pass through the full `TenantConfigResponse`/`UpdateTenantConfigRequest` shape, which now carries the two new fields automatically via the contracts schema update (task 2.1).
- [x] 4.2 Add a third `ConfirmDialog`-gated control to `apps/admin/src/app/(console)/decisioning-controls/page.tsx` for the delegated-authority limit/grades, matching the existing kill-switch/bureau-down pattern exactly. Vitest coverage: shows current state; confirms and updates; a validation failure (e.g. empty grades) shows inline without closing the dialog.

## 5. Cleanup and verification

- [x] 5.1 `npx eslint --fix` on apps/api, apps/backoffice, apps/admin; `npx tsc --noEmit` on apps/api, apps/backoffice, apps/admin, packages/contracts. Also found and cleaned up two leftover "manual-test-tenant" application rows in the shared test database (from an earlier, unrelated manual-test session that didn't clean up after itself), which were breaking an unrelated pre-existing test's global-row-count assumption.
- [x] 5.2 Full monorepo `turbo run typecheck lint build test` (`DB_NAME=aimready_test` for apps/api, migrated against both dev and test databases), confirming all green, including isolated `--filter=api/backoffice/admin --force` reruns.

## Code-review notes (self-review - this worktree's runtime cannot spawn an independent subagent, documented rather than claimed as independent)

- Found: `UpdateTenantConfigDto`'s `approverGrades` field was missing `@IsArray()`, inconsistent with this codebase's own established convention (`request-info.dto.ts` pairs `@IsArray()` with `@IsIn(..., {each:true})`). Fixed.
- Found while adding a test for the above: this codebase's e2e test harness (every `*.e2e.integration.spec.ts` file, not just this one) never wires up the real app's global `ValidationPipe` - `main.ts`'s `bootstrap()` is never invoked under `Test.createTestingModule()`, so DTO validation was silently untested end-to-end anywhere in this codebase. Fixed narrowly for this file (`tenant-config.e2e.integration.spec.ts`'s own `beforeAll`) rather than touching the shared test-setup pattern codebase-wide, which is out of this change's scope.
- Everything else checked clean: route scoping least-privilege (narrow read endpoint added, not a loosening of the existing admin-only surface - confirmed live via manual curl testing), `decide()`'s broad try/catch around the new `tenantConfig.get()` call mirrors `create()`'s own existing identical pattern (not a new issue), no secrets, no raw SQL, no `packages/*`→`apps/*` import, tests present for every new branch (happy path, invalid input, unauthorized access).

## Workflow follow-up

- Run `openspec validate configurable-approval-matrix --strict`.
- Run spec-review, then code-review (fresh session if available, otherwise a documented rigorous self-review), fixing findings until each reports clean.
- Manually exercise the real endpoints/screens once (curl + a running dev server), not just automated tests.
- Archive the change, syncing `application-intake`, `staff-console`, and `admin-console` into `openspec/specs/`.
- Branch, commit, push, open a PR using `.github/pull_request_template.md`. Do NOT merge - leave open for a human.
- Update the Lending Tracker: mark WF-8 `done` if this closes its core AC within the stated non-goals.
