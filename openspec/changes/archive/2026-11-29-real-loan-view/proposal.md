# Proposal

## Why

SS-3 ("See my loan live from core banking") is the one remaining core
(non-stretch, non-defer) story in Epic 8 — SS-0, SS-1, SS-2 are all done.
The real core-banking adapter's read side (`CoreBankingService.getAccount`/
`getSchedule`/`getTransactions`) already exists (shipped with BKG-1..5,
Epic 7), computing balance/schedule/transactions live from the loan
account's stored terms, never duplicated — exactly what SS-3's own AC
requires ("figures... read from, or calculated by, core banking on
demand"). No borrower-facing route exposes it yet.

## What Changes

- New `GET /applications/:id/loan` (borrower-authenticated, same ownership
  check `disclosureForBorrower()` already uses): refused unless the caller
  owns the application and it is in `Disbursed` stage; otherwise returns
  the loan account, its repayment schedule, and its transaction history,
  calling straight through to `CoreBankingService`'s existing read methods.
- `apps/web`'s real application-status screen (`/my-applications`) shows a
  real loan section once an application reaches `Disbursed`, reusing the
  existing simulated `/loan` page's UX shape (balance, release details,
  effective rate, paginated repayment schedule) but reading from this new
  real endpoint.

**Non-goals (explicit):**
- Repayment/auto-debit (SS-4), statements/payoff quotes (SS-5) — both
  already deferred in the tracker, unrelated to this change.
- Any change to the core-banking adapter's own read methods — they are
  already real and unchanged by this proposal; this is purely a new
  borrower-facing consumer of them.
- A UI for the transaction history the endpoint returns — SS-3's own AC
  only names balance/schedule/history as things the borrower's app reads
  live; the simulated `/loan` page being ported has no transaction-list UI
  either, so the endpoint returns it (for completeness and future reuse)
  without this change adding a screen for it.

## Capabilities

### Modified Capabilities
- `application-intake`: adds the borrower-facing loan-view read, same
  ownership/stage-gating pattern as the existing `disclosureForBorrower()`
  requirement.
- `borrower-portal`: adds a real loan section to the existing real
  application-status screen, distinct from the simulated `/loan` page it
  mirrors.

## Impact

- `apps/api/src/applications/`: new service method + route, calling
  `CoreBankingService`'s existing read methods (no core-banking changes).
- `packages/contracts`: new response schema (account, schedule rows,
  transactions).
- `apps/web/src/app/my-applications/`: new real loan section.
- RBAC: borrower-only, own-application-only (no new role).
- No change to credit policy, decisioning, or any write path.
