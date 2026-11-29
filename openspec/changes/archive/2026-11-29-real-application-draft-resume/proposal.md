# Proposal

## Why

INT-1 (Flow 1's own primary story, core/non-stretch) is still `in_progress`
after the real loan calculator shipped. Its one remaining gap: "An incomplete
application saves automatically and can be resumed from any channel for 30
days (configurable); it is not lost if I close the app." No draft/resume
concept exists anywhere in `apps/api` or `apps/web` today (confirmed via
grep for `draft`/`resume`/`autosave` in both).

## What Changes

- New `ApplicationDraftEntity`: one row per (tenantId, borrowerId,
  productCode), holding every `CreateApplicationDto` field as optional
  (a draft may be missing amount, tenor, consents, etc. — exactly the
  partial, not-yet-valid state `submitApplication()`'s own strict
  validation currently has nowhere to persist).
- `PATCH /applications/draft/:product` (borrower-authenticated): upserts the
  caller's own draft for that product in place — autosave, overwriting the
  same row rather than stacking multiple drafts per product.
- `GET /applications/draft/:product` (borrower-authenticated): returns the
  caller's own draft for that product if one exists and is not past its
  30-day (configurable) expiry; a draft past expiry is treated as already
  gone (computed on read, not swept by a background job — no scheduled-job
  infrastructure exists anywhere in this codebase).
- A successful real submission (`create()`/`submitApplication()`) for a
  product clears that borrower's own existing draft for the same product,
  in the same transaction — a submitted application is never left shadowed
  by a stale draft a borrower could "resume" into a duplicate.
- The apply form (`apps/web/src/app/apply/page.tsx`) autosaves to the draft
  endpoint as the borrower fills it in, and loads an existing draft on page
  load to prefill the form.

**Non-goals (explicit):**
- Cross-channel resume for branch-assisted or bulk intake (INT-2/INT-3 are
  stretch-tier this round; this is the digital borrower channel only).
  Multi-channel resume reads the same draft row by borrowerId regardless of
  channel, but no new channel gets a UI to use it this round.
- A background expiry-sweep job or any notification about an expiring
  draft — expiry is a pure read-time computation.
- Draft versioning/history — a draft is a single mutable row, not an
  append-only log.

## Capabilities

### Modified Capabilities
- `application-intake`: adds draft save/resume and the submit-clears-draft
  behavior.

## Impact

- `apps/api/src/applications/`: new `ApplicationDraftEntity`, migration,
  two new endpoints, one new line in `submitApplication()`.
- `packages/contracts`: new request/response schemas for the draft
  endpoints (every field optional).
- `apps/web/src/app/apply/page.tsx`: autosave + load-on-mount.
- RBAC: borrower-authenticated only (same as the existing `POST
  /applications` route); no other role's visibility changes.
- No change to the real decision pipeline, credit policy, or decision
  bands — a draft never runs the pipeline, only a real submission does.
