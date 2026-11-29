# Design

## Data model

- `UserEntity.branch: string | null` - the physical branch a `branch`-role
  staff account belongs to. `null` for every other role.
- `ApplicationEntity.branch: string | null` - the branch a branch-assisted
  application (INT-2) was captured at, copied from the submitting
  officer's own `UserEntity.branch` at submission time. `null` for every
  digital-channel application, permanently - not a placeholder.

Both columns are added nullable and stay nullable forever - unlike
`AddConsentChannel`'s NOT NULL conversion, `NULL` here is a legitimate,
permanent state for most rows (every digital application, every
non-branch staff account), not a value every row is expected to
eventually have.

## Migration Plan

`AddBranchAssociation` (`1795853900000`):
1. `ALTER TABLE users ADD "branch" character varying` (nullable, no
   default).
2. `ALTER TABLE applications ADD "branch" character varying` (nullable,
   no default).
3. Backfill the one seeded `branch`-role account
   (`branchofficer@kalinawbank.ph`) to `'Makati Ayala'`, lifted from its
   own existing display text (`apps/backoffice/src/mock/constants.ts`'s
   `unit: "Makati Ayala branch"`) - the same "lift the real value from
   what already describes it" rule the rest of this codebase's seed data
   already follows.
4. No backfill for existing `applications` rows. Unlike consent's
   channel (where every historical row genuinely needed *some* value to
   satisfy a NOT NULL column), a historical application's branch was
   simply never tracked - `NULL` already means exactly "not tied to a
   branch," so defaulting every existing row to a specific branch name
   would be a fabricated claim, not a best-effort default. The column
   stays nullable, so this is not a correctness gap.

## How `ApplicationEntity.branch` gets set

- `submitApplication()` (shared by the digital channel and
  `createBranchAssisted()`) takes a new optional `branch: string | null`
  parameter, defaulting to `null`.
- The digital channel's own call site (`create()`) passes nothing extra -
  every digital application gets `branch: null`, as it always should.
- `createBranchAssisted()` looks up the submitting officer's own
  `UserEntity.branch` (by `officer.sub`) and passes it through. This is
  the one real, correct source for "which branch this application came
  from" - there is no separate branch-selection UI or input to trust
  instead, and none is needed since the officer's own account already
  carries it.

## How the `branch` role's queries get scoped

`findAllForTenant()` and `queueCounts()` both take `user: SessionUser`,
which already carries `role`. A new private `callerBranch(user)` helper
looks up the caller's own `UserEntity.branch` - but only when
`user.role === 'branch'`, so no other role ever pays for this extra
query. Every `branch`-role query (`mine`/`team`/`unassigned` in
`findAllForTenant()`; `mine`/`unassigned`/`team` counts in
`queueCounts()`) is additionally filtered to
`application.branch = <caller's own branch>`.

**Fails closed, not open, when the caller's own branch is unset.** A
`branch`-role account with no branch of its own recorded is a real,
near-term-reachable state - there is no admin UI yet to assign one (see
Non-goals), so any `branch`-role account added before that UI exists
would start out this way. Matching `application.branch IS NULL` in that
case would show every digital-channel application in the tenant (plus
any other misconfigured branch account's rows) - broader exposure than
intended, the opposite of what scoping is for. Both methods check for
this explicitly and return an empty result (`[]` /
all-zero `QueueCounts`) rather than falling through to a query.
`queueCounts()`'s `bankWideOpen` tile is deliberately left unscoped for a
correctly-configured caller - see the Non-goals section of proposal.md -
but is also zeroed out in the fail-closed case, for a single consistent
"something's wrong with this account" signal rather than a partially-
populated dashboard.

## Real bug found and fixed during independent review

`applications.controller.ts`'s `list()` and `queueCounts()` routes built
the `SessionUser` passed into `ApplicationsService` as
`{ sub: user.sub, tenantId: user.tenantId }` - omitting `role`. Since
`callerBranch()`/the fail-closed guard both key off `user.role ===
'branch'`, this meant the entire feature - the branch scoping and its
fail-closed guard alike - silently never activated through the real
`GET /applications`/`GET /applications/queue-counts` routes, even though
every service-level integration test (which constructs `SessionUser` by
hand, `role` included) passed. `createBranchAssisted()`'s own controller
call site already did this correctly (`role: user.role`); the two read
routes now mirror it. A new end-to-end test
(`applications.branch-scoping.e2e.spec.ts`) exercises the real HTTP
route with a real session token, which is what caught this in the first
place - the service-level tests alone could not.

## Non-goals (see proposal.md for the full list)

- Branch-tied drafts: no real mechanism exists to produce one today
  (`saveDraft()`/`getDraft()` are purely borrower-keyed;
  `createBranchAssisted()` never goes through a draft step). Not
  invented here.
- A multi-branch admin UI. One seeded branch, backfilled directly in the
  migration. See the `branch`-modeling note below - this is the gap that
  motivates it.

## Modeling note (ADR-worthy, not yet an ADR)

`branch` is modeled as a bare nullable `varchar` on both tables - no
`branches` table, no foreign key, every value a string literal (today,
exactly one: `'Makati Ayala'`, set once in the migration). This is a
deliberate "good enough for now" shortcut, same category as this
codebase's other such calls (see ADR-0007, ADR-0010): correct for a
single real branch, trivially wrong at scale (a typo in a second
branch's name silently creates a second, unrelated bucket; nothing
validates a `branch` value against a real list). Promoting this to a
real `branches` table with a foreign key is the natural next step once
more than one real branch, or an admin UI to manage them, exists - not
done here, since nothing in this build needs it yet.

## `officer`-role branch-assisted submissions

`createBranchAssisted()`'s route (`@Roles('branch', 'officer')`) also
lets an `officer`-role account submit a branch-assisted application, not
only `branch`-role accounts. The branch lookup is keyed off whichever
account submitted it (`UserEntity.branch`, any role), not hardcoded to
`role === 'branch'` - so this already generalizes correctly if an
`officer` account is ever given a `branch` value. Today, no seed data
does this (only the one `branch`-role account has a `branch` set), so an
officer's own branch-assisted submission gets `branch: null` in
practice - indistinguishable from a digital-channel application, and
invisible to any `branch`-role account's own scoped queue. This is a
seed-data completeness gap, not a code limitation, and is left as-is:
assigning officers to branches (if ever wanted) is part of the same
future multi-branch admin UI named above, not a separate mechanism.
