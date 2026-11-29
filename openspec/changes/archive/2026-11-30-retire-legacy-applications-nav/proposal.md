# Proposal

## Why

A live end-to-end simulation of both MVP flows found that `apps/backoffice`'s
simulated "All applications" (`/applications`) and "New assisted application"
(`/applications/new`) screens were still in nav for `branch`/`officer`/
`approver`/`compliance` - the exact same roles who now land on the real
`/live-applications`/`/live-applications/new` screens by default (WF-1).
Clicking "All applications" dropped them into a fully parallel, fake universe
of cases with no real backing. The user asked this be fixed since it affects
the MVP.

Separately, the same investigation found WF-4's spec already requires a
visual stage tracker and an immutable "Decision record" action - both existed
only on the simulated case-detail screen, never on the real
`/live-applications/[id]` screen, even though the underlying data
(`data.stage`, `data.decision`'s `bands`/`inputs`) was already returned by the
real API.

## What Changes

- `/live-applications/[id]` gains a real stage tracker (adapted to the real
  stage set: no real `Submitted`/`Checks` pre-stage exists, since the decision
  pipeline runs synchronously at creation) and a real "Decision record"
  immutable-snapshot dialog, using data the API already returns - no backend
  change needed.
- The simulated "All applications" list (`/applications`) and its
  `NewAppButton` are deleted outright, and their nav entries removed. Nothing
  else depends on the list page itself.
- The simulated "New assisted application" nav entry (`/applications/new`) is
  removed from nav, but its route file is **kept** - `components/case/
  actions-card.tsx`'s Draft-resume action still links `/applications/new?
  draft=`, and that action-card is itself still a real dependency of
  `apps/backoffice`'s `intake` (INT-3, stretch) and `compliance/aml` screens,
  which still link into the simulated case-detail page
  (`/applications/[id]`) with simulated case ids. Retiring case-detail would
  break those two screens, which are outside this change's scope - same
  "kept because something else still reaches it" reasoning this codebase
  already used for `/booking`/`/exceptions` (PR #52).
- Fixes a real access-control bug this investigation surfaced: removing a
  route from the `NAV` array also silently removes its role gate (`allowed()`/
  `matchRoute()` both key off `NAV_ITEMS`), and the existing `caseMatch` regex
  in `matchRoute()` greedily matches `/applications/new` too (treating "new"
  as a case id), wrongly granting it to every `CASE_ROLES` member instead of
  just `branch`/`officer`. Added an explicit exact-path check ahead of that
  regex, mirroring the existing `case`/`product`/`template` pattern.

## Capabilities

No tracked requirement changes - `skip_specs: true`. The stage tracker and
decision record already exist as general requirements in
`openspec/specs/staff-console/spec.md` ("Decision record is reproducible"
etc.); this change makes the real screen satisfy them too, it doesn't add new
behavior. The nav/route retirement is implementation-level cleanup of a
duplicate, legacy path - the roles' actual entitlements are unchanged.

## Impact

- `apps/backoffice/src/app/(console)/live-applications/[id]/page.tsx`
- `apps/backoffice/src/app/(console)/applications/page.tsx` (deleted)
- `apps/backoffice/src/app/(console)/applications/[id]/page.tsx` (breadcrumb only)
- `apps/backoffice/src/app/(console)/applications/new/assisted-application.tsx` (breadcrumb only)
- `apps/backoffice/src/components/new-app-button.tsx` (deleted)
- `apps/backoffice/src/lib/access.ts`
- `apps/backoffice/src/components/console-shell.tsx`
- `apps/backoffice/src/components/nav-icons.tsx`
- `apps/backoffice/src/__tests__/work-screens.test.tsx`
- `apps/backoffice/src/__tests__/live-applications.test.tsx`
- `apps/backoffice/src/__tests__/proxy.test.ts`
