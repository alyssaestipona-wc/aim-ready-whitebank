# Design

## Context

See proposal.md - Why. `apps/api/src/auth/auth.service.ts`'s `login()` already verifies a `bcryptjs` hash and issues a one-step session for `appScope: 'borrower'`; `UserEntity` already has a unique `(tenantId, email)` index. `BorrowerProfileEntity`'s fields (`age`, `bureau`, `yearsAsCustomer`, `stable`, `sanctions`, `defaulted`) are decisioning-pipeline inputs currently populated only by the one-time seed script (`apps/api/src/database/seed.ts`).

## Goals / Non-Goals

**Goals:**
- A real, minimal registration primitive for the digital channel, reusing `login()`'s existing hashing/session-issuing conventions exactly rather than inventing new ones.
- Honest separation of self-reported input (`age`) from bureau/eKYC-derived input (everything else), via a new, clearly-labeled simulated adapter - never asking a user to self-report their own bureau file quality or sanctions-screening result.

**Non-Goals:**
- Staff-initiated ("on behalf of a customer") registration - this is the digital self-service channel only. INT-2 (branch-assisted intake) is separate future work that can reuse this primitive.
- Real KYC/AML/bureau provider integration - simulated only, named plainly in code and in `packages/core`'s own doc comment.
- Email verification/confirmation and password reset - not needed for this slice.
- Extending the simulated `BORROWERS` dict (`apps/web/src/mock/config.ts`) to recognize newly-registered borrowers - a newly-registered borrower's real session works with every real screen (`/my-applications`) but not the existing simulated post-apply screens (home/loan/offer/inbox), which are keyed to the two seeded fixtures only. This is a known, named limitation, not a gap this change tries to close.

## Decisions

**`age` is the only self-reported decisioning input.** Every other `BorrowerProfileEntity` field is the output of a bureau/eKYC/AML check in any real system - not something a sign-up form should ask for. `simulateNewBorrowerProfile()` (`packages/core`) returns realistic values for a brand-new registrant: `bureau: "Thin file"` (not "Full file", which implies a history this person cannot yet have), `stable: true`, `sanctions: false`, `defaulted: false` - the same "optimistic absent evidence" default this codebase's other simulated adapters already use. `yearsAsCustomer: 0` is not simulated at all - it's simply true for a brand-new registrant.

**One transaction for both writes.** `register()` creates the `UserEntity` and `BorrowerProfileEntity` rows inside one `dataSource.transaction()`, per AGENTS.md's "more than one write needs a transaction" rule - both succeed or both fail, never a user with no profile.

**Uniqueness enforced at the database, not just a pre-check.** The existing unique index on `(tenantId, email)` is the real guard; a `findOne` pre-check gives a fast path, and a caught `23505` unique-violation (the same `QueryFailedError` pattern `applications.service.ts` already uses) is the race-safe backstop. Both paths return the same generic `"That email can't be used. Try a different one."` message - it doesn't confirm an account exists for that email, matching `login()`'s own anti-enumeration spirit, while still being an actionable message (not a cryptic one).

**No new route guard needed.** `register()` is `@Public()` and `@Throttle`d exactly like `login`/`verify-code` - same credential-endpoint abuse-prevention convention, not a new one.

**`apps/web`'s `PortalShell` redirect fix.** Before this change, every real session was always also a mock-`BORROWERS`-dict entry, because the only way to get one was `signIn()`'s own lookup against that dict. A newly-registered borrower breaks that invariant: `PortalShell`'s own redirect-to-sign-in effect checked only the mock `borrower` state, which would bounce a real-but-not-simulated session back to `/sign-in` from every real screen, including `/my-applications`. Fixed by also checking `hasSessionCookie()` (already defined in that file) before redirecting - a real session cookie is now sufficient to stay on a real screen, independent of the mock layer.

## Risks / Trade-offs

**[Risk]** A newly-registered borrower cannot use the simulated home/loan/offer/inbox screens at all (per the named non-goal above) - a confusing gap if they try. **Mitigation**: registration lands them on the real `/my-applications` screen, not `/` (home), so they never land somewhere broken; the simulated screens stay reachable only via the two fixture accounts, unchanged from today.

**[Risk]** `PortalShell`'s header chrome (inbox icon, profile menu with name/email/Account/Sign out) is keyed entirely to the simulated `BORROWERS` dict, so a real-but-not-simulated session originally rendered no header controls at all - including no way to sign out - on every real screen. **Mitigation**: `PortalShell` now also shows a standalone Sign out control whenever a real session has no simulated borrower record, so signing out is always reachable; the fuller profile menu, inbox icon and Account page remain simulated-borrower-only, per the non-goal above.
