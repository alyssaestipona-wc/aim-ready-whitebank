# Tasks

- [x] `apps/api/src/auth/auth.service.ts`: collapse `login()`'s borrower/staff-admin branches into one; remove `verifyCode()`.
- [x] `apps/api/src/auth/auth.controller.ts`: remove the `/auth/verify-code` route.
- [x] `apps/api/src/auth/auth.module.ts`: remove `PendingLoginStore` provider.
- [x] Delete `apps/api/src/auth/pending-login.store.ts`, `pending-login.store.spec.ts`, `apps/api/src/auth/dto/verify-code.dto.ts`.
- [x] `apps/api/src/auth/token.service.ts`: remove `signPending`/`verifyPending`, the pending TTL constant, and the session/pending type union.
- [x] `apps/api/src/auth/token.service.spec.ts` and `auth.service.integration.spec.ts`: remove/update tests for the removed code step.
- [x] `packages/contracts/src/index.ts`: remove `pendingTokenPayloadSchema`, `loginCodeRequiredResultSchema`, `verifyCodeRequestSchema`, `verifyCodeResponseSchema` and their types; simplify `loginResponseSchema` to a 2-member discriminated union.
- [x] `apps/backoffice`: rewrite `api/auth/login/route.ts` to set the HttpOnly cookie directly; delete `api/auth/verify-code/route.ts`; collapse `mock/actions/session.ts`'s `checkCredentials()`/`verifyCode()` into `signIn()`; collapse `sign-in-form.tsx` to one step; update `api-auth-routes.test.ts`, `sign-in.test.tsx`, `vitest.setup.ts`'s fake auth stub.
- [x] `apps/admin`: add a new `api/auth/login/route.ts` that calls apps/api directly and sets the HttpOnly cookie (step 1 previously had no local route); delete `api/auth/verify-code/route.ts`; collapse `mock/actions/session.ts`'s `checkCredentials()`/`verifyCode()` into `signIn()`; collapse `sign-in-form.tsx` to one step; update `api-auth-routes.test.ts`, `sign-in.test.tsx`, `vitest.setup.ts`'s fake auth stub.
- [x] Update stale doc-comment references to the deleted `verify-code` route/`PendingLoginStore` across both apps and `apps/api/src/applications/document-signing.service.ts`/`document-storage.service.ts`.
- [x] Confirm (grep) no dead references to the removed mechanism remain anywhere in the repo.
- [x] Run every affected test suite (`apps/api`, `apps/backoffice`, `apps/admin`, `packages/contracts`) and confirm green.
