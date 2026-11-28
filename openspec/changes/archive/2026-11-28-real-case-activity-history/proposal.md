# Proposal

## Why

WF-4's "review a case from one unified screen" is mostly real already (stage, decision summary, rule-by-rule results, consents), but its "full activity history lists every action with who did it, what happened and when, newest first" bullet has no real equivalent at all today — `StaffApplicationDetail` carries only point-in-time fields, never a timeline. Staff working the real detail screen currently cannot see, in one place, when a case was submitted, picked, recommended, or decided. The rest of WF-4's remaining gaps (bureau/relationship data, government-ID masking-and-reveal) are genuinely blocked on infrastructure that doesn't exist anywhere in the real pipeline yet (bureau data is a bare enum string with no provider/trade-line detail; no government-ID field is captured anywhere in real intake) — those stay out of scope, same as this session's other named cross-epic blockers.

## What Changes

- A real, read-only activity history synthesized from an application's own already-persisted fields: submission, each consent capture, pick, recommendation, and decision (approve/decline) — no new audit-log table, no new writes. Reuses the data `findOneForTenant()` already fetches.
- **Known, named limitation**: several real fields are overwritten or cleared as a case progresses (`recommendation` is nulled by `returnToOfficer()`; `infoRequestItems`/`infoRequestMessage` are nulled by `resolveInfo()`; `stageEnteredAt` holds only the most recent transition). The synthesized history reflects whatever is *currently* retained on the row, not a true immutable append-only log of every action ever taken — a prior return-then-re-recommend cycle, or an already-resolved information request, will not appear once its fields are overwritten. This is documented as an explicit, honest scope boundary, not silently dropped. A currently-active information request (case presently in `Info requested`) is shown, since `stageEnteredAt` is accurate for the application's *current* stage.
- A new activity-history section on the real application detail screen in `apps/backoffice`.

## Capabilities

### Modified Capabilities
- `application-intake`: `StaffApplicationDetail`'s response gains a synthesized, newest-first activity history.
- `staff-console`: the real application detail view gains an activity-history section.

## Impact

- `apps/api/src/applications/applications.service.ts`: new `ActivityEvent` type and a pure synthesis function reused by `findOneForTenant()` — no new queries, no new columns, no migration.
- `packages/contracts/src/index.ts`: `staffApplicationDetailSchema` gains a `history` array field.
- `apps/backoffice/src/app/(console)/live-applications/[id]/page.tsx`: new read-only activity-history list.
- Not touching: bureau/relationship data, government-ID masking/reveal (both genuinely blocked, named non-goals), anything in `apps/web` or documents/uploads (a sibling change's territory), WF-2's escalation/config gaps (already non-goaled by an earlier change).
