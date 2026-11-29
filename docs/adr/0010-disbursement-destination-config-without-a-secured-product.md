# 10. Disbursement-destination configuration ships ahead of any product that uses it

## Status
Accepted.

## Context
BKG-5's AC asks for disbursement "paid to the borrower's own account, or
split or paid to a third party per product configuration," citing a home
loan defaulting to a developer escrow account as the example. No secured
product (home loan or otherwise) exists anywhere in this codebase - real
or simulated - since that depends on Epic 6 (Collateral), which is
entirely unbuilt. Building a fake home-loan product just to exercise this
would misrepresent the bank's actual product catalog.

The `core-banking` main spec's existing requirement is named "The
disbursement destination is a simulated placeholder." This change keeps
that exact name - even though its scope now covers third-party and split
destinations, not only the borrower-account placeholder - so the spec
sync matches and updates the existing requirement in place rather than
needing a separate rename operation.

## Decision
This change (`real-disbursement-destination-config`) builds the
destination-resolution primitive and configuration shape generically, and
proves it with tests that configure a non-default destination directly -
not via a live secured product, since none exists. Both real products
(`PL`, `SL`) are explicitly configured to the identical borrower-account,
full-amount behavior they already have today. This is the same proof
pattern `real-adapter-conformance-mode` (ADR 0008) used: build the typed
primitive honestly ahead of a live consumer, rather than fabricate a
consumer just to exercise it.

## Consequences
- When Epic 6 eventually introduces a secured product, that change only
  needs to set *that product's own* `disbursement` config (e.g. a
  `third_party` destination for a developer escrow account) - no change
  to `resolveDisbursements()` or `CoreBankingService` is expected.
- The `core-banking` requirement's name ("...is a simulated placeholder")
  undersells its now-broader scope; a future change that meaningfully
  changes this requirement again should consider a proper RENAMED
  operation at that point, not silently keep compounding a stale name.
- A reviewer should not expect to find a home-loan product or any
  collateral/LTV logic in this change - it is deliberately out of scope.
