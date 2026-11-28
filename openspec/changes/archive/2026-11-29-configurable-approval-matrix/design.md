# Design

## Context

See proposal.md - Why. `apps/api/src/tenant-config/` already turned `killSwitch`/`bureauDown` from hardcoded constants into real, one-row-per-tenant config (`decisioning-recommendation-and-overrides`): `TenantConfigEntity` (table `tenant_config`), `TenantConfigService.get(tenantId)`/`set(tenantId, patch)` (query-builder `UPDATE ... WHERE tenant_id = :tenantId`, checking `affected !== 1`), a `GET`/`PATCH /tenant-config` controller (`@Roles('admin')` at class level), and a real `apps/admin` screen (`decisioning-controls/page.tsx`) that confirm-gates each toggle via `ConfirmDialog`. `decide()` already injects `TenantConfigService` and reads `killSwitch`/`bureauDown` from it on every call. `APPROVER_AUTHORITY` is the one remaining hardcoded constant `decide()` still reads directly from `policy.ts`.

## Goals / Non-Goals

**Goals:**
- Move the single delegated-authority profile (`{limit, grades}`) `decide()` already enforces into the same real `tenant_config` row, with a read-only staff view and an editable admin view - the minimum that closes WF-8's own AC for what's actually enforced today.

**Non-Goals:**
- A full multi-level approval matrix (multiple authority levels, per-product rows, exception-type routing to credit committee) - the existing simulated `/config/matrix` screen already prototypes this richer shape for a future multi-approver-level system; this change doesn't build that system, only makes the one profile `decide()` actually reads real. Left as a clearly bigger follow-on, same as this session's other honestly-scoped slices.
- Related-party/insider/policy-exception routing (WF-8's own third AC bullet) - no real concept of "exception type" exists anywhere in the real pipeline; out of scope.
- Per-product authority limits - `decide()` enforces one limit regardless of product today; this change doesn't change that, only makes the existing single limit configurable.

## Decisions

**Extend the existing `TenantConfigEntity`/`TenantConfigService`, don't add a new entity.** The delegated-authority profile is tenant-wide, one row per tenant - structurally identical to `killSwitch`/`bureauDown` - so it belongs on the same row, not a new table. `approverAmountLimit: number` (integer centavos) and `approverGrades: string[]` (Postgres `text[]`) are added as nullable-with-defaults columns via migration, seeded with `APPROVER_AUTHORITY`'s old values (`1,000,000` pesos in centavos, `['A','B','C']`) so real behavior is unchanged the moment this deploys.

**`decide()` reads from `TenantConfigService.get()` instead of the `APPROVER_AUTHORITY` constant**, exactly mirroring how it already reads `killSwitch`/`bureauDown` there instead of `POLICY.killSwitch`. The constant is removed once nothing reads it, rather than left as dead code.

**Read-only staff view is a new, minimal real screen** (`apps/backoffice/src/app/(console)/live-matrix/page.tsx`), not an extension of the existing real `/live-approvals` screen - WF-8's own AC scopes this to "every permitted role" (approver, risk, compliance), a broader audience than `/live-approvals`'s approver-only scope, so a shared standalone screen is the correct shape rather than bolting it onto an approver-specific page.

**Editable admin view extends the existing real `decisioning-controls` screen** with a third confirm-gated control, rather than a new admin screen - it's the same "real decisioning controls" capability DEC-7 already established, and the existing screen's own description already frames it as the tenant's real decisioning levers.

## Risks / Trade-offs

**[Risk]** Changing the amount limit takes effect on the very next `decide()` call, with no transition window for an application already routed to an approver under the old limit. **Mitigation**: this matches `killSwitch`/`bureauDown`'s own already-accepted behavior (both take effect immediately on the next new application) - consistent, not a new risk class this change introduces.
