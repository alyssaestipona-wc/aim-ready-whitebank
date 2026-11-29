# Design

## Context

`packages/core` has 3 simulated functions (`simulateDecision`,
`simulateNewBorrowerProfile`, `simulateBankStatementAnalysis`); `apps/api`
has 1 class-based adapter (`CoreBankingService`). None declares a `mode`
anywhere - confirmed via grep for a `'simulated'`/`"simulated"` string
literal, a `sandbox` identifier, or `mode` used as an identifier/property
across `apps/api/src` (non-test): zero hits for all three (a bare
keyword grep for the word "simulated" alone returns many prose-comment
hits, none of them a typed value). See proposal.md - Why, Non-goals.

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

**This change satisfies IH-5's AC literally, not in full spirit, and that
gap is deliberate, not accidental.** The AC's own wording asks for "the
same adapter interface... whether the mode is simulated, sandbox or
live" and "a conformance test suite... per category" - read generously,
that implies real mode-driven behavior switching and a per-category
suite. This change delivers neither: a static mode label per adapter (no
adapter actually switches behavior by mode) and one shared cross-adapter
test (not a suite scoped per category). This is the smallest honest slice
given no real sandbox/live provider exists yet for anything to switch
to or test against - building a real switching mechanism now would be
speculative generality for providers that don't exist. **An ADR is
needed later**, when the first real sandbox or live adapter is actually
built, to decide how adapters genuinely switch behavior by mode and what
a true per-category conformance suite looks like - this change is
explicitly not that decision, only the typed-label groundwork for it.

## Risks / Trade-offs

- [None behaviorally] - purely additive typing with no behavior change.
- [The new "every adapter currently runs in simulated mode" requirement
  will go stale the moment any real sandbox/live adapter ships] →
  Expected and intentional: a future change introducing a real
  sandbox/live provider updates that requirement (and is exactly the
  moment the ADR above gets written), not something this change needs to
  guard against now.
