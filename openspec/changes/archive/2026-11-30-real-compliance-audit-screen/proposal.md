# Proposal: Real compliance audit log screen

## What

Make `apps/backoffice`'s Audit log screen (`/compliance/audit`, the
compliance role's default landing) read real audit-log entries from
`apps/api`'s already-existing `GET /audit-log` endpoint, instead of the
simulated in-memory `@/mock` store's `s.audit` array.

## Why

A whole-app live simulation of Flow 1 and Flow 2 found that CMP-1 ("Keep a
tamper-evident audit log of everything") is marked done in the Lending
Tracker, but the actual screen compliance lands on shows fabricated data.
The real backend is already fully built and genuinely in use: every real
action this session's other work added (government-ID reveal, booking
submit/check, self-approval/self-check blocks, branch-assisted submission,
permission refusals, signature-request resend) already writes a real row to
`audit_log`, and `GET /audit-log` already serves it back, compliance-only,
tenant-scoped. The gap is purely that this one frontend screen was never
converted - the same "simulated screen still reachable where a real one
should be" pattern this session has already closed for queues, approvals,
booking and signing.

## Scope

In scope: `apps/backoffice/src/app/(console)/compliance/audit/page.tsx`,
a new real action (`apps/backoffice/src/mock/actions/audit-log.ts`), and a
new `auditLogListItemSchema`/`auditLogListResponseSchema` in
`packages/contracts`.

Out of scope: adding new filter/pagination query parameters to the real
`GET /audit-log` endpoint (filtering stays client-side over the one fetched
list, same convention `compliance/consent/page.tsx` already uses despite
its own endpoint accepting server-side filters); any change to what gets
written to the audit log (purely a read-side screen conversion); the
simulated store's own `s.audit` array, which other still-simulated screens
(AML, sign-in flow) continue to write to for their own bookkeeping,
unaffected by this change.

## Non-goals

No new route is added - `/compliance/audit` is already the only
compliance-audit screen (no competing simulated+real pair to manage, unlike
`/queues` vs `/live-applications`), so this converts it in place rather than
adding a parallel `/live-audit` route.
