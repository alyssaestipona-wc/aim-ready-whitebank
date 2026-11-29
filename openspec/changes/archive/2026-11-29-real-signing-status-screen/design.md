# Design

## Problem

`apps/backoffice`'s `/signing` screen still reads `ctx.s.apps` (the simulated
in-memory mock engine) and drives a "Generate and send" button
(`generateDocs()`) that has no real counterpart - closing documents already
generate and get a real cryptographic signature automatically the moment a
borrower accepts their offer (`real-document-generation-and-storage`, PR
#48). The screen a loan-operations user actually lands on for this part of
the flow was never converted to the real data.

## Approach

**Read side**: `ApplicationsService.signingQueue(tenantId)` queries every
Documentation-stage application for the tenant, joins borrower names the
same way `consentRecords()` already does (batch `UserEntity` lookup by id,
not a query-builder join), and returns each application's closing-document
checklist filtered to items whose status is genuinely `Sent for signature`
(not every closing item - an already-`Signed` or `Acknowledged` one has
nothing to follow up on). A new `GET /applications/signing-queue` route,
gated to `ops`/`compliance` (matching the simulated screen's existing
access rule), declared before `GET /:id` per this controller's existing
convention for named routes.

**Write side**: `ApplicationsService.resendSignatureRequest(user, id,
itemId)` is the "log a follow-up" action. **There is no real e-signature
provider in this build to actually resend a notification through** - the
self-signed signing mechanism (PR #48) is a cryptographic operation, not a
delivery channel, and borrower notifications (WF-6) aren't built. Rather
than fake a "notification sent" outcome that nothing would actually
deliver, this records a real, persisted `remindedAt` timestamp on the
specific `DocumentItem`, visible to any staff viewing the case, and writes
a real audit-log entry (`signature_request_resent`) - an honest "staff
followed up" record, not a simulated delivery. This is the same
honest-disclosure discipline this codebase already applies to its other
simulated-but-real adapters (bureau score, bank-statement analysis): the
action does something genuinely real and persisted, it just isn't the
thing its label might suggest to someone unfamiliar with this build's
scope. Refused (no-op) for a document that isn't currently `Sent for
signature`, or an unknown item id - same refusal shape as every other
business-rule refusal in this service (`{ok: false, error}`, never a
silent success).

`DocumentItem` (the jsonb-stored shape) and `DocumentChecklistItem` (the
client-facing projection) both gain `remindedAt: string | null` - a pure
additive field on an already-untyped jsonb column, no migration needed
(same reasoning as PR #48's own `storageKey` addition).

## Why a dedicated read model, not reusing `listApplications`

`listApplications()`'s `StaffApplicationListItem` has no document-checklist
data at all, and adding it there would require either an expensive N+1 (one
detail fetch per row) or bloating every list response with data only this
one screen needs. A dedicated `signingQueue()` - same shape of decision as
`approvalsSummary()`/`bookingReconciliation()`, each its own purpose-built
read - fetches exactly what this screen needs in one query plus one batched
borrower lookup.

## Alternatives considered

- **Keep `/signing` as a no-op "nothing to do here anymore" placeholder.**
  Rejected per explicit product decision: the user asked for a real
  status/manual-trigger view, not removal.
- **Make "resend" actually call some generic notification stub that logs
  "would have sent an email."** Rejected as needless indirection -
  recording the real, meaningful fact (staff followed up, when) is more
  honest and more useful than pretending to invoke a delivery mechanism
  that isn't wired to anything.
