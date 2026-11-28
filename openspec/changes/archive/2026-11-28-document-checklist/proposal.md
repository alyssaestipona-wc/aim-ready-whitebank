# Proposal

## Why

Epic 5 (Documents & E-Signature) has zero real implementation today: no document entity, no upload endpoint, no document schema anywhere in `apps/api` or `packages/contracts`. This is the single biggest unblocker remaining in the backlog - `DEC-3` (bank-statement analysis), Epic 6 (Collateral, appraisal documents) and Epic 7 (Booking, which gates on documents signed) are all already-documented non-goals specifically because no real document infrastructure exists. Closing DOC-1 (checklist tracking) and DOC-2 (upload validation) together gives every one of those blocked stories something real to build on next, and gives the officer a genuine document-handling action on the real pipeline today.

## What Changes

- A real, tenant-config-free (seeded) per-product document checklist: Government ID always required, plus Payslip or Business permit depending on the borrower's own `stable` flag (already a real `BorrowerProfileEntity` field) - mirroring the simulated console's own `docs: [["Government ID (PhilSys)", "Verified"], [b.stable ? "Payslip" : "Business permit", "Verified"]]` logic exactly.
- A real upload endpoint, staff-driven (the officer owning the case uploads on the borrower's behalf, same channel INT-2/INT-3 already use for branch/file intake - no borrower-facing upload UI this round, see Non-Goals): validates file type (PDF/JPG/PNG) and size (10MB, matching the simulated limit already seeded in `apps/web`'s `UPLOAD_LIMIT_MB`), runs a simulated virus scan, and marks the checklist item Received.
- A real Verify action, officer-only, moving a Received item to Verified.
- The real application detail screen gains a Documents card showing the checklist and these two actions.

## Capabilities

### New Capabilities
- `document-checklist`: the per-product/applicant-type document checklist, upload validation and scanning, and verification - a cohesive, durable system behavior distinct from application intake or staff-console UI.

### Modified Capabilities
- `staff-console`: the real application detail screen gains a Documents card (checklist + upload + verify).

## Impact

- `apps/api/src/applications/application.entity.ts`: new `documents` jsonb column (array of per-item records: itemId, label, status, fileName, sizeBytes, mimeType, uploadedAt, verifiedAt).
- `apps/api/src/applications/applications.service.ts`: new `requiredDocumentItems()`-driven checklist merge, `uploadDocument()`, `verifyDocument()`.
- `apps/api/src/applications/applications.controller.ts`: new `POST /applications/:id/documents`, `PATCH /applications/:id/documents/:itemId/verify`, both `@Roles('officer')`; `StaffApplicationDetail` gains a `documents` field on the existing `GET /applications/:id`.
- `apps/api/src/applications/policy.ts`: new `ACCEPTED_DOCUMENT_TYPES`, `DOCUMENT_SIZE_LIMIT_MB`, `requiredDocumentItems(stable)`.
- `apps/api/src/database/migrations/`: one new migration adding the `documents` column.
- `packages/contracts/src/index.ts`: new `documentChecklistItemSchema`, upload request/response schemas, verify response schema; `staffApplicationDetailSchema` (if a parsed contracts schema exists for it - check first) gains `documents`.
- `apps/backoffice/src/mock/actions/applications.ts`: new real action functions.
- `apps/backoffice/src/app/(console)/live-applications/[id]/page.tsx`: new Documents card.
- Not touching: `apps/web` (no borrower-facing upload this round - see Non-Goals), Epic 6/Collateral, Epic 7/Booking, DOC-3 (OCR, stretch), DOC-4 (e-signature), DOC-6 (versioned retention, deferred).

## Non-Goals

- **Borrower-facing upload UI** (`apps/web`). The officer-upload channel alone satisfies DOC-2's "staff user" half of its AC; a borrower-facing equivalent is the natural near-term follow-up, not bundled here to keep this slice to one coherent screen.
- **Real file storage / virus-scan vendor integration.** Only file metadata (name, size, mime type) is persisted, plus a deterministic simulated "clean" scan result - matching this codebase's existing adapter-with-simulated-provider principle (AGENTS.md P1/P3), the same way bureau/eKYC/AML checks are already simulated everywhere else in this pipeline. Real provider integration is out of scope for the whole project until go-live, not just this change.
- **Secured-product-specific checklist items** (title, tax declaration). No real secured-product/collateral pipeline exists yet (Epic 6 is entirely stretch-tier, unbuilt) - this checklist only ever applies to PL/SL (personal/salary loan), the only real products today.
- **E-signature states** ("Sent for signature", "Signed/Acknowledged") and **pre-booking checklist gating**. Both depend on DOC-4 and a real Booking stage, neither of which exist yet (confirmed non-goal in two already-archived changes this session). This change's checklist items only ever reach Missing → Received → Verified.
- **OCR extraction (DOC-3)** - already stretch-tier in the backlog, untouched.
- **Versioned/immutable document retention (DOC-6)** - already deferred-tier, untouched.
