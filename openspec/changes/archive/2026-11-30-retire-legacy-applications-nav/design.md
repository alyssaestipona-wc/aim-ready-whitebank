# Design

## What was actually safe to retire, and what wasn't

The directive that started this change assumed the whole simulated
applications/case-detail/booking/exceptions cluster could be retired in one
pass, mirroring PR #52's `/booking`/`/exceptions` retirement. Tracing the
actual dependency graph (not just the parent-screen pair the directive named)
found it's more tangled than that:

- `components/case/actions-card.tsx` (the simulated case-detail screen's
  "Next action" card) links into `/booking`, `/exceptions`, and
  `/applications/new?draft=` depending on stage - already known from PR #52
  for the first two.
- `apps/backoffice/src/app/(console)/intake/page.tsx` (INT-3, stretch) and
  `apps/backoffice/src/app/(console)/compliance/aml/page.tsx` both link
  directly into `/applications/${id}` (the simulated case detail), with
  simulated case ids that don't exist in the real database - these are
  genuinely separate screens, out of this change's scope, that still need a
  working case-detail page to land on.

So `/applications/[id]` (case detail) and `/applications/new` (assisted
application) **stay** - deleting them would 404 `intake`, `compliance/aml`,
and the Draft-resume/booking-stage actions on the case-detail screen itself.
What's actually redundant and safe to delete outright is narrower: the bare
list screen (`/applications`, "All applications") and its own
`NewAppButton` - nothing else reaches the list page itself, only the
individual case-detail/new-application pages it used to link to.

## The access-control bug this surfaced

`apps/backoffice/src/lib/access.ts`'s `allowed()`/`matchRoute()` both resolve
a route's role-gate by looking it up in `NAV_ITEMS` (the flattened `NAV`
array). Removing a route's nav entry removes its gate along with it - unless,
like `case`/`product`/`template`, it has its own explicit handling outside
the `NAV_ITEMS` lookup.

Removing the `new-app` nav entry (for `/applications/new`) without adding
that explicit handling left it in a worse state than simply ungated: the
existing `caseMatch` regex (`/^\/applications\/([^/]+)$/`) greedily matches
`/applications/new` too, treating `"new"` as a case id and granting it to
every `CASE_ROLES` member (`branch`, `officer`, `approver`, `ops`,
`compliance`, `risk`) instead of just `branch`/`officer`. Caught by
`proxy.test.ts`'s own existing role-matrix table (`approver`/`compliance`
expected a `/denied` rewrite for this path and didn't get one).

Fixed with the same pattern `case`/`product`/`template` already use: an
explicit exact-path check in `matchRoute()` (placed *before* the `caseMatch`
regex, since order matters here) returning a dedicated `new-app` key, and a
`NEW_APP_ROLES` check in `allowed()` for that key - same `["branch",
"officer"]` roles the retired nav entry had.

## Stage tracker and decision record

Both use data the real API already returns - `data.stage` (a real
`ApplicationStage` string) and `data.decision` (the real `DecisionRecord`
from `packages/core`, which includes `bands` and the full `inputs` snapshot;
the page's own prior `Decision` type cast just narrowed past them without
rendering them). No backend change.

The real stage set (`Review`, `Info requested`, `Approval`, `Offer`,
`Documentation`, `Booking`, `Pending checker`, `Declined`, `Disbursed`,
`Withdrawn`) has no `Submitted`/`Checks` pre-stage - the decision pipeline
runs synchronously at creation, so an application is already past both the
moment it's queryable. The real tracker uses `Review → Approval → Offer →
Documentation → Booking → Disbursed`, collapsing `Info requested` into
`Review` and `Pending checker` into `Booking` for tracker purposes - the same
collapse the simulated screen's own tracker already used for its own stage
set.

## Non-goals

- Retiring `intake`/`compliance/aml` or converting them to real data sources -
  out of scope, not requested.
- Retiring `/applications/[id]`/`/applications/new` - blocked by the real
  dependencies above; revisit only if `intake`/`compliance/aml` are
  themselves ever converted to real screens with real case ids.
