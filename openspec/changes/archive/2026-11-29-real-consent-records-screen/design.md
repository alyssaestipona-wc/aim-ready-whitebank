# Design

## Context

`ConsentEntity` (`apps/api/src/applications/consent.entity.ts`) already
persists every consent (kind, termsVersion, capturedAt) per application,
unique per (applicationId, kind), built for INT-4. The only existing read is
`findOneForTenant()`'s embedded per-application query
(`this.consents.find({ where: { applicationId } })`) — no tenant-wide list
exists. `segregationOfDuties()` (`applications.service.ts:1093`) is the
closest structural precedent: a tenant-wide, compliance-only, read-only
aggregate method with its own controller route and real backoffice screen.

See proposal.md - Why, Non-goals.

## Goals / Non-Goals

**Goals:** a real, tenant-wide, compliance-only consent-records read,
filterable and searchable on real fields only.

**Non-Goals:** channel tracking, revocation, any change to consent capture.

## Decisions

**New service method joins `ConsentEntity` to `ApplicationEntity` and
`UserEntity`** (for borrower email/id), rather than a raw SQL join — reuses
TypeORM's query builder, matching this codebase's "no raw SQL interpolation"
convention. Alternative considered: denormalizing borrower email onto
`ConsentEntity` at capture time — rejected, since it would duplicate data
that's already reachable via `applicationId` → `borrowerId` → `UserEntity`,
and would go stale if an email ever changed.

**The endpoint supports `kind`/`search` query params, but the screen itself
filters client-side over the one fetched list** - same convention
`live-applications/page.tsx` already uses (its own `stage`/`product`
filters are client-side in `ListView` despite `list-applications.dto.ts`
supporting a server-side `stage` param). The endpoint's own filter/search
params exist for other callers (e.g. a future CLI or a different screen),
not this one; sending the full tenant's consent records to an
already-role-gated compliance session in one call matches every other real
tenant-wide compliance read already in this codebase (segregation-of-duties,
audit log).

**Route placement**: added to the existing `applications.controller.ts`
(same module `ConsentEntity`/`segregationOfDuties()` already live in), not a
new controller — avoids a one-route module for a capability that already has
a natural home.

## Risks / Trade-offs

- [Searching by email requires a join across tenant-scoped tables] →
  Mitigated by scoping every query to the caller's own `tenantId` first, same
  as every other tenant-scoped read in this codebase.
- [No channel/revocation data] → Explicitly non-goals; screen and endpoint
  simply omit those fields rather than fake them.
