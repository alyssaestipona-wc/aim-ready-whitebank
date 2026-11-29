# Design

## Context

`ConsentEntity` (`apps/api/src/applications/consent.entity.ts`) currently
has `id`, `applicationId`, `kind`, `capturedAt`, `termsVersion` - no
`channel`. It's written in one place:
`submitApplication()`'s transaction (`applications.service.ts`, ~line
680-688), shared by `create()` (digital, calls
`this.submitApplication(user.sub, user.tenantId, dto)`) and
`createBranchAssisted()` (branch, calls `this.submitApplication(borrowerId,
officer.tenantId, dto)`). `consentRecords()` (~line 1328) is the already-
real compliance read (CMP-2) this change extends with a `channel` field and
filter. See proposal.md - Why, Non-goals.

## Goals / Non-Goals

**Goals:** close INT-4's one remaining unmet AC with the narrowest real
change - one new column, one new parameter threaded through an existing
shared method, surfaced on an already-built read.

**Non-Goals:** consent revocation (still out of scope, per CMP-2).

## Decisions

**Backfill is noted here, not elevated to an ADR**: it is a one-time,
narrowly-scoped data-migration choice for rows that predate this field
existing at all, not a standing architectural pattern — this design.md
section is the right-sized record of it; it does not warrant a
`docs/adr/` entry.

**`channel` as a plain `'digital' | 'branch'` enum column**, not a richer
channel-metadata object - these are the only two real submission paths
that exist in this codebase today (INT-2's branch-assisted and the
digital apply form); INT-3 (bulk/email) is stretch-tier and unbuilt, so a
third channel value isn't needed yet and can be added later without a
spec change to this requirement's externally observable behavior.

**`submitApplication()` gains a `channel` parameter** (not re-derived
inside the method from some other signal) - the caller already knows
unambiguously which channel it is (`create()` vs `createBranchAssisted()`),
so passing it explicitly is simpler and more honest than inferring it from,
say, the caller's role.

## Risks / Trade-offs

- [None] - purely additive: new column (nullable-free, always set at
  capture time going forward), one new parameter on an already-shared
  private method, and a field added to an already-real read.

## Migration Plan

New TypeORM migration: `channel` column on `consents` (varchar, not null,
no default - every future row sets it explicitly via the two real call
sites). Existing consent rows from before this change have no real
channel value to backfill from (both `create()` and `createBranchAssisted()`
were already real before this change, but neither recorded which was
which) - backfill them to `'digital'` as the more common/default channel,
explicitly noting in the migration that this is a best-effort backfill for
historical rows, not a claim that every one of them was in fact digital.
