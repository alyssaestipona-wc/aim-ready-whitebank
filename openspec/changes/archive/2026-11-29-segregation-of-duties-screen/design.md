# Design

## Context

See proposal.md - Why. `apps/api`'s `decide()` (`apps/api/src/applications/applications.service.ts`) already refuses an approver who recommended the case they're deciding (`recommendation.by === user.sub`), returning `{ok: false, error: '...'}`. `apps/api/src/audit-log/` already has a real, working, append-only audit mechanism (`AuditLogService.record()`/`list()`), already used by `SessionRoleGuard` to write `permission_denied` entries on an RBAC refusal - the direct precedent for this change's own audit write.

## Goals / Non-Goals

**Goals:**
- Make the already-real self-approval rule's effect visible: every blocked attempt, and every clean maker-checker pair, on one real screen.
- Reuse the existing audit-log mechanism exactly as-is; reuse already-persisted application fields for "clean pairs" rather than inventing a second audit-log write path for the much more common successful-decision case.

**Non-Goals:**
- WF-8 (approval-matrix configuration UI) - a separate, larger piece of work (new tenant-config-backed schema, new admin UI), untouched by this change.
- Any change to `decide()`'s actual refusal behavior, response shape, or the conditions under which it refuses - this change is purely additive (one audit-log write) on top of already-shipped, already-tested logic.

## Decisions

**The audit write lives inside `decide()`'s existing refusal branch, not a new method.** Matches the `SessionRoleGuard`'s own established pattern exactly: best-effort (`try`/`catch`, log-and-continue on failure), never changing the outcome of the refusal itself. A new `action: 'self_approval_blocked'` value on the same `AuditLogEntity` table - no new table, no new entity.

**`SessionUser` gains optional `email`/`role` fields**, populated only by the controller's `decide()` handler (the one caller that now needs a real actor identity for the audit write) - every other existing caller is unaffected, since the fields are optional and every other method ignores them.

**Clean maker-checker pairs are derived, not logged.** A normal, successful decision already persists everything needed to reconstruct "who recommended it, who decided it, when" (`recommendation.by`, `reviewerId`, `decidedAt` - all already columns on `ApplicationEntity`, already written by `applyDecision()`). Writing a second audit-log entry for every single decision (the overwhelmingly common case) would be pure duplication of data that already exists in a more durable, already-tested place. `segregationOfDuties(tenantId)` reads both sources (`AuditLogService.list()` filtered to the one new action value, plus a `decidedAt IS NOT NULL` application query) and merges them into one view, computed on read - the same "compute from already-real data" pattern this codebase already uses for `approvalsSummary()`'s KPIs and the real activity-history slice.

**New endpoint lives on the existing `ApplicationsController`, `@Roles('compliance')`.** Declared before `GET /:id` (same reasoning as `mine`/`approvals-summary`: a literal path segment must be matched before a param route could shadow it).

**New real screen at `apps/backoffice/src/app/(console)/live-segregation`**, under the existing Compliance nav group, compliance-only - distinct from the simulated `/compliance/audit`, which keeps working unchanged.

## Risks / Trade-offs

**[Risk]** "Clean pairs" grows unbounded as every decision is made, with no pagination in this slice. **Mitigation**: acceptable at this phase's data volumes, matching every other new real list screen this session (approvals queue, SLA watch) that also started without pagination; a follow-up can add it if volume ever warrants.

**[Risk]** `segregationOfDuties()` reads the tenant's entire audit log (`AuditLogService.list()`, unfiltered by action) and filters to `self_approval_blocked` in application memory, rather than a SQL-level filter - `AuditLogService` exposes no filtered query today. **Mitigation**: same acceptable-at-this-phase reasoning as the pagination risk above; a filtered `AuditLogService` method (or an index on `action`) is a clean follow-up if the audit log ever grows large enough for this to matter.
