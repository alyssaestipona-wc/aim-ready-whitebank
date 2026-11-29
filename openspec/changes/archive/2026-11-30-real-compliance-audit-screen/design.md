# Design

## Problem

`apps/backoffice/src/app/(console)/compliance/audit/page.tsx` imports
`type { AuditEntry } from "@/mock"` and reads `ctx.s.audit` - the simulated
console's own in-memory fixture array. `apps/api/src/audit-log` already
exposes a real, tenant-scoped, compliance-only `GET /audit-log` endpoint
(`AuditLogService.list()`), genuinely populated by real actions throughout
the app (confirmed live: `government_id_revealed`, `booking_submitted`,
`booking_checked` rows already exist from real test traffic). Nothing was
ever wired between them.

## Approach

- New `auditLogListItemSchema`/`auditLogListResponseSchema` in
  `packages/contracts`, matching `AuditLogListItem`'s real shape
  (`id`, `action`, `actorId`, `actorEmail`, `actorRole`, `reason`, `detail`,
  `createdAt`). `detail` stays `z.record(z.string(), z.unknown())` -
  deliberately free-form, since every call site writes its own shape there
  (`{applicationId}`, `{loanNo, applicationId}`,
  `{method, path, requiredRoles}` for a permission refusal) and this schema
  only validates the row's envelope, not any one action's own payload.
  `reason` is `z.string()`, not `.min(1)`: `AuditLogEntity.reason` is a
  plain, unconstrained column - every current call site happens to pass a
  real reason code, but nothing backend-side guarantees that, so the schema
  shouldn't claim a stricter invariant than the entity itself enforces.
- New `apps/backoffice/src/mock/actions/audit-log.ts`'s `getAuditLog()`,
  following the exact same same-origin-proxy pattern as every other real
  action this session added (`getApprovalAuthority()` in `tenant-config.ts`
  is the closest, smallest template: no params, no server-side filters,
  `fetch("/api/proxy/audit-log")`, 401 -> session-ended, non-ok -> generic
  unavailable, zod-parse the body).
- Rewired `compliance/audit/page.tsx` to fetch via `getAuditLog()` in a
  `useEffect` (stale-response-guarded via a request-id ref, same pattern as
  `compliance/consent/page.tsx`), replacing `ctx.s.audit`/`useConsole()`
  entirely - this screen no longer needs the simulated console context at
  all.
- Filters are client-side over the one fetched list (role, action),
  derived from whatever's actually present in the data
  (`[...new Set(entries.map(...))]`), not a fixed category taxonomy - the
  old simulated page's `KIND` regex-based categories (`decision`,
  `approval`, `booking`, `config`, `access`) don't map cleanly onto the
  real action-string vocabulary (`government_id_revealed`,
  `booking_submitted`, `permission_denied`, etc.), and inventing a
  translation layer between them would be fabricating categorization the
  real data doesn't actually carry. A small `ACTION_LABEL` map humanizes
  the ~10 real action strings this codebase currently produces, with a
  generic underscore-to-title-case fallback so a future, unmapped action
  still renders a readable (if unstyled) label instead of breaking.
- Row activation links to `/live-applications/:id` when the entry's
  `detail.applicationId` is present (most action types carry one),
  matching `compliance/consent/page.tsx`'s own `onRowActivate` convention -
  not a hardcoded link for every row, since e.g. `permission_denied`
  entries carry `{method, path, requiredRoles}`, no case to link to.

## Reconciling "a person's name" with real data

`staff-console`'s existing "Compliance views" requirement described the
audit log as "searched for a person's name" - the real `AuditLogEntity` has
no display-name field, only `actorEmail`. The spec delta modifies that
scenario to say "a person's email", matching what the real data actually
carries, rather than silently diverging from an unmodified requirement.

## Why no new route

Unlike `/queues` vs `/live-applications` or `/booking` vs `/live-booking`,
there is no competing simulated+real pair to manage here - `/compliance/audit`
is already the only audit-log screen in the console, so this change
converts its data source in place rather than adding a parallel `/live-`
route and retiring the old one later.
