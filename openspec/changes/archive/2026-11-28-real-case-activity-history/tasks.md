# Tasks

## 1. apps/api: synthesize the activity history

- [x] 1.1 Add `ActivityEvent` type and a pure synthesis function (e.g. `activityHistory(application, consents)`) in `apps/api/src/applications/applications.service.ts`, implementing the 6-event derivation from design.md (submission, consents, pick, recommendation, decision, currently-active info-request), newest first.
- [x] 1.2 Wire it into `findOneForTenant()`'s returned `StaffApplicationDetail`, reusing the `application`/`consentRows` already fetched there - no new query. Jest unit/integration tests: full history for a submitted→picked→recommended→decided (approve) application; decline labelled correctly; an application with no pick/recommendation/decision yet shows only submission+consents; a currently-`Info requested` application includes that entry; a `returnToOfficer()`'d-then-re-recommended application shows only the latest recommendation, not the superseded one (confirms the named limitation is real, not accidental); newest-first ordering.

## 2. packages/contracts

- [x] 2.1 Add `activityEventSchema`/`ActivityEvent` and extend `staffApplicationDetailSchema` with `history: activityEventSchema[]`.

## 3. apps/backoffice: show it on the real detail screen

- [x] 3.1 Add an activity-history section to `apps/backoffice/src/app/(console)/live-applications/[id]/page.tsx`, newest-first, each row showing what/who/when, with a brief note that it reflects current state, not a full action log (per design.md's risk mitigation).
- [x] 3.2 Vitest coverage: renders the history events from a real detail response, newest-first; shows the "not a full action log" note; renders sensibly when `history` is a short list (just submission+consents).

## 4. Cleanup and verification

- [x] 4.1 `npx eslint --fix` on apps/api, apps/backoffice; `npx tsc --noEmit` on apps/api, apps/backoffice, packages/contracts.
- [x] 4.2 Full monorepo `turbo run typecheck lint build test` (`DB_NAME=aimready_test` for apps/api's test step; no migration needed - no new columns), confirming all green, including isolated `--filter=api --force` / `--filter=backoffice --force` reruns.

## Workflow follow-up

- Run `openspec validate real-case-activity-history --strict`.
- Run spec-review, then code-review, fixing findings until each reports clean.
- Archive the change, syncing `application-intake` and `staff-console` into `openspec/specs/`.
- Branch, commit, push, open a PR with a test-plan body, watch CI, merge once green.
- Update the Lending Tracker: leave WF-4 `in_progress` (bureau data and government-ID masking/reveal remain genuinely open, non-goaled), note in the PR description exactly what narrowed.
