# Design

## Context

`apps/api`'s `requestInfo()`/`resolveInfo()` (Epic 2, `WF-5`, already shipped) already let an officer request specific items - including `ri1`, "Bank statements, last 3 months" (`packages/contracts`'s `INFO_REQUEST_ITEMS`) - and later mark the request resolved manually. `resolveInfo()`'s own doc comment explicitly names itself "a manual stand-in for a real borrower response, since document upload doesn't exist yet" - that blocker is gone now that `document-checklist` (`DOC-1`/`DOC-2`) shipped a real upload/validation/simulated-scan mechanism (`uploadDocument()`, `ACCEPTED_DOCUMENT_TYPES`, `DOCUMENT_SIZE_LIMIT_MB`, the `writeDocuments()` optimistic-concurrency guard). But `uploadDocument()` itself is gated to the STRUCTURAL per-product checklist (`requiredDocumentItems()`: `gov-id`, `income-proof`) - it has no concept of `ri1` or any other ad-hoc info-requested item.

`ApplicationEntity`'s `decision` field (a `DecisionRecord`) is already guaranteed immutable by an existing, tested requirement ("Decision record is reproducible... SHALL NOT change afterwards"). `DEC-3`'s own AC ("adds a new reason to the case... updates the income-mismatch rule result") would, read literally, mutate that record - this design deliberately does not do that.

## Goals / Non-Goals

**Goals:**
- Close `DEC-3`, the last incomplete core story in Epic 3.
- Reuse the already-shipped upload validation/simulated-scan machinery rather than inventing a second one.
- Never mutate the existing immutable `decision` record.

**Non-Goals:**
- OCR / real statement parsing - `DOC-3`, already stretch-tier, untouched.
- Changing `resolveInfo()`'s manual-resolve mechanics, or auto-resolving the info request when a bank statement is uploaded - `WF-5`'s already-shipped scope stays exactly as it is; this change only adds a new, separate action available alongside it.
- Folding `ri1` into the structural per-product document checklist (`requiredDocumentItems()`) - these stay two different concepts: a fixed per-product checklist vs. an ad-hoc borrower-response request.
- A borrower-facing upload UI in `apps/web` - uploads stay officer-only, same scope `document-checklist` already established.

## Decisions

**A new, narrow endpoint (`analyzeBankStatement()` / `POST /applications/:id/analyze-bank-statement`), not an extension of `uploadDocument()`.** `uploadDocument()`'s branching is keyed to `requiredDocumentItems()`, a different, fixed list from `infoRequestItems`. Rather than widen `uploadDocument()`'s item-lookup to cover two unrelated concepts, this is its own method with its own precondition (`stage === 'Info requested'` and `'ri1'` present in `infoRequestItems`), reusing the same file-type/size validation constants and the same `writeDocuments()`-style optimistic-concurrency write pattern (pinned to the previously-read `bankStatementAnalysis` value) for a new `bankStatementAnalysis` column.

**The analysis is a new, separate field - never a mutation of `decision`.** `DEC-3`'s AC literally says "adds a new reason" and "updates the income-mismatch rule result," but both of those live inside the already-immutable `DecisionRecord`. This design satisfies the AC's *observable intent* (the officer sees new, bank-statement-informed information before deciding) through a distinct `bankStatementAnalysis` section shown alongside - not merged into - the original decision summary. The original score/grade/rules/reasons the borrower was originally assessed against stay exactly as recorded, satisfying the reproducibility requirement; the new analysis is presented as what it is: new evidence gathered afterward, not a retroactive edit.

**Simulated analysis is a pure, deterministic function of already-known declared figures**, not randomized - `simulateBankStatementAnalysis(declaredIncomeCentavos, declaredObligationsCentavos)` in `packages/core`, returning a fixed-ratio "verified" salary credit (a simulated under-verification haircut, e.g. 0.92x declared), recurring obligations (a simulated slight increase, e.g. 1.05x declared, representing obligations not captured at application time), a fixed `monthsOfCoverage: 3` (matching the "last 3 months" request), an `averageDailyBalance` derived from the verified salary credit, `returnedItemsCount: 0`, and a `recommendedAmount` (verified salary credit × a simulated affordability multiplier, capped at never exceeding the application's own originally-requested amount). Deterministic, not random, so it is actually testable - a simulated provider that happens to use a formula rather than a lookup table or RNG, same spirit as `simulateDecision()`'s own scorecard formula.

**Role scope matches every other officer-only action already on this controller** (`requestInfo`, `resolveInfo`, `recommend`, `uploadDocument`, `verifyDocument`): `@Roles('officer')`, no new role introduced.

## Risks / Trade-offs

**[Risk]** Interpreting "adds a new reason"/"updates the rule result" as a separate section rather than a literal mutation is a judgment call that could read as under-delivering the letter of `DEC-3`'s AC. **Mitigation**: the alternative (mutating an already-shipped, tested immutability guarantee) is a correctness regression against a *different*, already-shipped requirement - preserving that invariant is the more important constraint, and the officer-visible *effect* (new information, before deciding) is still delivered in full.
