# Proposal

## Why

WF-4 ("Review a case from one unified screen") is the last remaining core
(non-stretch, non-defer) MVP gap. The API/data-model primitive (bureau/
relationship data, masked + revealable government ID) already shipped
(`real-bureau-and-identity-detail`). Every other part of the unified
screen - stage tracker, decision summary, rule-by-rule results, decision
record, activity history - is already real and already shown. This
change wires the primitive into the real backoffice detail screen,
closing WF-4 entirely.

## What Changes

- The real application detail screen
  (`apps/backoffice/src/app/(console)/live-applications/[id]/page.tsx`)
  gains a "Bureau & relationship" section showing bureau score, trade
  lines, utilisation, delinquencies, deposit balance, monthly inflows,
  and existing loans - already returned by `findOneForTenant()`, simply
  not yet rendered.
- The same section shows the government ID masked by default
  (`•••• •••• 1234`) with a "Reveal" button; clicking it calls the
  already-real `GET /applications/:id/government-id` endpoint and shows
  the real value for the rest of that page view (not persisted anywhere
  client-side beyond the current render).

**Non-goals (explicit):**
- Any change to `apps/api` or `packages/contracts` - both are already
  real and unchanged; this is a pure UI-consumption change.
- A reveal appearing in the real activity-history list (the prior
  slice's own forward-pointer). Decided: no. The real `history` array is
  structurally synthesized only from fields already stored on the
  application's own row (submission, consent, pick, recommendation,
  decision) - a reveal changes nothing on that row, so there is no field
  for a history entry to reconstruct from, unlike the simulated console's
  own separate, differently-built Case-detail prototype. The reveal
  stays audit-logged only (already shipped), consistent with the real
  history requirement's own existing wording ("reflects only data
  currently retained on the application's own row").

## Capabilities

### Modified Capabilities
- `staff-console`: the real application detail screen gains the bureau/
  relationship section and the masked-ID-with-reveal control.

## Impact

- `apps/backoffice/src/app/(console)/live-applications/[id]/page.tsx`:
  new section, new reveal action.
- `apps/backoffice/src/mock/actions/applications.ts` (or the equivalent
  real-data client module): new `revealGovernmentId(id)` client function.
- No RBAC change (same staff roles that already view this screen).
- No `apps/api`/`packages/contracts` change.
