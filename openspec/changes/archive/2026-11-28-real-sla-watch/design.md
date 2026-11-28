# Design

## Context

See proposal.md - Why. `apps/api`'s `GET /applications` (no filter) already returns every application in the caller's tenant with a real `slaHoursLeft: number | null` field (`apps/api/src/applications/applications.service.ts`'s `slaHoursLeft()`, computed on read from the stage's seeded SLA budget and `stageEnteredAt`, never stored). `apps/backoffice/src/mock/actions/applications.ts`'s existing `listApplications()` real action already supports calling with no filters to get the full tenant-wide list - no new endpoint or contract change is needed for this screen.

## Goals / Non-Goals

**Goals:**
- One new real screen, reusing data and components that already exist - the minimum that gives a team lead WF-2's own real "every open case, soonest due" view.

**Non-Goals:**
- Automatic escalation to a stage's configured owner - no escalation mechanism exists anywhere in `apps/api` today; already named a non-goal by the earlier `sla-watch-and-info-requests` change, tied to WF-6 (deferred).
- An editable Configuration → Workflows screen for stage SLA durations/escalation targets - no real Workflows config surface exists in `apps/admin` yet; same already-documented non-goal.
- Any change to the simulated `/sla` screen or the real `/live-applications` screen - both keep working exactly as today.

## Decisions

**New real screen at `apps/backoffice/src/app/(console)/live-sla/page.tsx`**, distinct from the simulated `/sla` and the real `/live-applications` - same "real screen kept cleanly separate from its simulated and its sibling-real counterpart" pattern this session has used for every prior real screen (`/live-applications` vs `/applications`, `/live-approvals` vs `/approvals`).

**Fetches via the existing `listApplications()` real action with no filter**, then filters out `Declined`/`Disbursed`/`Withdrawn` client-side (matching the simulated `/sla` page's own open-stage exclusion list exactly) and sorts by `slaHoursLeft` ascending (`null` last, since a `null` value means no SLA budget applies to that stage - never breached or at-risk). This mirrors the simulated screen's own `list.sort((x, y) => (x.sla ?? 0) - (y.sla ?? 0))` logic, ported rather than invented.

**KPI thresholds match the simulated screen's own values exactly**: breached is `slaHoursLeft < 0`, at-risk is `0 <= slaHoursLeft <= 2`, on track is everything else - the same thresholds `apps/backoffice`'s existing real `SlaCell` component (`live-applications/page.tsx`) already uses for its own inline badge, so the new screen's definitions can never drift from what a user already sees per-row elsewhere in the real console.

**No new nav route-key work beyond adding one `NavItem`** to `apps/backoffice/src/lib/access.ts`'s existing `NAV`/`RouteKey` map (same roles as the simulated `sla` item: `branch`, `officer`, `approver`, `ops`, `compliance`) - this alone gives the new route sidebar visibility and server-side `proxy.ts` enforcement for free, the same mechanism every prior real screen this session has used.

## Risks / Trade-offs

**[Risk]** Fetching the full tenant-wide application list client-side (no stage filter) to compute SLA aggregates is not scalable to a large tenant. **Mitigation**: acceptable for this phase's demo-scale data, consistent with every other real list screen in this codebase today; a real aggregate endpoint (like `approvals-summary`'s own precedent) can be added later if volume ever requires it - not needed to satisfy this requirement's own observable behavior today.
