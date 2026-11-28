# Design

## Context

See proposal.md - Why. `packages/core/src/index.ts`'s `disclosure(input: LoanTermsInput): Disclosure` already computes every figure DOC-5 needs; it's already used by `apps/web`'s simulated `termsOf()` selector. `apps/api/src/applications/applications.service.ts`'s `previewApproval()` (shipped in `real-approvals-queue`) is the direct structural precedent: same precondition style (load the application, check tenant/stage/recommendation, compute from stored fields, write nothing), same `GRADE_RATE`/`monthlyPayment()`-from-`@aim-ready/core` reuse. Critically, `decide()`'s own approve path never updates `application.amount`/`application.tenor` when approving - only `application.recommendation.amount`/`.tenor` (frozen at recommend time) reflect the terms actually approved, and `recommendation` is never cleared on approve (only `returnToOfficer()` clears it). So the disclosure must read `recommendation.amount`/`.tenor`, not `application.amount`/`.tenor`, exactly as `previewApproval()` and `decide()` itself already do.

## Goals / Non-Goals

**Goals:**
- One new borrower-scoped read endpoint, one new contracts schema, one small addition to the existing real `/my-applications` screen - the minimum that shows a borrower the real terms of their own approved loan.

**Non-Goals:**
- Documentation-stage availability (DOC-5's own AC asks for the preview "from both the Offer stage and the Documentation stage") - the real pipeline has no real `Documentation` stage yet (confirmed non-goal in `borrower-real-application-status` and `real-approvals-queue`). Scoped to `Offer` stage only this round.
- DOC-1 (document checklist), DOC-2 (upload validation), DOC-4 (e-signature/closing documents) - all three need real new infrastructure (a documents entity/module, file storage, a simulated e-sign flow) meaningfully larger than this slice; left `not_started`, named non-goals this round, matching this session's precedent for cross-epic blockers.
- Any change to the existing simulated `/offer` screen or its own `termsOf()`/`disclosure()` call path - both keep working exactly as today.

## Decisions

**New endpoint on the existing `ApplicationsController`, not a new controller.** `GET /applications/:id/disclosure`, inheriting the class-level `@Roles('borrower')` the same way `create()`/`close()`/`mine` already do.

**Reads `recommendation.amount`/`.tenor`, never `application.amount`/`.tenor`.** The approved terms live only on the frozen `recommendation` record once a counter-offer has happened; using the application's own original fields would silently show the borrower's original ask instead of what was actually approved. `grade` comes from `application.decision.grade` and the fee rate from `PRODUCTS[productCode].feeRate` (`apps/api/src/applications/policy.ts`) - the same two sources `previewApproval()` already uses for its own rate lookup.

**Preconditions mirror `previewApproval()`'s own shape**: load the application, refuse (404) if missing or wrong tenant, refuse (400) if `stage !== 'Offer'` or `recommendation` is null or `grade` is null. No segregation-of-duties check applies here (there's no "who recommended it" concern for a borrower reading their own approved terms) - unlike `previewApproval()`, which needed that check for an approver.

**New real action `getDisclosure(id)` in `apps/web/src/lib/applications.ts`**, alongside the existing `listMyApplications()` in that same file - matching its `Result<T>` shape, `getSessionToken()` reuse, and zod-schema-parse pattern exactly.

**The real `/my-applications` screen gets a per-row, on-demand "View loan terms" toggle** for `Offer`-stage applications only - not an eager fetch for every row (most of a borrower's applications won't be in `Offer` stage), following the same lazy-fetch-on-explicit-action principle the real approve-confirm dialog in `real-approvals-queue` already established (fetch only when the user asks to see it).

## Risks / Trade-offs

**[Risk]** A borrower could in principle want to see terms before Offer (e.g., an indicative preview during Review). **Mitigation**: out of scope - DOC-5's own AC is specifically about the Offer/Documentation stages, which is "the terms we're actually offering," not a speculative pre-decision estimate (that's already covered by `estimateMonthly()` in the simulated apply flow, unaffected by this change).
