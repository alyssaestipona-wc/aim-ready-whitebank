# Design

## Problem

Two real gaps in `apps/backoffice`'s already-shipped `/live-applications`
screen, found by directly exercising the running app rather than trusting
the tracker's `done` status:

1. `branch`/`officer` still land, after sign-in, on the original simulated
   `/queues` screen (`src/lib/access.ts`'s `LANDING` map), not the real
   screen sitting right next to it.
2. The real screen's "Team queue" tab passes no `queue` filter to
   `apps/api` at all (`tab === "team" ? undefined : tab`), so it silently
   returns every application in the tenant, any stage - not a team queue
   in any meaningful sense.
3. The real screen's rows and KPI tiles don't cover everything WF-1's AC
   asks for: no applicant name, no referral reason, no KPI tiles at all
   (the simulated screen had KPI tiles; the real one never grew them).

## Approach

### Backend (`apps/api`)
- `ListApplicationsDto.QueueFilter` gains `'team'` alongside `'mine'`/`'unassigned'`.
  A new `TEAM_QUEUE_STAGES = ['Review', 'Info requested']` constant defines
  the shared pool - the two stages a case sits in while it's genuinely
  being worked by a team rather than already past review.
- `findAllForTenant()`'s stage resolution: `queue: 'team'` resolves to
  `stage IN TEAM_QUEUE_STAGES` unless a caller also passes an explicit
  `stage` filter, which must itself be one of those two stages (validated
  the same way the existing `unassigned`+`stage` check already works).
- `StaffApplicationListItem` gains `applicantName` (batch-resolved via one
  extra `users.find({ id: In(borrowerIds) })` query per list call, not
  N+1) and `referralReason` (the decision record's existing `trigger`
  field, already stored, never previously exposed on the list row).
- New `queueCounts(user)` method, mirroring `approvalsSummary()`'s own
  count-query pattern: `mine`/`unassigned`/`bankWideOpen` are plain
  `repository.count()` calls; `pastSla` is computed in application code
  over the (small) team-queue row set, since `slaHoursLeft` is derived from
  `stageEnteredAt` at read time, not a stored column a `COUNT` can filter
  on directly. New `GET /applications/queue-counts` route, same
  `STAFF_ROLES` gate as the list route.

### Frontend (`apps/backoffice`)
- `LANDING.branch`/`LANDING.officer` → `"live-apps"` (was `"queues"`).
- `RouteKey`'s `"queues"` variant removed; the `queues` nav entry and its
  icon-map entry removed. `live-apps`'s nav label becomes "Work queues"
  (was "Real applications" - accurate when it was a secondary screen,
  misleading once it's the primary one).
- `/live-applications/page.tsx`: the `team` tab now passes `queue: tab`
  directly (the `undefined` special-case is gone now that `team` is a real
  server-side filter); adds the KPI-tile row (reusing `Kpi`/`KpiGrid`,
  same components the simulated screen used) fetched from the new
  `getQueueCounts()` action; adds `Applicant`/`Top reason` columns.
- The simulated `/queues/page.tsx` is deleted outright, not just unlinked -
  its own route, its own test coverage (`work-screens.test.tsx`'s `queues`
  describe block, which the real screen's own existing Pick-button tests
  in `live-applications.test.tsx` already cover equivalently).

## Why this isn't a bigger rewrite

`branch`'s own AC clause ("applications from their own branch, including
drafts") isn't fully implementable today - `ApplicationEntity` has no
branch association, and introducing one is a real schema/data-model change
out of proportion to "point branch/officer at the real screen that already
exists." Flagged explicitly in proposal.md's non-goals rather than silently
dropped or faked.

## Alternatives considered

- **Give "Team queue" its own dedicated counts-only endpoint instead of
  widening `queue-counts`.** Rejected: `approvalsSummary()`/
  `bookingReconciliation()` already establish the one-endpoint-per-screen
  pattern for this codebase; a single `queue-counts` endpoint matches that
  precedent and avoids the KPI tiles needing four separate round trips.
- **Compute `pastSla` with a raw SQL `stage_entered_at` interval
  comparison instead of fetching team rows into application code.**
  Rejected: the per-stage SLA budget (`SLA_HOURS`) already lives in
  TypeScript, not SQL, and duplicating that logic into a raw query risks
  the two drifting apart; fetching the (small, team-scale) row set and
  reusing the existing `slaHoursLeft()` helper keeps one source of truth.
