# 8. Adapter mode is a typed label today, not a behavior switch - deciding what IH-5 actually required now

## Status
Accepted.

## Context
IH-5's own AC asks every external-service adapter to expose "the same
adapter interface... whether the mode is simulated, sandbox or live" and
"a conformance test suite... per category." Read generously, that implies
adapters that genuinely switch behavior by mode and a conformance suite
scoped per provider category. This system has 4 adapters today
(`simulateDecision`, `simulateNewBorrowerProfile`,
`simulateBankStatementAnalysis` in `packages/core`; `CoreBankingService`
in `apps/api`), and every one of them is simulated-only - no real sandbox
or live provider exists anywhere in this codebase for anything to switch
to, or to test against.

## Decision
This change (`real-adapter-conformance-mode`) satisfies IH-5's AC
**literally, not in full spirit, and that gap is deliberate**:
- Each adapter gets a shared `AdapterMode` type (`'simulated' | 'sandbox' |
  'live'`) and declares its current mode as a static, read-only value -
  `simulated` for every adapter today. No adapter actually branches its
  own behavior on this value.
- One shared conformance test asserts every adapter's declared mode is
  valid and currently `'simulated'` - a single cross-adapter check, not a
  suite scoped per provider category.

Building real mode-switching behavior or a true per-category suite now
would be speculative generality for providers that don't exist yet - this
is the smallest honest slice that makes "every adapter is simulated
today" an explicit, typed, checkable fact rather than an implicit one.

## Consequences
- **A new ADR is needed when the first real sandbox or live adapter is
  actually built** - at that point, someone must decide how an adapter
  genuinely switches behavior by its declared mode (a strategy/provider
  pattern? a constructor parameter? per-tenant config, mirroring
  `TenantConfigService`'s own precedent?), and what a true per-category
  conformance suite looks like (one that can run the *same* test body
  against both the simulated and the real provider, proving behavioral
  parity, not just that a mode value is set).
- Until then, `integration-hub`'s "Every adapter currently runs in
  simulated mode" requirement is a snapshot of present state, not a
  permanent guarantee - the future change that introduces a real adapter
  updates that requirement too.
- A reviewer should not mistake this change's static labels for a
  functioning mode-switch; they are intentionally not that.
