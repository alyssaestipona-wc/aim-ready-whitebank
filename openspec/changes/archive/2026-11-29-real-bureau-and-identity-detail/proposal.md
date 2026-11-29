# Proposal

## Why

WF-4 ("Review a case from one unified screen", Epic 2) is the single
remaining core (non-stretch, non-defer) MVP gap. Confirmed this session:
the stage tracker, decision summary, rule-by-rule pass/fail/warn results
(with actual tested values), decision record, and full activity history
are already real and already shown on the staff detail screen. The only
two remaining ACs are bureau/internal-relationship data and a masked,
audit-logged government ID - neither has any real (simulated) data
anywhere in this codebase today. This change builds that primitive, same
pattern as the core-banking adapter unlocking BKG/SS-3: build the missing
simulated data first, wire the consumer screen as an immediate follow-up.

## What Changes

- `BorrowerProfileEntity` gains 7 new columns: `bureauScore`, `tradeLines`,
  `utilisationPct`, `delinquencies` (the bureau-detail fields) and
  `depositBalance`, `monthlyInflows`, `existingLoans` (the internal-
  relationship fields) - all generated at registration, same lifecycle as
  the existing `bureau`/`stable`/`sanctions`/`defaulted` fields.
- `BorrowerProfileEntity` also gains `governmentIdNumber`, a simulated,
  deterministic ID (no real document OCR exists anywhere in this system),
  generated at registration the same way.
- `simulateNewBorrowerProfile()` (`packages/core`) extended to generate
  all 8 new fields, consistent with its existing fixed-default style (a
  thin-file new registrant with no banking history: low trade lines, zero
  delinquencies, modest deposit/inflows, zero existing loans).
- Staff application detail (`findOneForTenant()`) gains a `borrowerProfile`
  section: `bureauScore: number`, `tradeLines: number`, `utilisationPct:
  number` (0-100), `delinquencies: number`, `depositBalance`/
  `monthlyInflows: number` (centavos), `existingLoans: number`, plus the
  government ID *masked* by default in the exact format `•••• •••• 1234`
  (last 4 characters visible, every other character replaced with `•`).
- New `GET /applications/:id/government-id` (staff-only, same role set as
  the existing detail read): returns the borrower's real, unmasked
  government ID for a staff caller who can already view that application.
  Every call is audit-logged (success or refusal), naming the application
  id and acting staff member only - never the ID value itself in the log.

**Non-goals (explicit):**
- Wiring this data into the real backoffice detail screen's UI (the
  "unified screen" itself) - that is the immediate next slice, reusing
  this primitive. This change is API/data-model only.
- Real bureau provider integration, real document OCR, or any real
  external identity-verification service - all simulated, per this
  session's established adapter-isolation principle.
- Whether a reveal also needs to appear in the real `history`/
  `ActivityEvent` array (not just the audit log) - the simulated
  console's own Case-detail prototype expects a reveal to show as a
  history entry on the case page itself. Today these are genuinely
  different capabilities/datasets, so no conflict exists yet - this
  change only writes the audit-log entry. The next slice (screen wiring)
  needs to decide this explicitly, not rediscover it mid-implementation.

## Capabilities

### Modified Capabilities
- `application-intake`: adds the bureau-detail/relationship profile
  fields and the government-ID read/masking/reveal-with-audit behavior
  to the existing staff application detail read.

## Impact

- `apps/api/src/applications/borrower-profile.entity.ts`: 8 new columns
  + migration.
- `packages/core/src/index.ts`: `NewBorrowerProfile` type and
  `simulateNewBorrowerProfile()` extended.
- `apps/api/src/applications/applications.service.ts`: `findOneForTenant()`
  response gains `borrowerProfile`; new `revealGovernmentId()` method.
- `apps/api/src/applications/applications.controller.ts`: new route.
- `packages/contracts`: `StaffApplicationDetail`'s schema gains
  `borrowerProfile`; new response schema for the reveal endpoint.
- RBAC: same staff-role set that already reads application detail; no
  new role.
- No change to the decision pipeline, credit policy, or any existing
  field already surfaced.
