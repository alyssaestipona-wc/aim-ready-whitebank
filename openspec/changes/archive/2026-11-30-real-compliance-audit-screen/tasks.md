# Tasks

- [x] Add `auditLogListItemSchema`/`auditLogListResponseSchema` to `packages/contracts`.
- [x] Add `apps/backoffice/src/mock/actions/audit-log.ts`'s `getAuditLog()`, same same-origin-proxy pattern as every other real action.
- [x] Rewire `apps/backoffice/src/app/(console)/compliance/audit/page.tsx` to fetch real data instead of `@/mock`'s `s.audit`.
- [x] Humanize the real action-string vocabulary for display, with a safe fallback for unmapped actions.
- [x] Link an entry to its real case detail screen when `detail.applicationId` is present.
- [x] Update `apps/backoffice/src/__tests__/admin-compliance.test.tsx`'s audit-log tests for the real data source.
- [x] Run `apps/backoffice`'s full test suite; confirm green aside from the known pre-existing unrelated flaky test.
