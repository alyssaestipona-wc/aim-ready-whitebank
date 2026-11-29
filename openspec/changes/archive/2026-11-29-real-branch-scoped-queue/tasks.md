# Tasks

- [x] Add nullable `branch` column to `users` and `applications`, migration `AddBranchAssociation1795853900000`, backfilling the one seeded branch officer's row to `'Makati Ayala'`.
- [x] Add `branch: string | null` to `UserEntity` and `ApplicationEntity`.
- [x] Thread a new `branch` parameter through `submitApplication()`, defaulting to `null` (digital channel's existing behavior, unchanged).
- [x] `createBranchAssisted()` looks up the submitting officer's own branch and passes it through to the application it creates.
- [x] `findAllForTenant()` additionally filters by the caller's own branch when `role === 'branch'`.
- [x] `queueCounts()` additionally filters `mine`/`unassigned`/`team` by the caller's own branch when `role === 'branch'`; `bankWideOpen` stays tenant-wide.
- [x] Update `openspec/specs/staff-console/spec.md`'s queue-tabs requirement to describe branch scoping.
- [x] Add/update tests: `applications.service.integration.spec.ts` (branch scoping for `findAllForTenant()`/`queueCounts()`, `createBranchAssisted()` setting `branch` correctly, and the fail-closed unconfigured-branch-account path).
- [x] Run `apps/api`'s and `apps/backoffice`'s test suites, confirm green.
- [x] Spec review.
- [x] Independent fresh-session code review - found and fixed a real bug: `applications.controller.ts`'s `list()`/`queueCounts()` never forwarded `role` into `SessionUser`, so branch scoping never engaged through the real routes. Fixed, plus a new e2e test (`applications.branch-scoping.e2e.spec.ts`) proving it through the real HTTP route.
- [ ] Archive.
