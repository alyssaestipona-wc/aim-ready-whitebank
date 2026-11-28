# Tasks

## 1. apps/backoffice: the real SLA-watch screen

- [x] 1.1 Add `apps/backoffice/src/app/(console)/live-sla/page.tsx`: real, non-simulated, fetches `listApplications({})` (no filter - full tenant list) on mount, filters out `Declined`/`Disbursed`/`Withdrawn` client-side, sorts by `slaHoursLeft` ascending (`null` last), renders Breached/Due-within-2-hours/On-track KPI tiles via `Kpi`/`KpiGrid` and the list via `ListView` (columns: id, product, amount, tenor, stage, grade, SLA - matching `/live-applications`'s own column set, reusing its `SlaCell` presentation). Distinct route from both the simulated `/sla` and the real `/live-applications`.
- [x] 1.2 Add a `live-sla` entry to `apps/backoffice/src/lib/access.ts`'s `RouteKey`/`NAV`/icon map, same roles as the simulated `sla` item (`branch`, `officer`, `approver`, `ops`, `compliance`).
- [x] 1.3 Vitest coverage: renders real open applications soonest-due first, excluding `Declined`/`Disbursed`/`Withdrawn`; KPI tiles show real breached/at-risk/on-track counts; a store-unreachable response shows a distinct error; a non-listed role does not see the nav link (reuse the existing generic `navFor()`-driven shell test - no new test needed there, just confirm it still passes) and a direct request for the route is refused for a role not in the allowed list (new `proxy.test.ts` row).

## 2. Cleanup and verification

- [x] 2.1 `npx eslint --fix` on apps/backoffice; `npx tsc --noEmit` on apps/backoffice.
- [x] 2.2 Full monorepo `turbo run typecheck lint build test`, confirming all green, including an isolated `turbo run test --filter=backoffice --force` rerun.

## Workflow follow-up

- Run `openspec validate real-sla-watch --strict`.
- Run spec-review, then code-review (fresh session), fixing findings until each reports clean.
- Archive the change, syncing `staff-console` into `openspec/specs/`.
- Branch, commit, push, open a PR with a test-plan body, watch CI, merge once green.
- Update the Lending Tracker: mark WF-2 `done` only if everything in this slice plus the already-shipped `slaHoursLeft` plumbing covers WF-2's full AC - otherwise leave it `in_progress` with a note (escalation/config non-goals already documented) and mark WF-5 `done` (stale-tracker fix, no code involved).
