# Tasks

## 1. packages/core and packages/contracts

- [x] 1.1 Add `simulateNewBorrowerProfile()`/`NewBorrowerProfile` to `packages/core`, clearly labeled as a simulated eKYC/bureau/AML stand-in.
- [x] 1.2 Add `registerRequestSchema`/`registerResponseSchema` to `packages/contracts`, reusing `loginSessionResultSchema`/`loginErrorResultSchema`.

## 2. apps/api: real registration endpoint

- [x] 2.1 Add `RegisterDto` (email, password min 8, name, age 18-100).
- [x] 2.2 Add `AuthService.register()`: one transaction creating `UserEntity` + `BorrowerProfileEntity`, `age` self-reported, the rest from `simulateNewBorrowerProfile()`, `yearsAsCustomer: 0`. Pre-check + unique-violation backstop, both returning the same generic refusal. Issues a session on success.
- [x] 2.3 Add `POST /auth/register` to `AuthController`, `@Public()` + throttled like `login`/`verify-code`.
- [x] 2.4 Register `BorrowerProfileEntity` in `AuthModule`'s `TypeOrmModule.forFeature`.
- [x] 2.5 Jest integration tests: happy path (account + profile created, session issued, password round-trips through a real login), duplicate email (generic refusal, nothing created), email case-normalization, store-unreachable.

## 3. apps/web: real sign-up screen

- [x] 3.1 Add `apps/web/src/lib/auth.ts` with `register()`, matching the `Result<T>` shape and real-fetch pattern every other real action module in this app already uses.
- [x] 3.2 Add `apps/web/src/app/sign-up/page.tsx`: real form (name/email/password/age), client-side validation, real submit, lands on `/my-applications` on success.
- [x] 3.3 Add `/sign-up` to `proxy.ts`'s public paths; link to it from `/sign-in`.
- [x] 3.4 Fix `PortalShell`'s redirect-to-sign-in effect to also check `hasSessionCookie()`, so a real-but-not-simulated session isn't bounced away from a real screen. Also show a standalone Sign out control for that case, so it's never left without a way to sign out.
- [x] 3.5 Vitest coverage: successful sign-up and redirect, duplicate-email refusal shown inline, client-side validation blocks submission, service-unavailable error shown.

## 4. Cleanup and verification

- [x] 4.1 `npx eslint --fix` on apps/api, apps/web, packages/core, packages/contracts; `npx tsc --noEmit` on each.
- [x] 4.2 Full suites: `apps/api` (`DB_NAME=aimready_test pnpm run test`), `apps/web` (`npx vitest run`) - both fully green, no regressions.

## Workflow follow-up

- Run `openspec validate borrower-registration --strict`.
- Run spec-review, then code-review (fresh session), fixing findings until each reports clean.
- Archive the change, syncing `api-auth` and `borrower-portal` into `openspec/specs/`.
- Branch, commit, push, open a PR with a test-plan body, watch CI, merge once green.
- No Lending Tracker entry: this doesn't map to an existing backlog story id - it's the foundational primitive INT-2 (still `not_started`) will need, not a story the backlog named on its own.
