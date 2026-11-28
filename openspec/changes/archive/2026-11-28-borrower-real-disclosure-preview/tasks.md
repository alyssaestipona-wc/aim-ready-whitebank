# Tasks

## 1. apps/api: real disclosure endpoint

- [x] 1.1 Add `ApplicationsService.disclosureForBorrower(user, id)`: tenant+borrower-scoped (same ownership check as `findMineForBorrower`), requires `stage === 'Offer'` and a non-null `recommendation` with a non-null `application.decision.grade` (else refuse, matching `previewApproval()`'s own precondition style), computes `disclosure({principal: recommendation.amount, months: recommendation.tenor, monthlyAddOnRatePct: GRADE_RATE[grade], feeRate: PRODUCTS[productCode].feeRate})` from `@aim-ready/core`, writing nothing. Jest integration tests: correct figures for an approved application (including one where a counter-offer changed the amount/tenor from the original request, proving `recommendation.amount`/`.tenor` are used, not `application.amount`/`.tenor`); refused for a non-`Offer`-stage application; refused for an `Offer`-stage application somehow missing a recommendation/grade; refused for another borrower's application (same tenant); refused for another tenant's application; store-unreachable failure mode.
- [x] 1.2 Add `GET /applications/:id/disclosure` to `ApplicationsController`, inheriting the class-level `@Roles('borrower')` (no method-level override, matching `create()`/`close()`/`mine`). Controller-metadata test confirming it inherits the class-level role. Live-HTTP role-enforcement row (a staff role refused).

## 2. packages/contracts

- [x] 2.1 Add `borrowerDisclosureResponseSchema`/`BorrowerDisclosureResponse` (principal, months, monthlyPayment, lastPayment, fee, netProceeds, totalOfPayments, financeCharge - all non-negative integers; effectiveRatePct a non-negative number) matching `@aim-ready/core`'s own `Disclosure` shape.

## 3. apps/web: real action and screen wiring

- [x] 3.1 Add `getDisclosure(id)` to `apps/web/src/lib/applications.ts`, matching `listMyApplications()`'s existing `Result<T>`/`getSessionToken()`/zod-parse pattern exactly.
- [x] 3.2 Add a per-row "View loan terms" toggle to `apps/web/src/app/my-applications/page.tsx`, shown only for `Offer`-stage applications, fetching `getDisclosure(id)` on demand (not eagerly) when opened and rendering the disclosure figures in plain language (amount financed, fee, net proceeds, monthly payment, total of payments, finance charge, effective rate to 2 decimal places).
- [x] 3.3 Vitest coverage: the toggle is shown only for `Offer`-stage applications, not other stages; opening it fetches and shows the real disclosure figures; a fetch failure shows a distinct error without breaking the rest of the list; closing and reopening doesn't leak a stale fetch into a different row (if a generation-counter guard is needed per-row, add it - otherwise justify why a simple per-row loading/error state is sufficient given each toggle only ever fetches its own row's data).

## 4. Cleanup and verification

- [x] 4.1 `npx eslint --fix` on apps/api, apps/web; `npx tsc --noEmit` on apps/api, apps/web, packages/contracts.
- [x] 4.2 Full monorepo `turbo run typecheck lint build test` (`DB_NAME=aimready_test` for apps/api's test step; no new migration needed - no new columns), confirming all green, including a repeated isolated `turbo run test --filter=api --force` and `--filter=web --force` run.

## Workflow follow-up

- Run `openspec validate borrower-real-disclosure-preview --strict`.
- Run spec-review, then code-review (fresh session), fixing findings until each reports clean.
- Archive the change, syncing `application-intake` and `borrower-portal` into `openspec/specs/`.
- Branch, commit, push, open a PR with a test-plan body, watch CI, merge once green.
- Update the Lending Tracker: mark DOC-5 `done`. DOC-1/DOC-2/DOC-4 have no tracker doc yet - leave them absent (not started), consistent with this session's "only touched/started stories get a doc" convention. DOC-3/DOC-6 stay stretch/deferred, untouched.
