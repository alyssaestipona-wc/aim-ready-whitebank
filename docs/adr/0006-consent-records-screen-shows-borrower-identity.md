# 6. The real consent records screen shows borrower identity; audit-log details do not

## Status
Accepted.

## Context
This session's `branch-assisted-intake` change (INT-2) fixed a real finding:
an audit-log `detail` blob had leaked `borrowerEmail`, violating `AGENTS.md`'s
"No PII in logs" rule — audit entries should name actors and ids, never a
borrower's contact details. `real-consent-records-screen` (CMP-2) adds a new
tenant-wide, compliance-only read (`GET /applications/consent-records`) that
*does* return each record's borrower email, alongside id and application id.
Without a stated rule, a future reviewer could reasonably flag this as a
repeat of the same PII leak — it is not, and the distinction is worth
recording rather than re-litigating on every future compliance screen.

## Decision
- **An audit-log entry's `detail` blob stays id-only.** Its purpose is a
  tamper-evident record of *what happened*, correlated by id; it is never
  the place to look someone up by name or email.
- **A compliance-only, role-gated identity-lookup screen may show a
  borrower's email (and other identifying fields already stored for real)
  when that lookup is the screen's actual purpose.** The real consent
  records screen's whole point is auditing consent capture against a
  specific borrower's identity, searchable by that identity — showing the
  email here is the feature, not a leak.
- **The dividing line**: `AuditLogService`'s own write path (and anything
  that composes a `detail` object logged through it) stays id-only, always.
  A separate, purpose-built compliance read (its own service method,
  returning its own view type) may include identity fields when the
  requirement explicitly calls for search-by-identity, as CMP-2's own spec
  does.

## Consequences
- Future compliance screens built the same way (e.g. AML escalations,
  related-party lending, per `staff-console`'s "Compliance views"
  requirement) may follow the same pattern without re-deriving it — show
  identity on the dedicated read, keep audit-log details id-only.
- A code reviewer checking a new audit-log call site for PII should still
  flag any identity field in a `detail` blob; this ADR does not loosen that
  rule, it only scopes it to audit-log writes specifically, not every
  compliance-facing read in the system.
