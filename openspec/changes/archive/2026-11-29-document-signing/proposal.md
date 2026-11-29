# Proposal

## Why

DOC-4 ("Generate closing documents and collect e-signatures") is the next unblocked story in Epic 5 now that `document-checklist` (DOC-1/DOC-2) is real: a borrower who reaches `Offer` today has no real way to accept it, and there is no real `Documentation`/`Booking` stage anywhere in `apps/api` - the only existing precedent is the fully-simulated `apps/web` console (`mock/actions.ts`'s `acceptOffer`/`signDocuments`, `app/offer`, `app/sign`). Closing this gives the borrower a real end-to-end path from approval through signed closing documents, and gives Epic 7 (Booking) a real `Booking`-stage application to eventually act on.

## What Changes

- A real, borrower-scoped `acceptOffer()` action (`PATCH /applications/:id/accept-offer`): accepts an `Offer`-stage application's own terms, acknowledging the disclosure statement, and generates the closing-document checklist (disclosure statement immediately Acknowledged; loan agreement and promissory note Sent for signature) in the same write that advances the stage to `Documentation`.
- A real, borrower-scoped, SIMULATED e-signature action (`PATCH /applications/:id/sign-documents`): signs every currently pending closing document at once, given the borrower's typed full name (matched against their real account name) and an agreement tick. Once every closing item is signed, the same write advances the stage to `Booking`.
- Two new terminal-for-this-slice `ApplicationStage` values: `Documentation` (reached from `Offer`) and `Booking` (reached once every closing document is signed). `Booking` is the end of this slice - Epic 7's actual core-banking/maker-checker booking logic is untouched.
- The document checklist (`document-checklist`) gains three new statuses on top of its existing Missing/Received/Verified: `Sent for signature`, `Signed`, `Acknowledged`.
- A real borrower-facing accept-offer action and document-signing form on the existing real `/my-applications` screen (`apps/web`), ported from the simulated console's own `/offer`/`/sign` pages' logic and validation messages.
- The existing real staff application-detail Documents card (`apps/backoffice`) renders the new closing-document statuses (read-only; signing stays borrower-only).

## Capabilities

### Modified Capabilities
- `application-intake`: gains the real accept-offer and sign-documents actions and their race-safety guarantees.
- `borrower-portal`: gains a real accept-offer action and a real document-signing form on the real status screen; its plain-language stage coverage gains `Documentation`/`Booking`.
- `staff-console`: the existing document-checklist card on the real application detail screen gains the three new (read-only) signing statuses.
- `document-checklist`: `DocumentItem`'s status union widens from `Received | Verified` to also include `Sent for signature`, `Signed`, `Acknowledged`.

## Impact

- `apps/api/src/applications/application.entity.ts`: `ApplicationStage` gains `Documentation`/`Booking`; `DocumentItem.status` gains the three new values.
- `apps/api/src/applications/applications.service.ts`: `OPEN_STAGES` gains `Documentation`/`Booking`; new `acceptOffer()`, `signClosingDocuments()`, private `writeDocumentsAndStage()`; `checklistFor()` and `activityHistory()` extended.
- `apps/api/src/applications/applications.controller.ts`: new `PATCH :id/accept-offer`, `PATCH :id/sign-documents` (both inherit the class-level `@Roles('borrower')`, no staff access).
- `apps/api/src/applications/policy.ts`: new `requiredClosingDocumentItems()`.
- `apps/api/src/applications/dto/accept-offer.dto.ts`, `dto/sign-documents.dto.ts`: new.
- `apps/api/src/database/migrations/`: one new migration widening the `idx_applications_open_per_product` partial unique index's predicate to include `Documentation`/`Booking` (the real, atomic enforcement point behind the duplicate-open-application rule - the app-level `OPEN_STAGES` check alone isn't race-safe without it).
- `packages/contracts/src/index.ts`: `documentChecklistItemSchema`'s status enum widened; new `acceptOfferRequestSchema`/`Response`, `signDocumentsRequestSchema`/`Response`.
- `apps/web/src/lib/applications.ts`: new `acceptOffer()`, `signDocuments()`. `apps/web/src/app/my-applications/page.tsx`: new inline accept-offer and sign-documents actions. `apps/web/src/lib/plain-status.ts`: `Documentation`/`Booking` cases.
- `apps/backoffice/src/app/(console)/live-applications/[id]/page.tsx`: Documents card badge variants widened for the new statuses.
- Not touching: Epic 7 (Booking/disbursement logic), Epic 6 (Collateral), DOC-3 (OCR), DOC-6 (retention), INT-2/branch-assisted intake (a sibling change's own territory).

## Non-Goals

- **Real e-signature vendor integration, real signature images or cryptographic signing.** The signing action is SIMULATED: a real state transition, a typed name, and a timestamp - no signature image, no PKI, no third-party e-sign provider. Matches this codebase's existing simulated-provider principle (AGENTS.md).
- **Real closing-document generation or templating.** Closing documents are named, tracked checklist items (`disclosure-statement`, `loan-agreement`, `promissory-note`), not rendered PDFs - there is no real document-rendering pipeline anywhere in this codebase. `DocumentItem.fileName`/`sizeBytes`/`mimeType` for these items are placeholders, not real files, same honesty `document-checklist`'s own design.md already applied to intake-document "storage."
- **Epic 7's actual booking logic** (BKG-1 through BKG-5: core-banking account creation, maker-checker, loan number issuance, disbursement). Reaching the `Booking` stage is the end of this slice; the simulated console's own existing `advanceBank()` timer (unaffected by this change) continues to drive its own simulated `Booking` → `Disbursed` step for simulated applications only.
- **Secured-product-specific closing documents** (mortgage/title, collateral-related). No real secured-product/collateral pipeline exists yet (Epic 6 is entirely stretch-tier, unbuilt) - the closing checklist is fixed, not per-product, same scoping `document-checklist`'s own intake checklist already uses.
