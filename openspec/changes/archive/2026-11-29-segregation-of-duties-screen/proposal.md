# Proposal

## Why

WF-11 ("Prevent self-approval on overrides and bookings") is half-real: `decide()` already refuses an approver who tries to approve their own recommendation, enforced server-side and tested. But WF-11's own second acceptance criterion — "every blocked self-approval attempt, and every clean maker-checker pair, is visible on the Segregation of duties screen" — has no real implementation at all. The rule works; nobody (compliance, audit) can see evidence that it worked, or that it was ever tested by a real attempt.

## What Changes

- `decide()`'s existing self-approval refusal now also writes a real, append-only audit-log entry (`action: 'self_approval_blocked'`), using the same `AuditLogService` the session-role guard already writes `permission_denied` entries through. Purely additive — the refusal's existing response shape and behavior are unchanged.
- A new read-only endpoint, `GET /applications/segregation-of-duties` (`@Roles('compliance')`), returning every blocked attempt (from the audit log) and every clean maker-checker pair. Clean pairs are derived read-only from already-persisted application fields (`recommendation.by` vs. `reviewerId`/`decidedAt`) — no new write for the normal, already-far-more-common case of a correctly-decided application.
- A new real, compliance-only screen in `apps/backoffice` (`/live-segregation`), distinct from the simulated `/compliance/audit` (mock store).

## Capabilities

### Modified Capabilities
- `application-intake`: gains the segregation-of-duties read endpoint and the additive audit-log write inside `decide()`'s existing self-approval refusal.
- `staff-console`: gains the real segregation-of-duties screen.

## Impact

- `apps/api/src/applications/applications.service.ts`: `decide()`'s self-approval branch gains an audit-log write; new `segregationOfDuties(tenantId)` method; `SessionUser` gains optional `email`/`role` fields so `decide()`'s audit write can carry a real actor identity (the controller's `decide()` handler is the only caller that now passes them).
- `apps/api/src/applications/applications.controller.ts`: new `GET /applications/segregation-of-duties`.
- `apps/api/src/applications/applications.module.ts`: now imports `AuditLogModule` (previously only used by the auth guard).
- `packages/contracts/src/index.ts`: new `segregationOfDutiesResponseSchema`.
- `apps/backoffice/src/lib/access.ts`, `nav-icons.tsx`: new `live-segregation` route, compliance-only, under the existing Compliance nav group.
- `apps/backoffice/src/app/(console)/live-segregation/page.tsx` (new), `apps/backoffice/src/mock/actions/applications.ts`: new `getSegregationOfDuties()` real action.
- RBAC: no new role; the new endpoint and screen are `@Roles('compliance')`/compliance-only, matching every other real oversight screen already in this codebase (`/compliance/audit`'s own role scope).
- Not touching: WF-8 (approval-matrix configuration UI) — a separate, larger piece of work, untouched by this change.
