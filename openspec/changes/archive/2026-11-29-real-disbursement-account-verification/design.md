# Design

## Context

See proposal.md - Why. `CoreBankingService` already derives a deterministic disbursement destination (`disbTo: SIM-<borrowerId>`) inside `createAccount()`, and already has a per-tenant simulated-outage flag (`TenantConfigService.get(tenantId).coreBankingDown`) that `createAccount()` checks before creating an account. `submitBooking()` currently only checks `isKycValid()`.

## Goals / Non-Goals

**Goals:**
- Add a pre-booking disbursement-account-verification gate, checked at submission time (`submitBooking()`), not only discoverable later at the checker step.
- Reuse the existing `coreBankingDown` flag and the existing deterministic destination derivation - no new config, no new entity field.

**Non-Goals:**
- Does not add real bank-account capture, a caller-supplied destination, split/third-party disbursement destinations, or any new UI for entering an account (all out of scope per BKG-5's remaining split/third-party gap, which depends on Collateral - untouched here).
- Does not change `createAccount()`'s own existing behavior, its idempotency, or its own simulated-failure requirement.
- Does not duplicate the sanctions/AML knockout (DEC-1's policy pipeline already declines a sanctioned applicant long before Booking stage; re-checking `sanctions` at booking would be unreachable dead code, so this design does not use it).

## Decisions

- **Verification check = resolvability of the same existing deterministic value, gated by the same existing outage flag.** Alternative considered: invent a second, independent "verified account" value or a new config flag. Rejected - it would contradict the existing core-banking spec's "not presented as a verified real account number" constraint and add a config surface with no real behavior behind it. Tying verification to the same flag `createAccount()` already checks means the new check is observably meaningful (it fails exactly when the same real outage condition is on) without inventing new simulated state.
- **Placed on `CoreBankingService`, not `ApplicationsService`.** The check needs `TenantConfigService` (core-banking's own dependency) and owns the destination-derivation logic already; keeping both in one place avoids a second source of truth for the deterministic value.
- **Checked in `submitBooking()`, after `isKycValid()`.** Matches the existing checklist's left-to-right ordering (approvals/documents already gated by stage, then KYC, then this) and the existing refusal shape (no stage change, specific message).

## Risks / Trade-offs

- [The same `coreBankingDown` flag now gates two different moments (submission and check)] -> Acceptable: it's the same real condition (core banking is unreachable) observed at two points in the same workflow, not two different conditions sharing one flag by coincidence. Enabling it for a test now fails bookings at submission instead of only at check time, which is a strict improvement (fails fast), not a regression.
- [Verification always succeeds whenever the flag is off, since every borrower has a derivable destination] -> By design: this is the same honest scope as `createAccount()`'s own non-goal statement ("not presented as a verified real account number") - there is no real captured account data to fail against; the only real failure mode available in this environment is the adapter itself being unreachable.
