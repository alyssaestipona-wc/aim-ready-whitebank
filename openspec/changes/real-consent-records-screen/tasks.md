# Tasks

## 1. Real consent-records read

- [ ] 1.1 Implement `consentRecords(tenantId, { kind?, search? })` on `applications.service.ts`, joining `ConsentEntity` to `ApplicationEntity` (for applicationId/product) and `UserEntity` (for borrower id/email), tenant-scoped, newest-first; verify with an integration test covering the unfiltered list, kind filter, and email/application-id search
- [ ] 1.2 Add `GET /applications/consent-records` (`@Roles('compliance')`) to `applications.controller.ts`; add matching `packages/contracts` response schema; verify controller unit test asserts the role metadata
- [ ] 1.3 Add the new route to the live-HTTP role-enforcement e2e table (`applications.role-enforcement.e2e.spec.ts`); verify it passes

## 2. Real consent records screen

- [ ] 2.1 Change `apps/backoffice/src/app/(console)/compliance/consent/page.tsx` to read from the new endpoint instead of `ctx.s.apps`, keeping its existing UX shape; add kind filter and search controls; verify a component test covers role-gating (including that the nav item itself is hidden for non-compliance roles, not just the route refused), filtering, and search
- [ ] 2.2 Verify the full `apps/api` and `apps/backoffice` test suites pass and `openspec validate --specs` passes

## Workflow follow-up

- Run spec-review against this change's deltas.
- Manually walk every new Scenario by hand.
- Run code-review in a fresh, independent session.
- Open a PR (do not self-merge) and archive the change once merged.
- Update the Lending Tracker (CMP-2 → done).
