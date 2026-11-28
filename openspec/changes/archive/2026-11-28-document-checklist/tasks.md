# Tasks

## 1. apps/api: schema, checklist, upload, verify

- [x] 1.1 Add migration adding a nullable `documents` jsonb column to `applications`. Run it against both the dev and test databases locally (`DB_NAME=aimready_dev` and `DB_NAME=aimready_test`), per this session's own established Turbo strict-env-mode gotcha.
- [x] 1.2 Add `DocumentItem` type to `application.entity.ts` (`itemId`, `label`, `status: 'Received' | 'Verified'`, `fileName`, `sizeBytes`, `mimeType`, `uploadedAt`, `verifiedAt`); add the `documents` column.
- [x] 1.3 Add `ACCEPTED_DOCUMENT_TYPES`, `DOCUMENT_SIZE_LIMIT_MB`, `requiredDocumentItems(stable)` to `policy.ts`.
- [x] 1.4 Add `ApplicationsService.documentChecklist(user, applicationId)`: merges `requiredDocumentItems(profile.stable)` with the stored `documents` array into a full `{itemId, label, status}[]` (Missing for anything not in the array). Extend `findOneForTenant()`'s `StaffApplicationDetail` result to include it.
- [x] 1.5 Add `ApplicationsService.uploadDocument(user, applicationId, dto)`: validates `itemId` is one of the application's required items, `mimeType` is in `ACCEPTED_DOCUMENT_TYPES` (else refuse naming accepted types), `sizeBytes` is within `DOCUMENT_SIZE_LIMIT_MB` (else refuse with limit + actual size), requires an open stage, runs the simulated scan, writes the item as Received. Jest integration tests: accepted upload marks Received; wrong type refused with accepted types named, item unchanged; oversized refused with limit+actual size named, item unchanged; refused outside an open stage; refused for an unknown itemId; another tenant's application not found; store-unreachable failure mode.
- [x] 1.6 Add `ApplicationsService.verifyDocument(user, applicationId, itemId)`: requires the item to be Received, moves it to Verified with a timestamp. Jest integration tests: Received → Verified; Missing or already-Verified refused, item unchanged; another tenant's application not found; store-unreachable failure mode.
- [x] 1.7 Add `POST /applications/:id/documents` and `PATCH /applications/:id/documents/:itemId/verify` to `ApplicationsController`, both `@Roles('officer')`. Controller-metadata tests; live-HTTP role-enforcement rows (wrong staff role refused).

## 2. packages/contracts

- [x] 2.1 Add `documentChecklistItemSchema`, `uploadDocumentRequestSchema`/`Response`, `verifyDocumentResponseSchema`. Extend the existing `staffApplicationDetailSchema` (if `apps/backoffice` parses one - check first) with `documents`.

## 3. apps/backoffice: real actions and the Documents card

- [x] 3.1 Add `uploadDocument()`/`verifyDocument()` to `apps/backoffice/src/mock/actions/applications.ts`, matching the existing `Result<T>` shape and conventions every other function in that file already uses.
- [x] 3.2 Add a Documents card to `apps/backoffice/src/app/(console)/live-applications/[id]/page.tsx`: renders the checklist (label + status badge) from the existing detail fetch; an officer sees an upload form (NativeSelect of Missing items, a deterministic preset-choice file picker matching `apps/web`'s own simulated upload page's pattern: ok/wrong-type/oversized options) and a Verify button per Received item; a non-officer sees the checklist with no actions.
- [x] 3.3 Vitest coverage: renders the real checklist with correct statuses; officer uploads (accepted/wrong-type/oversized) and verifies, screen updates without navigation; non-officer sees no upload/verify controls.

## 4. Cleanup and verification

- [x] 4.1 `npx eslint --fix` on apps/api, apps/backoffice; `npx tsc --noEmit` on apps/api, apps/backoffice, packages/contracts.
- [x] 4.2 Full monorepo `turbo run typecheck lint build test` (`DB_NAME=aimready_test` for apps/api's test step), confirming all green, including a repeated isolated `turbo run test --filter=api --force` and `--filter=backoffice --force` run.

## Workflow follow-up

- Run `openspec validate document-checklist --strict`.
- Run spec-review, then code-review (fresh session), fixing findings until each reports clean.
- Archive the change, syncing `document-checklist` (new) and `staff-console` into `openspec/specs/`.
- Branch, commit, push, open a PR with a test-plan body, watch CI, merge once green.
- Update the Lending Tracker: mark DOC-1 and DOC-2 `done` (non-goals named above don't block completion, same as every prior story this session). DOC-3 stays stretch/untouched; DOC-4/DOC-6 stay `not_started`/deferred.
