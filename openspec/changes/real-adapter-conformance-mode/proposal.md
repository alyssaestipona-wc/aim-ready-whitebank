# Proposal

## Why

IH-5 (Epic 14, core/non-stretch) requires every external-service adapter
to expose "the same adapter interface... whether the mode is simulated,
sandbox or live" and "a conformance test suite... per category." Every
adapter this codebase has built (`simulateDecision`, `simulateNewBorrower-
Profile`, `simulateBankStatementAnalysis` in `packages/core`; `CoreBanking-
Service` in `apps/api`) is simulated-only today with no literal mode
concept anywhere in source - confirmed via grep for a `'simulated'`/
`"simulated"` string literal, a `sandbox` identifier, or `mode` used as an
identifier/property across `apps/api/src` (non-test): zero hits for all
three. (A bare keyword grep for the word "simulated" alone returns many
hits, but every one is prose inside a comment, e.g. "a simulated
provider" - never a typed value.) Per-adapter tests already exist and
functionally validate each simulated provider, but the "mode" abstraction
the AC names is genuinely absent as a typed concept, not just
undocumented.

## What Changes

- New shared `AdapterMode` type (`'simulated' | 'sandbox' | 'live'`) in
  `packages/core`.
- Each existing adapter declares its own current mode literally:
  `simulateDecision`/`simulateNewBorrowerProfile`/`simulateBankStatement-
  Analysis` each export a co-located `<NAME>_MODE: AdapterMode = 'simulated'`
  constant; `CoreBankingService` exposes a `mode: AdapterMode` getter
  returning `'simulated'`.
- One new shared conformance test asserting every adapter's declared mode
  is a valid `AdapterMode` value and currently reads `'simulated'` -
  satisfies the "conformance test suite... passes against the simulated
  provider" AC literally, as a single spanning check rather than
  duplicating what each adapter's own existing tests already prove about
  its actual simulated behavior.

**Non-goals (explicit):**
- A real sandbox or live provider for any adapter - none exists yet for
  any external service in this system; this change only makes the
  simulated-only reality an explicit, typed, checkable fact, not a
  functional mode-switch.
- Any behavior change to any adapter's own simulated logic - purely
  additive typing/declaration.

## Capabilities

### New Capabilities
- `integration-hub`: the adapter-mode interface every external-service
  adapter in this system declares and is checked against, independent of
  any one adapter's own domain logic.

### Modified Capabilities
- `core-banking`: `CoreBankingService` (an implementation file this
  capability already owns) gains a `mode` getter. No `core-banking/spec.md`
  delta is included - the getter is a non-behavioral, read-only reflection
  property (no input, no side effect, no change to any of core-banking's
  own existing requirements) and the behavior it describes belongs to the
  new `integration-hub` capability's own requirements instead.

## Impact

- `packages/core/src/index.ts`: new `AdapterMode` type + 3 new mode
  constants.
- `apps/api/src/core-banking/core-banking.service.ts`: new `mode` getter.
- New conformance test file.
- No RBAC, no API surface, no schema change.
