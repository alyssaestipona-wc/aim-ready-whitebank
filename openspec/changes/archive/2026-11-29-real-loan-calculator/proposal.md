# Proposal

## Why

INT-1 (Flow 1's own primary story, core/non-stretch) is still `in_progress`.
Its one remaining real gap of this kind: "A loan calculator shows an
indicative offer and monthly repayment, calculated by core banking APIs,
before I start the formal application." Today `apps/web`'s apply form uses
`estimateMonthly()` from its own mock layer — a deliberate, documented choice
at the time `real-application-intake` was built (see that change's
archived design.md: "`apps/web`'s own copies stay as they are... client-side
estimate/UX, now advisory"), left for a later change rather than built then.
This change builds the real version.

## What Changes

- New stateless `POST /calculator/estimate` on `apps/api` (no auth required,
  no application or any other row created), taking `{product, amount,
  tenor}`, returning the real monthly repayment using `packages/core`'s
  `monthlyPayment()` — the same function DOC-5's real disclosure preview and
  DOC-4's offer math already use.
- Reuses `apps/api/src/applications/policy.ts`'s existing real `PRODUCTS`
  (min/max/tenor/fee per product) for validation — same seeded values the
  real decision pipeline itself uses, not invented.
- The apply form (`apps/web/src/app/apply/page.tsx`) calls this endpoint
  instead of `estimateMonthly()`.

**Design note, stated plainly rather than silently decided:** a pre-application
calculator has no risk grade yet (grade only exists after the decision
pipeline scores a real submission), so there is no real per-applicant rate to
use. This estimate uses a fixed, honestly-labeled illustrative rate (the
mid-tier grade `C`'s rate from the existing real `GRADE_RATE` table), with UI
copy stating the actual rate depends on the applicant's approved grade. This
is the smallest honest choice that keeps the figure real (computed by the
real `monthlyPayment()` function, with real product limits) without
pretending to know a grade that doesn't exist yet.

**Non-goals:** the full Truth-in-Lending disclosure breakdown (already real,
via DOC-5, and only available once an application exists) — this is the
pre-application estimate only, a narrower calculation than DOC-5's.

## Capabilities

### Modified Capabilities
- `application-intake`: adds a stateless, unauthenticated pre-application
  estimate endpoint (no application created, no decision pipeline run).

## Impact

- `apps/api/src/applications/`: new route + service method.
- `packages/contracts`: new request/response schema for the estimate.
- `apps/web/src/app/apply/page.tsx`: calls the real endpoint.
- No RBAC change (unauthenticated, read-only, no data created).
- No change to credit policy, decision bands, or the real decision pipeline.
