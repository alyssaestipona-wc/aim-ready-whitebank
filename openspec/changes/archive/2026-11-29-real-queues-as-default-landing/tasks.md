# Tasks

- [x] `apps/api`: add `'team'` to `QueueFilter` and `TEAM_QUEUE_STAGES` constant (`dto/list-applications.dto.ts`).
- [x] `apps/api`: scope `findAllForTenant()`'s `team` queue to `TEAM_QUEUE_STAGES`, with the same stage-filter validation pattern `unassigned` already uses.
- [x] `apps/api`: add `applicantName` (batch-resolved) and `referralReason` (`decision.trigger`) to `StaffApplicationListItem` and `findAllForTenant()`'s mapping.
- [x] `apps/api`: add `queueCounts()` service method and `GET /applications/queue-counts` route.
- [x] `packages/contracts`: add `applicantName`/`referralReason` to `staffApplicationListItemSchema`; add `queueCountsSchema`/`QueueCounts`.
- [x] `apps/backoffice`: `LANDING.branch`/`LANDING.officer` → `"live-apps"`; remove the `"queues"` `RouteKey`/nav entry/icon-map entry; rename `live-apps`'s label to "Work queues".
- [x] `apps/backoffice`: delete `app/(console)/queues/page.tsx`.
- [x] `apps/backoffice`: `/live-applications/page.tsx` - fix the `team` tab's filter, add KPI tiles (`getQueueCounts()`), add Applicant/Top reason columns, update header copy.
- [x] `apps/backoffice`: `mock/actions/applications.ts` - widen `listApplications()`'s `queue` param to include `"team"`; add `getQueueCounts()`.
- [x] Update every test referencing the retired `/queues` path or the old `StaffApplicationListItem` shape (`sign-in.test.tsx`, `notifications.test.tsx`, `proxy.test.ts`, `shell.test.tsx`, `not-found.test.tsx`, `denied.test.tsx`, `work-screens.test.tsx`, `live-sla.test.tsx`, `live-booking.test.tsx`, `live-applications.test.tsx`); add new tests for the team-queue scoping, applicant/reason columns, and KPI tiles (both apps).
- [x] `apps/api`: add integration tests for the `team` queue filter, applicant-name/referral-reason resolution, and `queueCounts()`.
- [x] Run `apps/api`, `apps/backoffice` full test suites and the `backoffice`/`api`/`contracts` lint+typecheck+build pipeline; confirm green.
