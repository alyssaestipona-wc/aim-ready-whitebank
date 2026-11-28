# Proposal

## Why

The real borrower-facing pipeline reaches `Offer` stage (an approved application) but shows the borrower nothing about the actual terms beyond a generic "You're approved" status on `/my-applications` — no amount financed, fees, net proceeds, monthly amortisation, total of payments, finance charge, or effective rate. `packages/core` already has a fully correct `disclosure()` function (used today by `apps/web`'s simulated `termsOf()`), so this is almost entirely real wiring around already-correct math, not new calculation work - the single most "ready to go" closeable gap found in a survey of Epic 5 (Documents & E-Signature).

## What Changes

- A new real, borrower-scoped, read-only endpoint in `apps/api` returning the Truth-in-Lending disclosure for an `Offer`-stage application, computed by calling `disclosure()` from `@aim-ready/core` directly (never re-derived independently), using the application's own approved terms (`recommendation.amount`/`recommendation.tenor` - the terms the officer recommended and the approver decided on - not the application's original requested `amount`/`tenor`, which can differ after a counter-offer) and its stored grade/product fee rate.
- A new section on the existing real `/my-applications` screen in `apps/web`: for an `Offer`-stage application, a "View loan terms" action that fetches and shows the disclosure figures.
- Scoped to `Offer` stage only. DOC-5's own AC also asks for the preview to be "available from... the Documentation stage" - the real pipeline has no real `Documentation` stage yet (confirmed non-goal in two already-archived changes this session: `borrower-real-application-status`, `real-approvals-queue`), so that half of the AC is an explicit non-goal until Epic 7's own prerequisites exist.

## Capabilities

### New Capabilities
(none)

### Modified Capabilities
- `application-intake`: gains a borrower-scoped, read-only disclosure endpoint.
- `borrower-portal`: gains a real disclosure view on the existing real application-status screen.

## Impact

- `apps/api/src/applications/applications.controller.ts`: new `GET /applications/:id/disclosure`, inheriting the class-level `@Roles('borrower')` (same scoping as `create()`/`close()`/`mine`).
- `apps/api/src/applications/applications.service.ts`: new `disclosureForBorrower(user, id)` - tenant+borrower-scoped (same ownership check as `findMineForBorrower`), requires `stage === 'Offer'` and a non-null `recommendation` (the approved terms), calls `disclosure()` from `@aim-ready/core` with `{principal: recommendation.amount, months: recommendation.tenor, monthlyAddOnRatePct: GRADE_RATE[grade], feeRate: PRODUCTS[productCode].feeRate}`.
- `packages/contracts/src/index.ts`: new `borrowerDisclosureResponseSchema`/`BorrowerDisclosureResponse`.
- `apps/web/src/lib/applications.ts`: new `getDisclosure(id)` real action, matching the existing `Result<T>` shape and `listMyApplications()`'s own fetch pattern.
- `apps/web/src/app/my-applications/page.tsx`: a per-application "View loan terms" toggle for `Offer`-stage applications, fetching and rendering the disclosure on demand (not eagerly for every row, since most applications aren't in `Offer` stage).
- RBAC: no new role; the new endpoint is `@Roles('borrower')`, tenant+`user.sub`-scoped, matching every other borrower-facing endpoint already in this codebase.
- Not touching: `apps/backoffice` (no screen there needs this - staff already see full decision detail), DOC-1/DOC-2/DOC-4 (document checklist, upload validation, e-signature - all need real new infrastructure, a documents entity/module and a simulated e-sign flow, meaningfully larger than this slice; left `not_started`, named non-goals this round, matching this session's established honest-epic-tracking precedent for cross-epic blockers like `DEC-3`/`SS-3`/`WF-8`/`WF-11`).
