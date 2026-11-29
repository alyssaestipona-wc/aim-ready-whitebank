# Proposal: Real documents-and-signing status screen

## What

Convert `apps/backoffice`'s "Documents and signing" screen (`/signing`) from a
fully simulated screen (reading the in-memory mock engine) into a real one,
backed by `apps/api`. Closing documents now generate and get a real
cryptographic signature automatically the moment a borrower accepts their
offer (`real-document-generation-and-storage`) - there is nothing left for
loan operations to manually "generate and send." This screen instead shows,
for real, which closing documents are still awaiting the borrower's
signature across the whole tenant, and lets loan operations log a follow-up
when one has been outstanding a while.

## Why

A whole-app Flow 1/2 audit flagged this as the same bug pattern already
fixed for the real queues/approvals/booking screens this session: a real
backend capability exists (closing-document generation and signing,
PR #48), but the screen a loan-operations user actually lands on for this
part of the flow was still the original simulated one, never converted.

## Scope

In scope: `apps/api`'s `signingQueue()` (read) and
`resendSignatureRequest()` (write) on `ApplicationsService`, their
controller routes, the `DocumentItem`/`DocumentChecklistItem` shape gaining
a real `remindedAt` field, and `apps/backoffice`'s `/signing` page rewired
to this real data.

Out of scope: the simulated `/booking` screen and the `/queues`/`/approvals`
real-landing work (tracked separately); any real email/SMS delivery for the
"resend" action (there's no real e-signature provider in this build to
resend a notification through - see design.md).

## Non-goals

Does not add document generation to this screen - that already happens
automatically at `acceptOffer()`. Does not add a real notification to the
borrower when staff resend - that would need borrower notifications (WF-6,
not built) wired up, which this change does not attempt.
