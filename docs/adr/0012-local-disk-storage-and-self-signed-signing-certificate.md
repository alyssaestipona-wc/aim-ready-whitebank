# 12. Local-disk document storage and a self-signed signing certificate

## Status
Accepted.

## Context
A whole-app bug/flow audit found two real gaps on Flow 1/2's own closing
step: no real file storage existed anywhere (`uploadDocument()`/
`analyzeBankStatement()` stored only metadata), and no real document
generation/e-signature existed for DOC-4's closing documents
(`acceptOffer()`/`signClosingDocuments()` fabricated placeholder metadata
and flipped a status, producing nothing real).

Two choices had to be made honestly rather than deferred: where real file
bytes live, and what signs a real PDF when no production bank-issued
signing certificate exists in this environment.

## Decision
**Storage**: local disk under `apps/api`'s own process
(`DocumentStorageService`, `DOCUMENT_STORAGE_DIR`), matching this
codebase's established single-instance deployment model - the same
rationale `PendingLoginStore`'s in-memory store already uses. A real
multi-instance deployment would swap this one service for an
S3-compatible client behind the same narrow `save()`/`read()` interface;
nothing else in the codebase needs to change when that happens.

**Signing certificate**: a self-signed X.509 certificate + RSA keypair,
generated once per process via `node-forge` and cached in memory
(`DocumentSigningService`). It is not issued by a trusted CA, and nothing
in this build claims otherwise - the gap being closed is "nothing real
was ever produced or signed," not "a production-trusted certificate is
available in this demo environment." The cryptographic signature it
produces is still genuine and independently verifiable against that
certificate; only the certificate's trust chain is demo-grade. Swapping
in a real bank-issued certificate in production is a configuration change
to `DocumentSigningService`, not a redesign.

**Package choice**: `@signpdf/signpdf` + `@signpdf/signer-p12` +
`@signpdf/placeholder-pdf-lib`, not `node-signpdf`. The feature request
that triggered this change named `node-signpdf` as "a free e-signature
library" - that package is deprecated upstream (since Oct 2023) in favor
of the `@signpdf/*` family (same author, same signing approach, split
across focused packages). Shipping a dead dependency on day one to match
a literal name would be worse engineering than using its maintained,
drop-in equivalent.

## Consequences
- A multi-instance production deployment needs a real object-storage
  swap for `DocumentStorageService` and a real bank-issued certificate
  for `DocumentSigningService` - both isolated behind narrow interfaces,
  so neither swap touches calling code in `applications.service.ts`.
- Every generated/uploaded document's real bytes now exist and are
  retrievable (`GET /applications/:id/documents/:itemId/file`), closing
  the "no real file storage" and "no real document generation" findings
  for Flow 1/2's closing step.
- The unsigned, placeholder-bearing PDF `acceptOffer()` stores is never
  overwritten by `signClosingDocuments()` - the signed version is stored
  under a new key, leaving a "what was presented" vs. "what was signed"
  trail for free.
