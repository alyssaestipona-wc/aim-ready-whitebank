# Tasks

## 1. Draft entity and endpoints

- [x] 1.1 Add TypeORM migration: `application_drafts` table (tenant_id, borrower_id, product_code as composite primary key; every `CreateApplicationDto` field as a nullable column; created_at/updated_at); verify migration runs clean up and down
- [x] 1.2 Add `ApplicationDraftEntity`; verify it loads via TypeORM without error
- [x] 1.3 Implement `saveDraft(borrowerId, tenantId, product, partialDto)`: upserts the single row keyed by (tenantId, borrowerId, product); verify an integration test covers first save and overwrite-in-place
- [x] 1.4 Implement `getDraft(borrowerId, tenantId, product)`: returns the row's fields if it exists and `createdAt` is within 30 days (configurable constant), else null; verify tests cover present, absent, expired, and that one borrower's draft is never returned for a different borrower's request
- [x] 1.5 Add `PATCH /applications/draft/:product` and `GET /applications/draft/:product` to `applications.controller.ts` (no new `@Roles()` needed, borrower is the class default; these two-segment routes cannot collide with the single-segment `:id` routes regardless of declaration order, so no reordering is needed); add matching `packages/contracts` schemas (every `CreateApplicationDto` field made optional) — a draft response/request DTO shape with every field optional; verify controller tests
- [x] 1.6 Add the new routes to the live-HTTP role-enforcement e2e table (`applications.role-enforcement.e2e.spec.ts`); verify it passes
- [x] 1.7 Add a clear-draft step inside `submitApplication()`'s own transaction on success only; verify an integration test covers a successful submission clearing the draft and a rejected submission leaving it untouched

## 2. Real apply-form integration

- [x] 2.1 Load the caller's own draft on `apps/web/src/app/apply/page.tsx` mount and prefill the form if one exists; autosave on field changes (immediate, not timer-debounced - avoids the real-loan-calculator change's own discovered race between a `setTimeout` debounce and `pages.test.tsx`'s `mockRejectedValueOnce` queue under real timers); verify a component test covers load-and-prefill and autosave
- [x] 2.2 Verify the full `apps/api` and `apps/web` test suites pass and `openspec validate --specs` passes

## Workflow follow-up

- Run spec-review against this change's deltas.
- Manually walk every new Scenario by hand.
- Run code-review in a fresh, independent session.
- Open a PR (do not self-merge) and archive the change once merged.
- Update the Lending Tracker (INT-1 → done, both remaining gaps now closed).
