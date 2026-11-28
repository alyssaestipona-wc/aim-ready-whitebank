# Design

## Context

`ApplicationEntity` already models similarly-shaped per-application state as nullable jsonb/array columns (`recommendation`, `infoRequestItems`) rather than separate TypeORM entities - `requestInfo()`/`resolveInfo()` (`apps/api/src/applications/applications.service.ts`) are the closest existing precedent for a checklist-shaped feature: both load the application, check a stage/state precondition, and write via a conditional `createQueryBuilder().update()` guarded by the expected prior state. `BorrowerProfileEntity.stable` (boolean) already exists and is exactly the signal the simulated console's own `docs` seeding already keys its income-proof item on (`b.stable ? "Payslip" : "Business permit"`, `apps/backoffice/src/mock/seed.ts`). `INFO_REQUEST_ITEMS`/`OVERRIDE_REASON_CODES` in `packages/contracts/src/index.ts` are the established pattern for a seeded, shared constant list apps/api validates against and a real screen renders from.

## Goals / Non-Goals

**Goals:**
- A real, minimal document checklist (Missing/Received/Verified) seeded per product/applicant-type, with a real upload-with-validation action and a real verify action - the foundation every later document-dependent story needs.

**Non-Goals:** see proposal.md's own Non-Goals section (borrower-facing upload, real file storage/scan vendor, secured-product items, e-signature states, OCR, retention).

## Decisions

**`documents` is a new nullable jsonb array column on `ApplicationEntity`**, not a new entity - consistent with `recommendation`/`infoRequestItems`, and this data never needs its own independent lifecycle (querying, pagination, foreign-keying) that would justify a separate table. Each element: `{ itemId: string; label: string; status: 'Received' | 'Verified'; fileName: string; sizeBytes: number; mimeType: string; uploadedAt: string; verifiedAt: string | null }`. A `Missing` item simply has no array entry - the full checklist (including Missing items) is computed on read by merging the required-items list with whatever's in the array, the same "compute on read, never store a value that could go stale" principle `slaHoursLeft()` already uses.

**Required items are a pure function of `BorrowerProfileEntity.stable`, not tenant configuration.** `requiredDocumentItems(stable: boolean): {itemId: string; label: string}[]` in `policy.ts` returns `[{itemId: 'gov-id', label: 'Government ID'}, {itemId: 'income-proof', label: stable ? 'Payslip' : 'Business permit'}]` - a real per-product/applicant-type checklist without inventing a tenant-config UI that doesn't exist anywhere real yet (DOC-1's own "configurable" AC is satisfied by this being a single, clearly-named seed point to later wire to real config, the same honesty this codebase already applies to `APPROVER_AUTHORITY`/`GRADE_RATE` as seeded-not-yet-configurable constants).

**Upload is metadata-only, no real bytes.** `POST /applications/:id/documents` takes `{itemId, fileName, sizeBytes, mimeType}` in the request body - there is no real file storage anywhere in this codebase (no S3/blob adapter exists), and inventing one is out of scope for a slice whose purpose is checklist-state correctness, not storage integration. The "scan" is a synchronous, deterministic simulated step (always resolves clean) - this mirrors the bureau/eKYC adapters' own "simulated provider, same interface a real one would have" pattern (AGENTS.md), not a shortcut unique to this change.

**Upload and verify are officer-only**, matching every other document-adjacent real action already on this controller (`recommend`, `requestInfo`, `resolveInfo`). A branch/loan officer uploading a document the borrower provided by another channel is the same real-world flow INT-2/INT-3 already describe for assisted/file intake - no new role is invented.

**Upload is refused outside an open stage**, reusing the existing `OPEN_STAGES` constant (`Review`, `Info requested`, `Approval`, `Offer`) already used for the duplicate-open-application check - a closed (Declined/Withdrawn/Disbursed) application's documents are frozen, same spirit as `decision`/`recommendation` being immutable once set.

**The checklist is added to the existing `GET /applications/:id` response** (`StaffApplicationDetail` gains a `documents` field), not a separate endpoint - it's part of the same detail view every other real-screen addition this session has extended (recommendation, AI recommendation, consents).

**Upload and verify pin their write to the exact `documents` value just read** (a private `writeDocuments()` helper, `WHERE id = :id AND documents = :prev` or `IS NULL`), the same optimistic-concurrency principle `decide()`'s own `recommendation ->> 'recommendedAt'` pin already uses for a different column - found missing in code review's first pass (the original draft used a plain `update()` with no guard, which could silently lose one writer's change under two genuinely concurrent requests) and fixed before archiving. A conflict returns a clear "documents changed, reload and try again" refusal rather than a thrown exception, matching this file's existing convention of soft `{ok:false}` refusals for business-level conflicts.

## Risks / Trade-offs

**[Risk]** "Configurable per product" (DOC-1's own wording) isn't actually configurable yet - it's a seeded pure function. **Mitigation**: named explicitly above and in proposal.md's Non-Goals, the same honesty this codebase already uses for every other seeded-not-configurable constant (`APPROVER_AUTHORITY`, `GRADE_RATE`); a later Configuration epic is the natural place to make it editable, not invented here.

**[Risk]** No real file storage means a restart loses nothing extra (jsonb column persists in Postgres same as every other column) but also means no actual document content is ever retrievable. **Mitigation**: acceptable for this phase per AGENTS.md's own simulated-provider principle; real storage is a go-live concern for the whole project, not specific to this slice.
