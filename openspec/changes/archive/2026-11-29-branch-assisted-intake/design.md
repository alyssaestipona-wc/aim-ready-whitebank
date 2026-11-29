# Design

## Context

See proposal.md - Why. `2026-11-29-borrower-registration` already built the real identity-provisioning primitive (`AuthService.register()`): one transaction creating a `UserEntity` + `BorrowerProfileEntity`, `age` self-reported, every other decisioning field from `simulateNewBorrowerProfile()`. `ApplicationsService.create()` already runs the real validation/decision/transaction pipeline for the digital borrower channel. INT-2 needs a staff-initiated variant of both: an officer, not the customer, is the authenticated caller, and the customer may be brand-new or returning.

## Goals / Non-Goals

**Goals:**
- Reuse the real decision pipeline and the real provisioning shape exactly - no parallel/forked implementation of either, so the two channels can never silently drift apart.
- A branch-provisioned customer's account is real and usable later (once they set a password through a future flow), not a throwaway or fake record.
- Every staff-initiated provisioning-and-submission action is audit-logged against the acting officer, regardless of outcome.

**Non-Goals:**
- Customer-reference lookup/prefill from core banking - this round only ever provisions brand-new or matches by exact email, nothing fancier (no CIF search, no partial match).
- OCR document capture and income-mismatch flagging - both are the existing simulated prototype screen's own scope (`/applications/new`, unaffected by this change), not reimplemented for the real channel this round.
- A "claim your account" flow letting a branch-provisioned customer set their own password later - named as a real, visible gap (see Risks below), not silently left unaddressed.
- INT-3 (bulk/email intake) - entirely separate future work.

## Decisions

**Shared submission logic via `submitApplication()`, not duplicated validation.** `ApplicationsService.create()`'s entire body (consent/product/tenor validation, decision pipeline, transaction) is extracted into a private `submitApplication(borrowerId, tenantId, dto)`, parameterized only by which borrower id the application is filed against. `create()` becomes a thin wrapper passing the caller's own `sub`; `createBranchAssisted()` passes a borrower id it just provisioned or looked up itself. This is the same reuse principle this codebase already applies elsewhere (e.g. `AuthService.register()` reusing `login()`'s hashing/session conventions) - never a second decision pipeline to keep in sync.

**Idempotent customer provisioning by exact email match.** `createBranchAssisted()` looks up an existing `UserEntity` by `{tenantId, email}` first; a match (same email) is treated as the same returning customer and its id is reused - no duplicate account, no duplicate profile. Only a genuinely new email provisions a new user+profile pair, via the same one-transaction shape `register()` uses. A race provisioning the same email concurrently is caught via the `23505` unique-violation (same `QueryFailedError` pattern `applications.service.ts`'s duplicate-open-application check already uses) and resolved by re-reading rather than failing the officer's submission outright.

**Null password, not a guessable placeholder hash.** A branch-provisioned customer has no password yet - there is no "claim your account" flow built this round (named non-goal above). `UserEntity.passwordHash` becomes nullable (migration dropping the `NOT NULL` constraint) rather than filling it with some placeholder hash, which would be a real, exploitable security hole if that placeholder were ever guessable or reused. `AuthService.login()` checks `passwordHash === null` and returns the same generic "Email or password is incorrect." error *before* ever calling `bcrypt.compare()` - a null/undefined value passed to `bcrypt.compare()` would either throw or behave unpredictably depending on the library version, so this is a deliberate, checked guard, not an accidental omission.

**Audit trail regardless of outcome.** `createBranchAssisted()` writes an `AuditLogService.record()` entry (`action: 'branch_application_submitted'`, `reason: 'branch_assisted_intake'`, detail carrying `borrowerId`/`borrowerEmail`/`ok`/`applicationId`) whether the application submission itself succeeded or was rejected (e.g. a consent missing) - the officer-initiated provisioning-and-submission action itself is what's being recorded, not just a successful one. This mirrors WF-11's `self_approval_blocked` precedent: record the real-world event, not only the happy path. The write is wrapped in its own try/catch (log-and-continue) so an audit-log failure never blocks the real application result, same as every other audit-log call site in this service.

**A new route, not a change to the existing simulated screen.** `/live-applications/new` is a new, separate route from the existing simulated `/applications/new` (full OCR/CIF-lookup/mismatch-flagging prototype), matching this codebase's established "real" vs "simulated" screen split (`/live-applications` alongside `/applications`, `/live-approvals` alongside `/approvals`, etc.) rather than trying to make one screen do both.

## Risks / Trade-offs

**[Risk]** A branch-provisioned customer has no password and no way to sign in to the digital channel themselves - until a future "claim your account" flow exists, their only channel is the branch. **Mitigation**: named explicitly as a non-goal above, not a silent gap; `AuthService.login()`'s refusal is the defensive backstop that keeps this safe (no account is ever reachable with a guessed or blank password) while that flow doesn't exist yet.

**[Risk]** Extracting `submitApplication()` changes `create()`'s internal structure, not just adds new code. **Mitigation**: the extraction is a pure, behavior-preserving refactor (same validation order, same transaction, same return shape) - `create()`'s own existing integration tests all still pass unmodified, proving no behavior changed for the digital channel.

**[Risk]** An officer could, in principle, submit an implausible customer identity (no cross-check against any real-world record, since core-banking lookup is a named non-goal). **Mitigation**: out of scope for this round by design (see non-goals); every submission is audit-logged against the acting officer by name, so the action is always traceable even without a prefill check.
