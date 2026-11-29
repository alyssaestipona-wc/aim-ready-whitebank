# Design

## Problem

See proposal.md. Concretely, in `apps/api/src/applications/applications.service.ts`:
- `uploadDocument()`/`analyzeBankStatement()` take a plain DTO
  (`{fileName, sizeBytes, mimeType}`), never a real file body.
- `DocumentItem` (`application.entity.ts`) has no field that could point at
  stored bytes.
- `acceptOffer()` fabricates closing-document metadata with
  `sizeBytes: 0`.
- `signClosingDocuments()` only flips `status` and stamps `verifiedAt`.

## Approach

### A. Real file storage

New `DocumentStorageService` (`apps/api/src/applications/document-storage.service.ts`):
local-disk storage under `process.env.DOCUMENT_STORAGE_DIR ?? './storage/documents'`
(relative to `apps/api`'s cwd). `save(buffer): Promise<string>` writes to a
`crypto.randomUUID()`-named file and returns that id (the *only* value ever
persisted as a pointer - callers never construct a path from user input).
`read(key): Promise<Buffer>` reads it back. This mirrors the existing
in-memory `PendingLoginStore`'s single-instance, local-process rationale -
a real multi-instance deployment would swap this one service for an
S3-compatible client behind the same two-method interface; nothing else
in the codebase needs to change when that happens. See ADR-0012.

`DocumentItem` gains `storageKey: string | null` - `null` for any item
written before this change (defensive default, never actually produced by
new code going forward) or legacy test fixtures. No database migration is
needed: `documents` is an untyped `jsonb` column: this is an additive,
optional field on data TypeORM never validates against a schema, exactly
the same as `BookingState`/`Recommendation`'s own jsonb columns already
work when a new field was added to them.

`uploadDocument()` and `analyzeBankStatement()` change from taking a
plain-object DTO to also accepting a real `Buffer` (via
`@UseInterceptors(FileInterceptor('file'))` in the controller, using
`multer`'s in-memory storage - files are small, bounded by
`DOCUMENT_SIZE_LIMIT_MB`, no need for multer's disk-storage mode). The
controller derives `fileName`/`sizeBytes`/`mimeType` from the real
`Express.Multer.File` object (`file.originalname`/`file.size`/
`file.mimetype`), never from client-asserted DTO fields - closing a minor
pre-existing spoofing gap as a side effect, not the point of this change.
Validation (type/size, existing messages) is unchanged, just checked
against the real file's own properties.

A new `GET /applications/:id/documents/:itemId/file` route streams the
stored bytes back, gated by the same ownership rule already used
elsewhere in this file: a staff role in the caller's tenant, or the
borrower who owns the application - matching the dual-audience shape this
route needs (officers download intake docs, borrowers download their own
closing docs).

`apps/backoffice`'s `UPLOAD_CHOICES`/`BANK_STATEMENT_CHOICES` canned
choices are unchanged as a UX (still "ok / wrong type / too big", still a
dropdown, not a real file picker - a deliberate existing design choice,
out of scope here). What changes: selecting a choice now builds an actual
`Blob` of the chosen `sizeBytes`, filled with a deterministic repeating
ASCII pattern (documented as simulated content, same honesty as
`simulateNewBorrowerProfile()`), and uploads it as real `multipart/
form-data` through the existing `/api/proxy/*` route. That route's body
forwarding changes from `request.text()` to `request.arrayBuffer()` -
binary-safe for both JSON and multipart bodies alike, where `.text()`
risked corrupting non-UTF-8 multipart boundaries.

### B. Real document generation + signing

New `DocumentTemplateService` (`apps/api/src/applications/document-template.service.ts`):
builds the three closing-document PDFs with `pdf-lib`, a plain single-page
layout per document (not a design exercise), populated from:
- Borrower name, product, amount, tenor (from `recommendation`).
- The exact same `disclosure()` output (`packages/core`) already shown on
  the real disclosure-preview screen (DOC-5) - computed once in
  `acceptOffer()`, passed into the template, never re-derived.

`acceptOffer()` calls this to generate all three PDFs, stores each via
`DocumentStorageService`, and sets real `storageKey`/`sizeBytes`/
`mimeType: 'application/pdf'` on each `DocumentItem` (replacing the
`sizeBytes: 0` placeholder).

New `DocumentSigningService` (`apps/api/src/applications/document-signing.service.ts`):
generates (once, lazily, cached in memory for the process's lifetime - the
same single-instance rationale as `DocumentStorageService`) a self-signed
X.509 certificate + RSA keypair via `node-forge`, packaged as an in-memory
PKCS#12 buffer. `sign(pdfBytes, signerName): Buffer` adds a signature
placeholder (`@signpdf/placeholder-pdf-lib`, matching the `pdf-lib`-built
input) and applies a real detached CMS signature
(`@signpdf/signpdf` + `@signpdf/signer-p12`).

**Package choice:** the proposal that triggered this change named
`node-signpdf`; that package is deprecated upstream in favor of the
maintained `@signpdf/*` family (same author, same signing approach, API
split across focused packages). Using the deprecated package to satisfy a
request for "a free e-signature library" would ship a dead dependency on
day one; `@signpdf/signpdf` + `@signpdf/signer-p12` +
`@signpdf/placeholder-pdf-lib` + `node-forge` (self-signed cert
generation) is the drop-in, actively maintained equivalent.

`signClosingDocuments()`, for each pending `loan-agreement`/
`promissory-note` item (not `disclosure-statement`, which is acknowledged,
never signed), reads its stored unsigned PDF, signs it with the
borrower's typed name as the signer identity, stores the signed bytes
under a **new** storage key (the unsigned original is left in place,
untouched - an audit trail of "what was presented" vs. "what was signed",
for free), and updates `storageKey`/`sizeBytes` to the signed version. The
existing validation (typed name must match the borrower's real name,
agreement checkbox) is unchanged - this only changes what gets produced
once that validation passes.

### Certificate disclosure

The self-signed certificate is explicitly demo-grade: it is not issued by
a trusted CA, and nothing in this build claims otherwise. This matches
every other "real-but-simulated" adapter in this codebase (e.g.
`simulateNewBorrowerProfile()`'s own documented style) - a cryptographic
signature really is applied and really is verifiable against the
certificate that produced it, the gap being closed is "nothing was ever
produced," not "the production system's real certificate is available
here." Swapping in a bank-issued certificate in production is a
configuration change to `DocumentSigningService`, not a redesign. See
ADR-0012.

### Contract/schema changes

`documentChecklistItemSchema` (`packages/contracts`) gains
`downloadable: z.boolean()`, computed by `checklistFor()` as
`storageKey != null`. `uploadDocumentRequestSchema`/
`analyzeBankStatementRequestSchema` are removed (no longer a JSON body
shape - file + `itemId` form field instead); their backend DTOs
(`UploadDocumentDto`/`AnalyzeBankStatementDto`) shrink to just `itemId`
(the latter to nothing at all beyond the file).

## Migration plan

None required. `documents` is a `jsonb` column with no schema TypeORM
enforces; adding `storageKey` to the `DocumentItem` TypeScript type is a
pure application-level change. No `ALTER TABLE`, no backfill - existing
rows simply read `storageKey: undefined` (treated as "not downloadable"
by the `downloadable` computation), matching how this codebase's other
jsonb-column field additions (e.g. `BookingState.attempts`) were already
handled with no migration.

## Alternatives considered

- **Multer disk storage mode** (writing the upload straight to disk inside
  the interceptor) instead of memory storage: rejected for this scale -
  files are capped at `DOCUMENT_SIZE_LIMIT_MB` (10MB), buffering in memory
  before the service's own validation/storage call is simpler and
  consistent with how every other request body in this codebase is
  already fully buffered before use.
- **S3/object storage from the start**: rejected as over-engineering for
  a single-instance demo deployment - the storage interface is narrow
  enough (`save`/`read`) that swapping it later is cheap, matching this
  codebase's repeated "typed primitive now, real backing store later"
  pattern (e.g. ADR-0008, ADR-0010).
