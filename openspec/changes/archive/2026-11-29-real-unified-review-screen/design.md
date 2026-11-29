# Design

## Context

`findOneForTenant()` already returns `borrowerProfile` (bureau score,
trade lines, utilisation, delinquencies, deposit balance, monthly
inflows, existing loans, masked government ID) on every
`StaffApplicationDetail` response - shipped, unchanged by this slice.
`GET /applications/:id/government-id` already exists, audit-logged,
reusing the same staff role set the detail route uses. The real detail
screen (`apps/backoffice/src/app/(console)/live-applications/[id]/page.tsx`)
already has an established "add a new section" pattern (the "Bank
statement analysis" section, conditionally rendered). See proposal.md -
Why, Non-goals.

## Goals / Non-Goals

**Goals:** wire the already-real primitive into the already-real screen,
closing WF-4.

**Non-Goals:** any `apps/api`/`packages/contracts` change; reveal
appearing in the real activity history (explicit non-goal, structural
reason given in proposal.md).

## Decisions

**Reveal is a per-view client action, not persisted state** - clicking
"Reveal" calls the real endpoint and swaps the masked value for the real
one in the component's own local state for the current render only;
navigating away and back re-masks it (a fresh `findOneForTenant()` read
always returns the masked form). Matches the AC's own framing ("viewing
the full number requires an explicit 'Reveal' action") as a per-visit
action, not a standing preference.

**New section placed alongside, not inside, the existing decision
summary** - bureau/relationship data is borrower-level context for the
reviewer, not part of the decision record itself; keeping it a visually
distinct section (like "Bank statement analysis" already is) avoids
conflating "what the system decided" with "what the borrower's profile
looks like."

## Risks / Trade-offs

- [None] - this slice only renders already-real, already-tested data and
  calls an already-real, already-tested endpoint. No new backend
  surface, no new data shape.
