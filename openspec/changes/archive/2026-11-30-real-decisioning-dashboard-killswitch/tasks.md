# Tasks

- [x] Add `GET /tenant-config/decisioning-status` to `TenantConfigController`, `@Roles('officer','approver','risk','compliance')`.
- [x] Add `decisioningStatusResponseSchema`/`DecisioningStatusResponse` to `packages/contracts`.
- [x] Add `getDecisioningStatus()` to `apps/backoffice/src/mock/actions/tenant-config.ts`.
- [x] Wire `/reports/decisioning`'s banner and per-product status pill to the real endpoint; leave automation mode and volume/mix stats untouched.
- [x] Add an honest "illustrative sample data" / "Mode is real" disclosure tag to the sections that stay simulated.
- [x] Add role-decorator unit test for the new controller method.
- [x] Add e2e role-enforcement tests for the new endpoint (officer/approver/risk/compliance allowed, branch/admin refused).
- [x] Add frontend tests: real banner shows/hides correctly per state, requests the real endpoint, degrades quietly on fetch failure.
- [x] Run `apps/api` and `apps/backoffice` full test suites, confirm green.
- [x] Run lint/typecheck/build for `api`, `backoffice`, `@aim-ready/contracts`.
