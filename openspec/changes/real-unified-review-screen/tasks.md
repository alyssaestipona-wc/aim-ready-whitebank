# Tasks

## 1. Real detail screen wiring

- [ ] 1.1 Add a new `revealGovernmentId(id)` client function (same module/pattern as the existing `getApplication`/`pickApplication` etc. real-data client functions) calling `GET /applications/:id/government-id`, parsing the response against `governmentIdResponseSchema`
- [ ] 1.2 Add a "Bureau & relationship" section to the real detail screen, rendering `data.borrowerProfile`'s 7 fields; verify a component test covers rendering
- [ ] 1.3 Render the government ID masked with a "Reveal" button; clicking it calls `revealGovernmentId(id)` and swaps in the real value for the current render only; verify a component test covers the masked default state, the reveal action, and that a failed reveal call shows an inline error without crashing the page
- [ ] 1.4 Verify the full `apps/backoffice` test suite passes and `openspec validate --specs` passes

## Workflow follow-up

- Run spec-review against this change's deltas.
- Manually walk every new Scenario by hand.
- Run code-review in a fresh, independent session.
- Open a PR (do not self-merge) and archive the change once merged.
- Update the Lending Tracker (WF-4 → done; Epic 2 core-complete).
