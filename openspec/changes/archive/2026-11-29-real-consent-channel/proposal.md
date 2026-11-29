# Proposal

## Why

INT-4 ("Capture consent with full provenance") is a core (non-stretch,
non-defer) story, still `in_progress`. Its one remaining unmet AC: "Each
consent record stores... the channel it was captured on." Consent
capture itself is already real (`ConsentEntity`: kind, terms version,
captured-at), but no `channel` field exists anywhere (confirmed via grep).
This was deliberately scoped out of the earlier `real-consent-records-
screen` change (CMP-2) as a documented non-goal, pending this follow-up.

## What Changes

- `ConsentEntity` gains a `channel` column (`'digital' | 'branch'`),
  set once at capture time, never editable after.
- `submitApplication()` (shared by the digital `create()` path and the
  branch-assisted `createBranchAssisted()` path) is parameterized by
  channel: `create()` passes `'digital'`, `createBranchAssisted()` passes
  `'branch'` - no behavior change to validation or the decision pipeline,
  purely an extra field on the consent rows it already writes.
- The already-real compliance consent-records endpoint/screen (CMP-2)
  now includes and can filter by channel.

**Non-goals (explicit, unchanged from CMP-2):** consent revocation still
does not exist anywhere in this codebase; out of scope here too.

## Capabilities

### Modified Capabilities
- `application-intake`: adds the `channel` field to consent capture and to
  the existing compliance consent-records read.
- `staff-console`: the existing real consent-records screen gains a
  channel column/filter.

## Impact

- `apps/api/src/applications/consent.entity.ts`: new column + migration.
- `apps/api/src/applications/applications.service.ts`: `submitApplication()`
  gains a `channel` parameter; `consentRecords()`'s response and filter
  gain `channel`.
- `packages/contracts`: `channel` added to the consent-record response
  schema. The list filter itself is `ListConsentRecordsDto`
  (`apps/api/src/applications/dto/list-consent-records.dto.ts`), a local
  class-validator DTO, not a `packages/contracts` schema — it gains a
  `channel` filter field directly, unchanged in kind.
- `apps/backoffice`: consent-records screen shows and can filter by
  channel.
- No RBAC change; no change to consent capture's validation or the
  decision pipeline.
