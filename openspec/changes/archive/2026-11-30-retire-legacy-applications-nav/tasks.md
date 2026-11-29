# Tasks

- [x] Add a real stage tracker to `/live-applications/[id]`, adapted to the real stage set.
- [x] Add a real "Decision record" immutable-snapshot dialog to `/live-applications/[id]`, using `data.decision`'s already-returned `bands`/`inputs`.
- [x] Delete the simulated "All applications" list page and its `NewAppButton`.
- [x] Remove the "apps"/"new-app" nav entries from `access.ts`; keep the `/applications/[id]`/`/applications/new` route files alive (real dependents: `intake`, `compliance/aml`, `actions-card.tsx`).
- [x] Fix the breadcrumb Links in the simulated case-detail and assisted-application pages that pointed at the now-deleted list page.
- [x] Fix `console-shell.tsx`'s `DETAIL_PARENT`/crumbs logic for the "case" route now that it has no single nav parent.
- [x] Fix `nav-icons.tsx`'s now-dangling `apps`/`new-app` icon map entries.
- [x] Add explicit `new-app` route handling (`matchRoute`/`allowed`) ahead of the greedy `caseMatch` regex, closing the access-control gap this surfaced.
- [x] Update `work-screens.test.tsx` (remove the "applications list" describe block and its now-unused `rows()` helper), `live-applications.test.tsx` (add `inputs` to the shared `DETAIL.decision` fixture), and `proxy.test.ts` (replace the now-retired `/applications` forbidden-path test case with a still-real one).
- [x] Run `apps/backoffice`'s full test suite; confirm green.
