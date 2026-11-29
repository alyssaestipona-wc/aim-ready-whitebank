# Proposal: real file storage, real closing-document generation, and real e-signatures

## What

Close two gaps found by a whole-app bug/flow audit:

1. **No real file storage exists anywhere.** `uploadDocument()` and
   `analyzeBankStatement()` only ever receive `{fileName, sizeBytes,
   mimeType}` metadata - no multipart handler, no storage, no real file
   bytes stored or retrievable. The document checklist is a metadata-only
   state machine.
2. **No real document generation exists anywhere.** DOC-4 requires the
   loan agreement, disclosure statement, and promissory note to be
   "generated from templates" and e-signed. `acceptOffer()` only ever
   fabricates placeholder metadata (`sizeBytes: 0`); `signClosingDocuments()`
   only validates a typed name and checkbox and flips a status - no real
   document is ever produced, signed, or retrievable.

This change adds real local-disk file storage, generates real PDF closing
documents populated from the case's own real figures, and applies a real
cryptographic digital signature to them on signing.

## Why

Both gaps were confirmed by directly reading `apps/api/src/applications/
applications.service.ts` - not inferred from story status. They sit on
Flow 1 and Flow 2's own closing/documentation step, so an MVP demo cannot
show a borrower a real signed document today, only a status label.

## Scope

In scope:
- Real local-disk storage for uploaded documents (`uploadDocument`) and
  bank-statement uploads (`analyzeBankStatement`), plus a real download
  endpoint.
- Real PDF generation (via `pdf-lib`) for the three closing documents
  (disclosure statement, loan agreement, promissory note), populated from
  the same `disclosure()` figures `disclosureForBorrower()`/the existing
  disclosure-preview screen already use - never re-derived independently.
- Real cryptographic signing (via the maintained `@signpdf/*` packages,
  not the deprecated `node-signpdf` package they replace - see design.md)
  of the loan agreement and promissory note at sign time, using a
  self-signed, demo-grade certificate generated for this build.
- `apps/backoffice`'s existing canned-choice upload UI (`UPLOAD_CHOICES`/
  `BANK_STATEMENT_CHOICES`) now sends a real, deterministic synthetic file
  of the chosen size/type/name as a real multipart upload, instead of only
  metadata - the deliberate "test ok/wrong-type/too-big" UX is unchanged,
  what travels over the wire and lands on disk is now real.
- A download affordance wherever a document's status already renders in
  `apps/backoffice` and `apps/web` (live case detail, borrower closing
  documents).

Out of scope:
- Real virus scanning (a separate, already-named gap; still simulated,
  unchanged by this slice).
- A bank-issued production signing certificate (self-signed/demo-grade
  only, explicitly disclosed and swappable - see design.md).
- Object storage (S3-compatible) for a multi-instance deployment - local
  disk matches this build's existing single-instance deployment model
  (same rationale as `PendingLoginStore`'s in-memory store).
- Any change to the borrower-facing signing ceremony's validation rules
  (typed name must match, agreement checkbox) - only what gets produced
  once that ceremony succeeds changes.

## Non-goals

Does not change the document checklist's state machine (`Missing` →
`Received` → `Verified`, or the closing set's `Sent for signature` →
`Signed`/`Acknowledged`). Does not add a template-editing UI - the three
PDF layouts are fixed, in-code templates, matching this codebase's
existing "configuration, not yet tenant-configurable" honesty pattern
(e.g. `GRADE_RATE`, `requiredClosingDocumentItems()`).
