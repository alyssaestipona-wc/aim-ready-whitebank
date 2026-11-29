# Design

## Context

`CoreBankingService.getAccount()`/`getSchedule()`/`getTransactions()`
(`apps/api/src/core-banking/core-banking.service.ts:164-217`) already exist,
computing balance/schedule/transactions live from the loan account's stored
terms on every call (confirmed: `getSchedule()`'s own comment states
"computed fresh from the account's stored terms every call, never read from
a persisted schedule"). `disclosureForBorrower()`
(`apps/api/src/applications/applications.service.ts:1756`) is the exact
structural precedent for a borrower-scoped, stage-gated read: looks up the
application, refuses with `NotFoundException` unless
`tenantId`/`borrowerId` match the caller, then `BadRequestException` if the
stage precondition isn't met. The existing simulated `/loan` page
(`apps/web/src/app/loan/page.tsx`) is the UX this change ports to real,
same pattern DOC-4/DOC-5 already used for their own simulated-to-real
screen ports. See proposal.md - Why, Non-goals.

## Goals / Non-Goals

**Goals:** a real, borrower-scoped, `Disbursed`-gated read exposing the
already-real core-banking adapter's read side.

**Non-Goals:** any change to the adapter's own read methods; repayment,
statements, payoff quotes (SS-4/SS-5, already deferred).

## Decisions

**New method on `ApplicationsService`, not a new controller on
`core-banking`'s own module** — matches `disclosureForBorrower()`'s own
placement: the ownership/stage check is an application-lifecycle concern,
not a core-banking concern; `core-banking`'s module stays a pure adapter
with no borrower-facing routes, consistent with every other adapter in this
codebase (bureau, eKYC) never being called directly from a controller.

**Single combined response** (account + schedule + transactions in one
call), not three separate endpoints — the simulated `/loan` page's own UX
needs all three together on one screen; splitting into three round-trips
would be pure overhead with no real benefit here.

## Risks / Trade-offs

- [None of `getAccount`/`getSchedule`/`getTransactions` currently accept a
  "no account yet" case gracefully - they throw `NotFoundException`] →
  Acceptable: this read is only reachable once `application.stage ===
  'Disbursed'`, which this codebase's own `checkBooking()` guarantees never
  happens without a loan account already having been created in the same
  write - the two states cannot diverge.
