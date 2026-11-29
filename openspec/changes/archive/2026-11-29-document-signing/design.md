# Design

## Context

`apps/api/src/applications/applications.service.ts` already has two close precedents for everything this change needs: `applyDecision()` (private helper behind `decide()`) is the established conditional-`UPDATE` race-safety pattern (`WHERE stage = :stage AND recommendation ->> 'recommendedAt' = :recommendedAt`, checking `affected !== 1`), and `writeDocuments()` (behind `uploadDocument()`/`verifyDocument()`) is the established pattern for pinning a jsonb-column write to its previously-read value. Neither is reused directly - `applyDecision()`'s patch type and `WHERE` clause are hardcoded to `Approval` → `Offer`/`Declined`, and `writeDocuments()` never touches `stage` - but both are copied in shape for this change's own conditional writes, per AGENTS.md's "three similar lines over a premature abstraction" principle.

The simulated console (`apps/web/src/mock/actions.ts`) already has a complete, working implementation of both actions (`acceptOffer(acknowledged)`, `signDocuments(typedName, agree)`) and their UI (`app/offer/page.tsx`, `app/sign/page.tsx`) - this change ports that logic and its exact validation messages into the real pipeline, per this session's established "port the simulated console's logic, don't invent from scratch" convention, adapting only where the real pipeline genuinely has no analog (see Decisions).

## Goals / Non-Goals

**Goals:** a real accept-offer action and a real SIMULATED-e-signature action, both borrower-scoped and race-safe, taking an `Offer`-stage application through `Documentation` to a terminal-for-this-slice `Booking` stage; a widened document checklist showing the new signing states on both the real borrower screen and the real staff detail screen.

**Non-Goals:** see proposal.md (real e-signature vendor/crypto, real document rendering, Epic 7's booking logic, secured-product closing documents).

## Decisions

**`Documentation`/`Booking` are added to `OPEN_STAGES`, and the `idx_applications_open_per_product` partial unique index is widened to match.** `OPEN_STAGES` alone is an app-level pre-check (`create()`'s own `findOne` + stage check, with a known race window the index closes - see that method's own existing comments). Without the index change, two genuinely concurrent requests could still create a second open application for a borrower whose first one is mid-closing, even though the app-level check would correctly refuse a non-concurrent second attempt. The index is dropped and recreated with the wider predicate, the same approach `AddRecommendationAndTenantConfig`'s migration already used when `Approval` was added.

**Offer acceptance and signing are new, purpose-built private helpers (`writeDocumentsAndStage()`), not a generalization of `applyDecision()`/`writeDocuments()`.** `applyDecision()`'s patch shape is specific to the decide-flow's own fields; `writeDocuments()` never changes `stage`. A new helper that conditionally writes `documents` + `stage` + `stageEnteredAt` together, pinned on both `WHERE stage = :fromStage AND documents = :prev`, covers both of this change's own writes without forcing either existing helper to grow unrelated parameters.

**The `documents` pin matters even though `stage` is also pinned**, specifically for `acceptOffer()`: `Offer` remains an `OPEN_STAGES` member (an application can still be in `Offer` while an officer uploads/verifies an unrelated intake document), so pinning only `stage` would let a concurrent intake-document write and this change's own closing-document write silently race on the same jsonb column. Pinning both closes that window, mirroring the exact concurrency-guard rigor this session's own code-review passes have required elsewhere (e.g. `decide()`'s `recommendation ->> 'recommendedAt'` pin).

**Accept-offer generates the full closing-document checklist in one atomic step, not two.** The simulated console spreads this across two steps: `acceptOffer()` only acknowledges the disclosure statement; a later `advanceBank()` timer tick generates the loan agreement/promissory note as "Sent for signature", simulating a bank-side delay. The real pipeline has no background "bank" process to simulate a delay against - introducing an artificial two-step gap here would add complexity with no real analog, so this change collapses both steps into one: `acceptOffer()` immediately creates all three closing-document items (disclosure statement `Acknowledged`; loan agreement and promissory note `Sent for signature`) in the same write that advances the stage.

**Signing is one endpoint that signs every pending closing document at once**, not a per-item endpoint - the simulated `signDocuments()` is unambiguous about this (`x.docs.map((d) => (/Sent for signature/.test(d[1]) ? ... : d))`, a single pass over every matching item), and the "port, don't invent" convention favors matching it exactly over inventing a more granular endpoint nothing in the backlog or the simulated precedent asks for.

**The typed-name check compares against the borrower's real stored `UserEntity.name`**, case-insensitive and trimmed, exactly matching the simulated `signDocuments()`'s own check and refusal message (`` `Type your name exactly as it appears on your account: ${b.name}.` ``). This requires injecting `UserEntity`'s repository into `ApplicationsService` for the first time - `UserEntity` was not previously registered in `ApplicationsModule`'s `TypeOrmModule.forFeature([...])`, so it is added there.

**Closing-document items reuse `DocumentItem`'s existing shape** (`fileName`, `sizeBytes`, `mimeType`, `uploadedAt`, `verifiedAt`) with placeholder values (`"<label>.pdf"`, `0` bytes, `application/pdf`) rather than widening the entity shape to make those fields optional - there is no real file behind these items (see proposal.md's Non-Goals), and a placeholder is simpler than an optional-fields variant of a type every other part of the codebase already treats as fully populated.

**`checklistFor()` appends closing items only once they exist**, unlike intake items (which are always seeded as `Missing` before upload). A closing item has no meaning before `acceptOffer()` creates it - fabricating a `Missing` closing-document row for every application regardless of stage would be misleading on every pre-`Offer`-stage application's detail screen.

## Risks / Trade-offs

**[Risk]** `Booking` being terminal for this slice means a `Booking`-stage application has no real way forward until Epic 7 ships. **Mitigation**: named explicitly as a non-goal; the simulated console's own `advanceBank()` continues to drive simulated applications through `Booking` → `Disbursed` unaffected, and a real `Booking`-stage application simply waits, the same honest "as far as this slice goes" posture `document-checklist`'s own design.md already took for signing states before this change existed.

**[Risk]** Closing-document "files" are placeholders with no real content. **Mitigation**: explicitly non-goaled (no real document rendering exists anywhere in this codebase yet); a later change can wire real templating without changing this change's checklist-item shape.
