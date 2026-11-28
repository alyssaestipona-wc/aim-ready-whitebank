# Tasks

## 1. apps/api: audit write and read endpoint

- [x] 1.1 `decide()`'s self-approval refusal branch writes a real audit-log entry (`action: 'self_approval_blocked'`, `reason: 'segregation_of_duties'`, `detail: {applicationId}`), best-effort (never changes the refusal's outcome on a broken write). `SessionUser` gains optional `email`/`role`; the controller's `decide()` handler passes them through. Jest integration test asserts the refusal's existing response is unchanged AND a matching audit entry is written.
- [x] 1.2 Add `ApplicationsService.segregationOfDuties(tenantId)`: blocked attempts from `AuditLogService.list()` filtered to `self_approval_blocked`; clean pairs derived from applications with `decidedAt`/`reviewerId` set, tenant-scoped, newest first. Jest integration tests: a clean pair is listed after a normal decision; a blocked attempt is listed after a refused self-approval; another tenant's decided applications are never included; zero-activity tenant returns empty arrays; store-unreachable throws a distinct failure.
- [x] 1.3 Add `GET /applications/segregation-of-duties` to `ApplicationsController`, `@Roles('compliance')`, declared before `GET /:id`. Controller-metadata test; live-HTTP role-enforcement row (wrong staff role refused).
- [x] 1.4 `ApplicationsModule` imports `AuditLogModule`.

## 2. packages/contracts

- [x] 2.1 Add `segregationOfDutiesResponseSchema`/`SegregationOfDutiesResponse`.

## 3. apps/backoffice: real action, nav entry, and screen

- [x] 3.1 Add `getSegregationOfDuties()` to `apps/backoffice/src/mock/actions/applications.ts`, matching the existing `Result<T>`/`getSessionToken()` pattern.
- [x] 3.2 Add a `live-segregation` nav entry to `apps/backoffice/src/lib/access.ts` (compliance-only, under the Compliance group) and its icon to `nav-icons.tsx`.
- [x] 3.3 Add `apps/backoffice/src/app/(console)/live-segregation/page.tsx`: real, compliance-only, lists blocked attempts and clean pairs. Vitest coverage: renders real data; distinct error on endpoint failure; empty-state copy when there's no activity. Proxy test row: compliance let through, a non-compliance role refused.

## Workflow follow-up

- Run the `proposal-verifier` agent against this proposal.
- Run `openspec validate segregation-of-duties-screen --strict`.
- Run spec-review, then code-review (fresh session if available, else a rigorous documented self-review), fixing findings until clean.
- Manual test: curl the real endpoints against a locally-running `apps/api` with real signed session tokens.
- Archive the change, syncing `application-intake` and `staff-console` into `openspec/specs/`.
- Branch, commit, push, open a PR using `.github/pull_request_template.md`. Do NOT merge - a human merges.
- Update the Lending Tracker: mark WF-11 `done`. This closes Epic 4's last core story (WF-7/9/11 done; WF-8 stays `in_progress`, a separate larger piece; WF-10/WF-12 stay stretch, untouched) - Epic 4 is NOT 100% since WF-8 isn't deferred/stretch.
