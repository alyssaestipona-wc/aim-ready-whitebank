# Tasks

## 1. apps/api: schema, transitions, accept-offer, signing

- [x] 1.1 Add migration widening `idx_applications_open_per_product`'s predicate to include `Documentation`/`Booking`. Run it against both the dev and test databases locally (`DB_NAME=aimready_dev` and `DB_NAME=aimready_test`).
- [x] 1.2 Add `Documentation`/`Booking` to `ApplicationStage`; widen `DocumentItem.status` with `Sent for signature`/`Signed`/`Acknowledged`; extend `OPEN_STAGES`.
- [x] 1.3 Add `requiredClosingDocumentItems()` to `policy.ts`.
- [x] 1.4 Register `UserEntity` in `ApplicationsModule`'s `TypeOrmModule.forFeature([...])`; inject its repository into `ApplicationsService`.
- [x] 1.5 Add `ApplicationsService.acceptOffer(user, applicationId, dto)`: borrower-scoped (anti-enumeration `NotFoundException` for not-found/not-mine/wrong-tenant), refuses without acknowledgement or outside `Offer`, generates the closing-document checklist and advances to `Documentation` via a new race-safe `writeDocumentsAndStage()` helper (pinned on `stage = 'Offer' AND documents = :prev`). Jest integration tests: happy path; unacknowledged refusal; wrong-stage refusal; another tenant's/borrower's application refused as not-found; concurrency guard; store-unreachable failure mode.
- [x] 1.6 Add `ApplicationsService.signClosingDocuments(user, applicationId, dto)`: borrower-scoped, signs every pending closing item at once, validates the typed name against the real `UserEntity.name` (case-insensitive, trimmed) and the agreement tick, advances to `Booking` in the same write once every item is signed/acknowledged. Jest integration tests: happy path (including case/whitespace tolerance); name-mismatch refusal naming the real name; missing-agreement refusal; nothing-to-sign refusal; another tenant's/borrower's application refused as not-found; concurrency guard; store-unreachable failure mode.
- [x] 1.7 Extend `checklistFor()` to append closing-document items once they exist (no fabricated Missing state for them); extend `activityHistory()` with Documentation/Booking entries.
- [x] 1.8 Add `PATCH :id/accept-offer`, `PATCH :id/sign-documents` to `ApplicationsController` (both inherit the class-level `@Roles('borrower')`, no staff access).
- [x] 1.9 Add a Jest integration test confirming the widened partial index still blocks a second open application while the first is `Documentation`/`Booking`.

## 2. packages/contracts

- [x] 2.1 Widen `documentChecklistItemSchema`'s status enum. Add `acceptOfferRequestSchema`/`Response`, `signDocumentsRequestSchema`/`Response`.

## 3. apps/web: real accept-offer and signing UI

- [x] 3.1 Add `acceptOffer()`/`signDocuments()` to `apps/web/src/lib/applications.ts`, matching the existing `Result<T>` conventions.
- [x] 3.2 Extend `apps/web/src/app/my-applications/page.tsx`: an accept-offer action (acknowledgement checkbox + button) for `Offer`-stage cards, and a sign-documents form (typed name + agreement + button) for `Documentation`-stage cards, ported from the simulated `/offer`/`/sign` pages' own logic and messages.
- [x] 3.3 Extend `apps/web/src/lib/plain-status.ts` with `Documentation`/`Booking` cases.
- [x] 3.4 Vitest coverage: accept-offer happy path and server-refusal path; sign-documents happy path and name-mismatch path; updated the pre-existing Offer-stage plain-status test for the new real action; added Documentation/Booking plain-status cases.

## 4. apps/backoffice: read-only closing-status display

- [x] 4.1 Widen the Documents card's status badge variants for the three new statuses.
- [x] 4.2 Vitest coverage: renders the new statuses with no Verify button offered for them.

## 5. Cleanup and verification

- [x] 5.1 `npx eslint --fix` on apps/api, apps/web, apps/backoffice, packages/contracts; `npx tsc --noEmit` on each.
- [x] 5.2 Full `apps/api` Jest suite (`DB_NAME=aimready_test`, `--runInBand`), `apps/web` and `apps/backoffice` Vitest suites, all green.

## Workflow follow-up

- Run `openspec validate document-signing --strict`.
- Run spec-review; run code-review (self-review fallback - this change was executed by a forked subagent that cannot spawn an independent review subagent, see its final report for how this limitation was handled).
- Archive the change, syncing `application-intake`, `borrower-portal`, `staff-console`, `document-checklist` into `openspec/specs/`.
- Branch, commit, push, open a PR with a test-plan body. Do not merge - a prior PR in this session merged itself with no verifiable review trail, so merges are held for the coordinating session's own review until trust is re-established.
- Update the Lending Tracker: mark DOC-4 `done` if the core scope above is closed (it is - see the PR description for the itemized trail).
