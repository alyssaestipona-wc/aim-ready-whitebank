# Proposal

## Why

Epic 4's WF-8 ("Enforce delegated authority automatically") is only half real: `decide()` already enforces delegated authority, but against a hardcoded constant (`APPROVER_AUTHORITY` in `apps/api/src/applications/policy.ts`), not real tenant configuration. WF-8's own AC requires the matrix to be "visible read-only to every permitted role and editable only in Configuration → Approval matrix" — today there is no real way to see or change it short of editing code. This is the same gap `DEC-7`'s kill-switch/bureau-down flags had before `decisioning-recommendation-and-overrides` made them real tenant config; this change does the same thing for the approver's delegated-authority limit.

## What Changes

- `APPROVER_AUTHORITY` (amount limit + allowed grades) moves from a hardcoded constant into the existing `tenant_config` table, following the exact precedent `killSwitch`/`bureauDown` already established: a new `GET`/`PATCH /tenant-config` response field pair, read by `decide()` instead of the old constant.
- A new real, read-only view in `apps/backoffice` showing the current delegated-authority limit and allowed grades.
- A new real, editable view in `apps/admin`'s existing real `decisioning-controls` screen, confirm-gated the same way the kill switch and bureau-down flag already are.

## Capabilities

### New Capabilities
(none)

### Modified Capabilities
- `application-intake`: "Approval is refused above the approver's delegated authority" changes from a seeded constant to real tenant configuration - the refusal behavior itself is unchanged, only where the limit comes from.
- `staff-console`: gains a real, read-only delegated-authority view.
- `admin-console`: gains a real, editable delegated-authority control on the existing real Decisioning controls screen.

## Impact

- `apps/api/src/tenant-config/tenant-config.entity.ts`: new `approverAmountLimit` (integer centavos), `approverGrades` (text array) columns.
- `apps/api/src/tenant-config/tenant-config.service.ts`: `TenantConfig` type gains both fields; `get()`/`set()` carry them through unchanged otherwise.
- `apps/api/src/tenant-config/dto/update-tenant-config.dto.ts`: validated optional fields for both.
- `apps/api/src/applications/applications.service.ts`: `decide()` reads the limit/grades from `TenantConfigService.get()` instead of the `APPROVER_AUTHORITY` constant (same injection `decide()` already has for `killSwitch`/`bureauDown`).
- `apps/api/src/applications/policy.ts`: `APPROVER_AUTHORITY` constant removed once nothing reads it; a migration seeds the `tenant_config` row with its old values so behavior is unchanged at deploy time.
- `packages/contracts/src/index.ts`: `tenantConfigResponseSchema`/`updateTenantConfigRequestSchema` gain the two new fields.
- `apps/backoffice/src/app/(console)/live-matrix/page.tsx` (new): real, read-only, roles `approver`/`risk`/`compliance` (same audience the existing simulated `/config/matrix` screen already serves).
- `apps/admin/src/app/(console)/decisioning-controls/page.tsx`: gains a third real, confirm-gated control for the delegated-authority limit/grades, alongside the existing kill-switch/bureau-down ones.
- Not touching: `apps/backoffice`'s simulated `/config/matrix` (unchanged, still its own independent mock-store matrix per ADR-0003/0005). A full multi-level matrix (per-product rows, exception-type routing, multiple authority levels) is explicit non-goal this round - this closes WF-8's own AC for the single delegated-authority profile `decide()` actually enforces today, not the richer matrix shape the simulated screen prototypes for a future multi-approver-level system.
