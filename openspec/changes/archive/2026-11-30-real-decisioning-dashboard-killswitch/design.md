# Design

## Problem

`apps/backoffice/src/app/(console)/reports/decisioning/page.tsx` read
`C.killSwitch`/`C.bureauDown` from `s.cfg`, the simulated in-memory
store, for both the warning banner and the per-product "Mode" status
pill. `apps/api/src/tenant-config` already holds the real values, and
`apps/admin`'s real Decisioning controls screen already toggles them for
real. The two were never connected.

## Approach

- New `GET /tenant-config/decisioning-status` on
  `TenantConfigController`, following the exact precedent of the
  existing `GET /tenant-config/approval-authority` override:
  `@Roles('officer', 'approver', 'risk', 'compliance')`, narrower than
  the class-level `@Roles('admin')`, returning only
  `{killSwitch, bureauDown}` - not the delegated-authority fields (that's
  the sibling endpoint's job) and not `coreBankingDown` (irrelevant to
  this dashboard).
- `packages/contracts`: `decisioningStatusResponseSchema`/
  `DecisioningStatusResponse`, sibling to
  `approvalAuthorityResponseSchema`.
- `apps/backoffice/src/mock/actions/tenant-config.ts`:
  `getDecisioningStatus()`, same same-origin-proxy/zod-parse convention
  as `getApprovalAuthority()` in the same file (confusingly-named
  `mock/` directory - this file's existing functions are the real,
  apps/api-backed ones, not simulated; this change adds to that existing
  real file rather than creating a parallel one).
- The dashboard page fetches this once on mount and uses it for the
  banner and the per-product status pill; `C.automation[k]` (the static,
  real per-product automation-mode policy value) and every other stat on
  the page are untouched.

## Why two kill switches exist in this codebase, and why only one gets fixed here

`apps/backoffice/src/app/(console)/config/models/page.tsx` (the `risk`
role's own in-console kill-switch *toggle*, AIS-7) also only writes to
the simulated store - a real risk officer flipping that switch from
their own console changes nothing real. This is a second, write-side
instance of the same disconnection this change fixes on the read side,
but it belongs to a different story (AIS-7, not DEC-7) and is a write
path, not a read-only display - fixing it safely means deciding whether
staff get a second real write path to the same tenant-config row admin
already owns, or whether that control should be removed/redirected
instead. That's a product decision outside this change's scope; noted
for a follow-up, not silently left unfixed without comment.

## Why the rest of the dashboard stays simulated, with a disclosure

Straight-through rate, decision mix, override rate, and the top-referral-
trigger breakdown are 30-day aggregate statistics. No real data source
for them exists in this build (no reporting/analytics pipeline over the
real `applications` table at this scale) - inventing one would be well
beyond this gap's actual size. Per this codebase's established
"Synthetic data only" disclosure pattern (`apps/backoffice`'s own
Integrations config screen), the two bar-chart sections and the
automation table now carry an explicit `tag` naming which parts are
real and which are illustrative sample data, so a real kill-switch
state is never silently blended with fake volume numbers on the same
screen without any distinction.
