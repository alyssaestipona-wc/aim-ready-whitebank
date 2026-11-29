# Proposal: scope the branch role's real queue to their own branch

## What

Add a real `branch` association to `UserEntity` (a `branch`-role staff
account's own branch) and `ApplicationEntity` (the branch a
branch-assisted application was captured at), and scope `findAllForTenant()`
and `queueCounts()` by it for the `branch` role only. Every other role's
queue behavior is unchanged.

## Why

WF-1 ("See only the work that's mine") was made real in `apps/backoffice`
(PR #51: `/live-applications` is now the `branch`/`officer` landing). An
independent review of that PR found it genuinely incomplete for the
`branch` role specifically: `ApplicationEntity` had no branch association
anywhere, so a branch officer's "My queue" tab was structurally always
empty (nothing ever sets `assigneeId` to a branch user - only `officer`
picks cases), and "Team"/"Unassigned" showed the whole tenant instead of
their own branch. The retired simulated `/queues` screen's own copy for
this role was "Applications from Makati Ayala branch, including drafts
that still need documents" - a real capability that was never carried
over. The user confirmed: build this for real now, don't leave it as a
disclosed non-goal.

## Scope

In scope: a nullable `branch` column on `users` and `applications`,
threading the submitting branch officer's own branch through
`createBranchAssisted()` into the application it creates, and scoping
`branch`-role reads (`findAllForTenant()`, `queueCounts()`) to it.

This build only has one real seeded branch ("Makati Ayala") and one real
seeded branch officer - this is a single-branch-office real slice the
schema can extend later (more branches, a real admin UI to assign staff
to branches), not a full multi-branch administration feature.

## Non-goals

- **Drafts**: WF-1's AC mentions a branch officer seeing their own
  branch's drafts. There is no real draft-save mechanism tied to a
  branch officer at all today - `saveDraft()`/`getDraft()` are keyed
  purely by the calling borrower's own id (the digital self-service
  flow), and `createBranchAssisted()` goes straight to submission, never
  through a draft step. Inventing a branch-tied draft mechanism just to
  satisfy this one AC clause would be fabricated functionality with no
  real user behind it. This stays an explicit non-goal, same framing as
  PLT-1 - not silently dropped.
- **Multi-branch admin UI**: assigning staff to branches, managing a
  branch list, or any admin-console screen for this is out of scope.
  The one seeded branch officer's branch is set directly in the
  migration (see design.md).
- **Bank-wide tile scoping**: `queueCounts()`'s `bankWideOpen` tile stays
  tenant-wide, deliberately never scoped to the caller's own branch - a
  branch officer comparing their own queue against the whole tenant's
  open-case volume is the tile's actual purpose.
