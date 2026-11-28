# Design

## Context

`ApplicationEntity` (`apps/api/src/applications/application.entity.ts`) is a current-state row, not an event log: `recommendation` is overwritten/cleared by `recommend()`/`returnToOfficer()`, `infoRequestItems`/`infoRequestMessage` are cleared by `resolveInfo()`, `stageEnteredAt` is overwritten on every stage transition (it only ever holds the most recent one), and - discovered during implementation - `assigneeId`/`assignedAt` are themselves cleared by `recommend()` the moment a case moves from `Review` to `Approval` (an approver works from a shared `Approval`-stage pool, not a per-case assignment, so there is nothing left to clear it back to). `findOneForTenant()` already fetches the full `ApplicationEntity` row plus its `ConsentEntity` rows (each consent's `capturedAt` is append-only, never overwritten) to build `StaffApplicationDetail` - see `applications.service.ts`.

## Goals / Non-Goals

**Goals:**
- A real, newest-first activity history on the real application detail response, synthesized entirely from data `findOneForTenant()` already has in hand - no new table, no new writes, no migration.

**Non-Goals:**
- A true immutable audit trail of every action ever taken, including ones since overwritten (e.g. a resolved information request, or a return-then-re-recommend cycle). Building that would mean adding an append-only event-sourcing table and writing to it from every mutating method - a materially larger change than this slice, and arguably its own capability (akin to `audit-log`, which today only records permission denials). Named explicitly rather than silently shipping a history that looks complete but isn't.
- Bureau/relationship data and government-ID masking-and-reveal (the other two open bullets in WF-4's AC) - both blocked on real infrastructure (bureau detail, a captured ID field) that doesn't exist anywhere in the real pipeline today. Out of scope this round.
- Anything in `apps/web`, documents/uploads, or WF-2's already-non-goaled escalation/config gaps.

## Decisions

**Synthesize, don't log.** A pure function takes the already-fetched `ApplicationEntity` + its `ConsentEntity[]` and derives an `ActivityEvent[]` (`{ at: string (ISO), what: string, who: string | null }`), newest first. Events, in order of occurrence:
1. Submission (`createdAt`, `who: borrowerId`).
2. Each consent capture (`capturedAt`, `who: borrowerId`) - genuinely append-only, these three never get overwritten.
3. Pick (`assignedAt`, `who: assigneeId`) - only if `assignedAt` is set; gone the moment `recommend()` runs (it clears both fields moving the case into the approver's shared pool), so a fully-decided case never shows its own pick event, only a picked-but-not-yet-recommended one does.
4. Recommendation (`recommendation.recommendedAt`, `who: recommendation.by`) - only if `recommendation` is currently set (a prior, superseded recommendation is gone by the time this reads it - that's the named limitation).
5. Decision (`decidedAt`, `who: reviewerId`, labelled "Approved"/"Declined" from `declineReasonCode`) - only if `decidedAt` is set.
6. A currently-active information request (`stageEnteredAt`, `who: null` - the requesting officer isn't stored) - only if `stage === 'Info requested'`. This is the one place `stageEnteredAt` is safe to use for a history entry, since it is guaranteed accurate for the application's *current* stage; using it for any other stage would risk mislabelling a transition that happened for an unrelated reason (a later stage change overwrites it with no record of what the earlier one was).

**No new column, no migration.** Every event is derived from a field already written by an existing method for its own reasons. Adding real event-sourcing (e.g. an `application_events` table, every mutator appending a row) would be straightforward to add later without any shape change to this response - but is out of scope here per the Non-Goals above.

**Contracts**: `staffApplicationDetailSchema` gains `history: ActivityEvent[]`, with `activityEventSchema` as its own small exported schema (reusable if a future change needs it elsewhere).

## Risks / Trade-offs

**[Risk]** The history can look sparse or anachronistic for a case that went through a return-then-re-recommend cycle, or an already-resolved information request - a viewer might assume the history is complete when parts are silently missing. **Mitigation**: the real detail screen's activity-history section carries a brief, honest note ("reflects the application's current state, not a full action log") rather than presenting it as if it were a complete audit trail.
