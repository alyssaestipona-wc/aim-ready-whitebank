# Proposal: Decisioning dashboard shows the real kill-switch/bureau-down state

## What

`apps/backoffice`'s Decisioning dashboard (`/reports/decisioning`, the
`risk` role's default landing screen) reads its kill-switch/bureau-down
banner and per-product "Mode" status purely from the simulated `@/mock`
store, completely disconnected from the real `tenant-config` table that
`apps/admin`'s real Decisioning controls screen already reads and writes.

Add a new, narrowly-scoped real endpoint (`GET
/tenant-config/decisioning-status`, mirroring the existing
`approval-authority` endpoint's pattern) and wire just the
kill-switch/bureau-down parts of this one dashboard to it.

## Why

A live simulation of Flow 1/Flow 2 (both now fully real, end-to-end)
surfaced this as a genuine MVP gap: DEC-7 ("Fail safe when a dependency
is unavailable") requires the kill-switch/bureau-down automation state be
"visible on the Decisioning dashboard's automation-by-product view," but
the screen that's supposed to show this - the `risk` role's own default
landing page - shows fake, static data that can never reflect a real
toggle made from the admin console. A risk officer could watch referral
volume spike for a real reason and see no real explanation on the one
screen built to show it.

## Scope

In scope: the kill-switch/bureau-down banner and the per-product "Mode"
status pill on `/reports/decisioning`, backed by a new real endpoint.

Out of scope: the rest of the dashboard (straight-through rate, decision
mix, override rate, top referral triggers, per-product straight-through/
mix percentages) - these are aggregate volume statistics with no real
equivalent data source in this build, and stay illustrative sample data,
now explicitly labeled as such (previously undisclosed). Per-product
automation mode (`live`/`shadow`/`off`) is a static policy value
(`apps/api/src/applications/policy.ts`), already real/unchanging in
spirit; left as-is. `apps/backoffice`'s own `/config/models` screen (a
*different* real-vs-simulated gap - a `risk`-role write path that also
only toggles the simulated store, confirmed during this change but
belonging to AIS-7, a separate story) is explicitly out of scope here.

## Non-goals

Does not change how the kill switch or bureau-down flag is toggled
(still only via `apps/admin`'s real Decisioning controls screen). Does
not add per-product automation-mode editing to this dashboard - it's
still a read-only view for staff, per the existing `staff-console` spec's
own phrasing ("Every other configuration screen SHALL be read-only, with
no publish path").
