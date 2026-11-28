# Proposal

## Why

`slaHoursLeft` is already real and already exposed on every real application list/detail response from `apps/api` (`applications.service.ts`'s `slaHoursLeft()`), and the existing real `/live-applications` screen already shows it inline per row. But there is no real screen that gives a team lead WF-2's own view: every open case ordered soonest-due first, with breached/at-risk counts surfaced as KPI tiles. The only screen with that shape today is the simulated `/sla`, reading the mock store. This is a pure read/sort/aggregate screen over data that is already real - no backend or contract work is needed.

## What Changes

- A new real (non-simulated) SLA-watch screen in `apps/backoffice`, distinct from the simulated `/sla` and from the existing real `/live-applications`: lists every open real application (not `Declined`/`Disbursed`/`Withdrawn`), soonest-due first, with Breached/Due-within-2-hours/On-track KPI tiles computed from the real data already returned.
- Fixes a stale Lending Tracker entry: WF-5 ("An officer can request information from the borrower") is marked `in_progress` but is fully built and tested already (confirmed via the archived `sla-watch-and-info-requests` change's own fully-checked tasks.md) - marked `done` as part of this change's tracker update.

## Capabilities

### New Capabilities
(none)

### Modified Capabilities
- `staff-console`: gains a real SLA-watch screen requirement, the same way the console already carries both simulated and real versions of other screens side by side.

## Impact

- `apps/backoffice/src/app/(console)/live-sla/page.tsx` (new route) - real screen, reusing the existing real `listApplications()` action (no filter, to get the full tenant-wide open set) and `Kpi`/`KpiGrid`/`ListView` from `@aim-ready/ui`, the same components the simulated `/sla` and the real `/live-approvals` screens already use.
- Not touching: `apps/api`, `packages/contracts`, `apps/web` - no backend or contract change needed since `slaHoursLeft` is already real and already typed on `StaffApplicationListItem`.
- Not touching: the existing simulated `/sla` screen (unchanged) or the existing real `/live-applications` screen (unchanged).
- Explicit non-goals, consistent with the already-archived `sla-watch-and-info-requests` change's own stated non-goals: automatic escalation to a stage's configured owner (no escalation mechanism exists anywhere in `apps/api`), and an editable Configuration → Workflows screen (no real Workflows config surface exists in `apps/admin` yet - only `decisioning-controls` does). Both stay out of scope this round, same as that change left them.
- RBAC: no new role; the new screen is reachable by the same staff roles the simulated `/sla` and real `/live-applications` screens already allow (branch, officer, approver, ops, compliance), wired through the existing `apps/backoffice/src/lib/access.ts` nav/route map.
