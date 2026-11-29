# Proposal

## Why

CMP-2 ("See every consent in one place") is a core (non-stretch, non-defer) MVP
story. The real consent data has existed since INT-4 — `ConsentEntity`
(kind, terms version, captured-at) persisted per application — but no
tenant-wide, compliance-scoped read exists, and the only screen for it
(`apps/backoffice/src/app/(console)/compliance/consent/page.tsx`) is still
100% simulated, reading the mock store. This change makes that screen real.

## What Changes

- New `GET /applications/consent-records` (`@Roles('compliance')`),
  tenant-wide, newest-first, joining each `ConsentEntity` row to its
  application (id, product) and borrower (id, email), filterable by consent
  kind and searchable by borrower email or application id.
- The existing `apps/backoffice` Consent records screen (already real-shaped
  UI, currently simulated) now reads from this endpoint instead of the mock
  store.
- No change to consent capture itself (INT-4, already real and unchanged).

**Non-goals (explicit):**
- Per-consent channel tracking — no "channel" concept exists anywhere in the
  real codebase; INT-4's own real requirement already scoped consent capture
  without it, and this change does not add it retroactively.
- Consent revocation — no revocation concept exists anywhere in the real
  codebase; out of scope.
- Pagination — `staff-console`'s existing "Compliance views" requirement
  (describing the simulated console) states results "SHALL be filterable
  and paginated." No real pagination mechanism exists anywhere in this
  codebase today: every real tenant-wide list built so far (the real audit
  log's `list()`, the real segregation-of-duties screen) returns its full
  tenant scope unpaginated, same as this change. This is a known,
  pre-existing gap in that baseline requirement across every real
  "Compliance views" sub-screen shipped so far, not something unique to
  consent records — fixing it for every one of those screens at once (a
  real, shared pagination primitive) is a separate, future change, not
  silently invented here as a one-off for this screen alone.

**Note on borrower identity in this response:** this is a compliance-only
screen whose entire purpose is auditing consent against a specific borrower's
identity, searchable by email. That is different from an audit-log *detail*
blob (which must stay id-only, per this session's own INT-2/PR#27 lesson) —
here, showing the borrower's email/id to the compliance role on their own
dedicated, role-gated screen is the feature, not a leak. This is a real
architectural distinction (compliance-facing identity lookup vs. an
operational audit-log detail blob), worth recording as an ADR in
`docs/adr/` during implementation, rather than left implicit in this diff.

## Capabilities

### Modified Capabilities
- `application-intake`: adds the tenant-wide, compliance-only consent-records
  read (consent capture itself, INT-4, is unchanged).
- `staff-console`: the existing simulated Consent records screen becomes real.

## Impact

- `apps/api/src/applications/applications.service.ts`/`applications.controller.ts`:
  new read method and route.
- `packages/contracts`: new response schema for a consent-record row.
- `apps/backoffice/src/app/(console)/compliance/consent/page.tsx`: data
  source changed from the mock store to the new real endpoint.
- RBAC: compliance role only, no change to any other role's visibility.
- No credit policy, decision-band, document, or workflow configuration
  touched.
- No core-banking read/write touched.
