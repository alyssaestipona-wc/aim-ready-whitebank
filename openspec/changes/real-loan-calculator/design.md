# Design

## Context

`packages/core`'s `monthlyPayment(principal: Centavos, months: number,
monthlyAddOnRatePct: number): Centavos` is the real, already-shared repayment
calculation (used by DOC-5's disclosure preview). `apps/api/src/applications/
policy.ts`'s `PRODUCTS` (min/max/tenor per product code) and `GRADE_RATE`
(per-grade rate table) are the real, seeded values the decision pipeline
itself uses. `apps/web/src/mock/selectors.ts`'s `estimateMonthly()` is the
current client-side stand-in this change replaces as the apply form's data
source. It already calls the real `monthlyPayment()` — what's actually
mock is its own duplicated copy of `PRODUCTS`/`GRADE_RATE`
(`apps/web/src/mock/config.ts`) and the lack of a real server round-trip
validated against `apps/api`'s authoritative `policy.ts` values, not the
math itself. See proposal.md - Why, Non-goals.

This capability placement (`application-intake`, not a new one) is
deliberate: the estimate reuses `application-intake`'s own real `PRODUCTS`
seed and exists only as a precursor to submitting an application there,
even though it is pre-application and creates no record.

## Goals / Non-Goals

**Goals:** a real, stateless pre-application estimate using real product
limits and the real repayment formula.

**Non-Goals:** a per-applicant real rate (no grade exists pre-application);
the full disclosure breakdown (DOC-5, requires a real application).

## Decisions

**Illustrative rate: `GRADE_RATE.C`** (the mid-tier grade), not an average or
a new constant. Reuses an existing real value rather than inventing one;
"mid-tier" is the least-surprising single point estimate when the true grade
is unknown. Alternative considered: a range (best-case/worst-case using
`GRADE_RATE.A`/`GRADE_RATE.E`) — rejected as unnecessary complexity for an
indicative, pre-application figure; the single-point estimate with a clear
disclaimer is the simplest honest choice.

**Unauthenticated, stateless endpoint, no application/draft created** — this
is a pure calculation, not an intake action; it must work before a borrower
has signed in or started a draft, matching the AC's own wording ("before I
start the formal application"). `ApplicationsController` carries a
class-level `@Roles('borrower')`, so the new route needs an explicit
`@Public()` override to escape it (or lives on a small dedicated controller
if that reads cleaner — left as an implementation choice in tasks.md).

**Not ADR-worthy**: the illustrative-rate choice (`GRADE_RATE.C`) is a
narrow, fully-reasoned design decision already documented above with
alternatives considered, not a cross-cutting architectural pattern — this
design.md's own Decisions section is sufficient record; no `docs/adr/`
entry needed.

**Validation reuses `PRODUCTS`' real min/max/tenor directly** (same values
`submitApplication()`'s own validation reads), not a duplicated copy.

## Risks / Trade-offs

- [A fixed illustrative rate will differ from the applicant's eventual real
  rate] → Mitigated by explicit UI copy stating the actual rate depends on
  the approved grade; this is the AC's own intent (an "indicative" offer).
