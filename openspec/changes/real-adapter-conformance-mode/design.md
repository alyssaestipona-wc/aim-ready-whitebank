# Design

## Context

`packages/core` has 3 simulated functions (`simulateDecision`,
`simulateNewBorrowerProfile`, `simulateBankStatementAnalysis`); `apps/api`
has 1 class-based adapter (`CoreBankingService`). None declares a `mode`
anywhere - confirmed via grep for `mode`/`'simulated'`/`sandbox` across
`apps/api/src` (non-test) returning zero hits. See proposal.md - Why,
Non-goals.

## Goals / Non-Goals

**Goals:** make the "every adapter is simulated today" fact explicit,
typed, and checkable by one shared test, satisfying IH-5's own AC wording
literally.

**Non-Goals:** any real sandbox/live provider; any behavior change.

## Decisions

**A plain string-literal type + per-adapter constants, not a shared base
class or interface with a `mode` method** - these adapters have
genuinely different shapes (3 plain functions vs. 1 injectable service);
forcing a common base class purely to carry one field would be more
structure than the AC asks for. A shared type plus a conventionally-named
constant/getter on each is the smallest honest fix.

**One new spanning conformance test, not duplicating each adapter's own
existing behavioral tests** - `simulateDecision`'s own test already proves
it behaves correctly as a simulated provider; this new test only proves
the separate, additive claim that its mode is declared and reads
`simulated` - the literal "conformance test suite... passes against the
simulated provider" the AC asks for, without re-testing behavior already
covered.

## Risks / Trade-offs

- [None] - purely additive typing with no behavior change.
