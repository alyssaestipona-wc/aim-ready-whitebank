# Design

## Context

`CreateApplicationDto` (`apps/api/src/applications/dto/create-application.dto.ts`)
is fully required-field strict, validated by `submitApplication()`
(`applications.service.ts:461`) before anything is persisted — there is
nowhere today to hold a partial, invalid-by-`submitApplication()`'s-own-rules
state. `BorrowerProfileEntity` (`borrower-profile.entity.ts`) is the closest
existing precedent for a single-row-per-borrower entity (`@PrimaryColumn`
`userId`). No scheduled-job infrastructure exists anywhere in `apps/api`
(confirmed via grep for `@nestjs/schedule`/`cron`) — `slaHoursLeft()` is this
codebase's own established precedent for a time-based fact computed on read,
never swept by a background job. See proposal.md - Why, Non-goals.

## Goals / Non-Goals

**Goals:** a real, resumable draft per borrower per product, no pipeline run,
no background job.

**Non-Goals:** cross-channel UI for branch/bulk intake; expiry notifications;
draft version history.

## Decisions

**Separate `ApplicationDraftEntity`, one row per (tenantId, borrowerId,
productCode)** — composite primary key, not a surrogate id, since "the
borrower's own draft for this product" is exactly the natural key and the
upsert-in-place behavior (one draft per product, never stacked) falls out of
that key for free. Alternative considered: a `'Draft'` `ApplicationStage` on
`ApplicationEntity` — rejected, same reasoning as the booking-and-
disbursement change's own core-banking-adapter decision: `ApplicationEntity`
columns are strictly typed for a stage machine that assumes a complete, valid
record; forcing every column nullable just to hold a draft's partial state
would weaken that invariant for every other consumer of the entity.

**Every field optional on the draft entity and its DTOs** — a draft is
explicitly pre-validation; `submitApplication()`'s own strict checks are
unchanged and still the only gate a real application passes through.

**Expiry computed on read** (`createdAt + 30 days`, configurable), not swept
by a cron job — matches `slaHoursLeft()`'s own established pattern in this
codebase and avoids introducing new scheduled-job infrastructure for a
single feature.

**Submit-clears-draft as one extra step inside `submitApplication()`'s own
existing transaction** — not a separate endpoint or client-driven cleanup
call, so a client can never submit successfully and then fail to clear the
draft due to a dropped second request.

**Role: borrower only**, via the controller's existing class-level
`@Roles('borrower')` default (no new role, no new guard needed — same
default every other digital-borrower action, e.g. `create()`, already uses).

## Risks / Trade-offs

- [A borrower can only have one in-flight draft per product] → Intentional;
  matches the real `create()` path's own one-open-application-per-product
  rule (INT-5), so draft and real application share the same mental model.
- [Draft expiry window is a fixed constant, not yet tenant-configurable] →
  Acceptable for this slice; the codebase's own tenant-config pattern
  (`TenantConfigService`) could absorb it later without a spec change to
  this requirement's externally observable behavior.
