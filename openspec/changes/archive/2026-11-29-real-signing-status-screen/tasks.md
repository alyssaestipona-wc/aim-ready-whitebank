# Tasks

- [x] Add `remindedAt: string | null` to `DocumentItem` (`application.entity.ts`) and `DocumentChecklistItem` (both the local type in `applications.service.ts` and the `packages/contracts` schema), threading it through every place a `DocumentItem`/checklist item is constructed.
- [x] Add `ApplicationsService.signingQueue(tenantId)`: real Documentation-stage, closing-documents-awaiting-signature read, with batched borrower-name lookup.
- [x] Add `ApplicationsService.resendSignatureRequest(user, applicationId, itemId)`: race-safe conditional update setting `remindedAt`, refusing a document not genuinely `Sent for signature`, audit-logged.
- [x] Add `GET /applications/signing-queue` (`ops`, `compliance`) and `PATCH /applications/:id/documents/:itemId/resend` (`ops`) controller routes.
- [x] Add `signingQueueItemSchema`/`signingQueueResponseSchema`/`resendSignatureRequestResponseSchema` to `packages/contracts`.
- [x] Add `getSigningQueue()`/`resendSignatureRequest()` real actions to `apps/backoffice/src/mock/actions/applications.ts`.
- [x] Rewrite `apps/backoffice/src/app/(console)/signing/page.tsx` to the real data, keeping its existing access rule (`ops`, `compliance`).
- [x] Update every existing test fixture across `apps/api`/`apps/backoffice` that constructs a `DocumentItem`/`DocumentChecklistItem` literal to include `remindedAt`.
- [x] Add real tests: `signingQueue`/`resendSignatureRequest` integration specs (`apps/api`), and real-data component tests for the rewritten `/signing` page (`apps/backoffice`).
- [x] Remove the obsolete simulated-screen test for `/signing` from `work-screens.test.tsx`.
- [x] Run `apps/api` and `apps/backoffice`'s full test suites, lint, and typecheck; confirm green.
