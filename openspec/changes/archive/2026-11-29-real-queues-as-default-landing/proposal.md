# Proposal: Make the real work-queues screen the branch/officer landing experience

## What

WF-1 ("See only the work that's mine") is tracked `done`, but `branch` and
`officer` staff roles still land, by default, on the original simulated
`/queues` screen (in-memory mock engine, seeded fixture data) rather than
the real, `apps/api`-backed `/live-applications` screen that already
existed alongside it. Close this gap for real:

- Make `/live-applications` the `branch`/`officer` landing screen; retire
  the simulated `/queues` page.
- Give the real screen's "Team queue" tab actual meaning: today it silently
  requests every application in the tenant regardless of stage (the `queue`
  filter was never wired for "team" server-side). It now scopes to the
  shared `Review`/`Info requested` pool, matching WF-1's own description of
  a team's shared referral queue.
- Add the two columns WF-1's AC specifies that were missing from the real
  screen's rows: applicant name and the decision pipeline's top referral
  reason.
- Add the real screen's own KPI tiles (my queue, team queue, past-SLA,
  bank-wide open), computed from real data via a new `GET
  /applications/queue-counts` endpoint — mirroring this codebase's existing
  `approvalsSummary()`/`bookingReconciliation()` pattern, not hardcoded.

## Why

The Lending Tracker's `done` status for WF-1 was set when the real screen's
tabs/Pick action existed, but the screen a `branch`/`officer` user actually
lands on after signing in was never swapped away from the simulated one,
and the "Team queue" tab's server-side filter was never actually
implemented (it silently fell back to "every application, any stage" -
not a team queue). Found and confirmed by direct investigation of the live
app, not by reading tracker status alone.

## Scope

In scope:
- `apps/backoffice`'s `LANDING`, nav, and the `/live-applications` screen.
- `apps/api`'s `findAllForTenant()` (`team` queue filter), a new
  `queueCounts()` method/route, and `StaffApplicationListItem`'s
  `applicantName`/`referralReason` fields.
- `packages/contracts`' `staffApplicationListItemSchema` and a new
  `queueCountsSchema`.
- Deleting the simulated `/queues` page.

Out of scope:
- `approver`/`ops`/`opssup`/`risk`/`compliance`'s own landing screens
  (`/approvals`, `/booking`, `/reports/decisioning`, `/compliance/audit`) -
  unaffected, already their own real-or-simulated screens per their own
  stories.
- The separate simulated `/applications` ("All applications") flat list -
  a different screen, different story, untouched.
- Real file-upload/document-generation work (already closed, separate
  change).

## Non-goals

Does not add a per-branch scoping concept for the `branch` role (e.g.
"only this branch's drafts") - `ApplicationEntity` has no branch
association today, and adding one is a larger, separate data-model change.
The real screen scopes `branch` the same way it scopes `officer` (tenant-
wide `mine`/`team`/`unassigned`), which is a real, honest narrowing of
WF-1's branch-specific AC clause - flagged here, not silently hidden.
