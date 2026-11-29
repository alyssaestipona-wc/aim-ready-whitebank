# 9. The government-ID reveal action reuses the full staff-role set, not a narrower PII-only set

## Status
Accepted.

## Context
`real-bureau-and-identity-detail` (WF-4) adds a government ID to
`BorrowerProfileEntity`, masked by default wherever `findOneForTenant()`
surfaces it, and a dedicated `GET /applications/:id/government-id` action
that returns the real, unmasked value. This is the first place in this
codebase that reveals a government ID at all, so there is no existing
precedent to silently follow. The obvious alternative - restrict the reveal
to compliance/risk only, since those are the roles most associated with PII
handling elsewhere in this system (e.g. the consent-records screen, ADR-6)
- was considered and rejected, and the reasoning is worth recording rather
than leaving implicit in a route decorator.

## Decision
- **The reveal action uses the exact same `@Roles(...STAFF_ROLES)` set as
  the existing `detail()` route it extends** - branch, officer, approver,
  ops, opssup, risk, compliance. Any staff role that can already view an
  application's detail can also reveal that application's government ID.
- **This matches the existing simulated console's own Case-detail
  prototype**, where every staff role can reveal the ID there too - this
  change makes that same behavior real, not a new, stricter policy.
- **Rationale**: a government ID is operationally needed by front-line
  roles (branch, ops) at least as often as by compliance/risk - verifying a
  walk-in customer's identity, confirming a booking's paperwork - so
  narrowing this to compliance/risk would block legitimate, already-granted
  access rather than close a real gap. The dividing line this codebase
  actually cares about (per ADR-6) is audit-log hygiene, not role scope:
  every reveal, by any staff role, is audit-logged against the acting staff
  member and the application id, with the ID value itself never logged.

## Consequences
- A future change narrowing who may reveal a government ID (e.g. if a real
  bank's policy requires it) is a real, separate decision - it should not
  be read into this change's role reuse as already having been considered
  and ruled out; it simply wasn't the bar this implementation needed to
  clear.
- Every reveal, successful or refused, is audit-logged - a compliance
  review of "who revealed what, when" is always answerable from the audit
  log alone, regardless of how broad the role set is.
