# api-auth Specification

## Purpose

The identity service in `apps/api` issues and verifies sessions for every staff, admin and borrower sign-in across all three frontend apps, replacing each app's own unsigned mock-cookie session with a real, server-verified one.

## Requirements

### Requirement: Login verifies credentials against stored accounts
The API SHALL expose a login endpoint that checks an email and password against a persisted, tenant-scoped account record with a hashed password. It SHALL return a generic error for both an unknown email and a wrong password, revealing neither which email exists. An account with no password set yet (a branch-provisioned customer, before any "claim your account" flow exists) SHALL be refused with that same generic error, checked before any password comparison is attempted.

#### Scenario: Unknown email
- **GIVEN** no account exists for an email
- **WHEN** login is called with that email and any password
- **THEN** the API responds with a generic "Email or password is incorrect." error, not a not-found error

#### Scenario: Wrong password
- **GIVEN** an account exists for an email
- **WHEN** login is called with that email and an incorrect password
- **THEN** the API responds with the same generic "Email or password is incorrect." error

#### Scenario: Correct credentials for a borrower account
- **GIVEN** a seeded borrower account
- **WHEN** login is called with its correct email and password
- **THEN** the API responds with a success result carrying a borrower session, with no further verification step required

#### Scenario: Correct credentials for a staff or admin account
- **GIVEN** a seeded staff or tenant-administrator account
- **WHEN** login is called with its correct email and password
- **THEN** the API responds with a success result indicating a verification code step is required, and does not yet issue a session

#### Scenario: Account with no password set yet
- **GIVEN** an account provisioned with no password (branch-assisted intake)
- **WHEN** login is called with that email and any password, including an empty string
- **THEN** the API responds with the same generic "Email or password is incorrect." error, and never attempts a password-hash comparison

### Requirement: Two-step verification for staff and admin accounts
The API SHALL require a second, six-digit verification-code step for staff and tenant-administrator accounts before issuing a session. The code SHALL be bound to the specific login attempt and SHALL be rejected if it does not match or if no password step preceded it. The code SHALL be generated and held server-side only, never embedded in or recoverable from any token or value given to the client, so that holding the pending-login token alone never reveals the code. An account SHALL be locked out of further attempts on a given pending login after 5 consecutive incorrect codes, even if a subsequently-submitted code would otherwise have matched.

#### Scenario: Correct code issues a session
- **GIVEN** a staff account that completed the password step
- **WHEN** the matching six-digit code is submitted
- **THEN** the API issues a signed session for that account

#### Scenario: Incorrect code
- **GIVEN** a staff account that completed the password step
- **WHEN** a code that does not match is submitted
- **THEN** the API responds with an error and does not issue a session

#### Scenario: Code without a prior password step
- **GIVEN** no completed password step for an account
- **WHEN** a verification code is submitted on its own
- **THEN** the API rejects the request and does not issue a session

#### Scenario: The code is never recoverable from the pending-login token
- **GIVEN** a staff account that completed the password step
- **WHEN** the resulting pending-login token's own payload is decoded, with no access to the server's signing secret
- **THEN** the decoded payload does not contain the verification code in any form

#### Scenario: Too many incorrect attempts locks out the pending login
- **GIVEN** a staff account that completed the password step
- **WHEN** 5 consecutive incorrect codes have been submitted for that pending login
- **THEN** the API rejects every further code submitted against it, including the originally-correct code

### Requirement: Tenant-administrator accounts are refused on the staff login path
The login endpoint SHALL distinguish the seeded tenant-administrator account from staff accounts and refuse it when presented through the staff console's login path, matching the existing console-specific refusal message.

#### Scenario: Administrator credentials submitted through the staff path
- **GIVEN** the seeded tenant-administrator account's correct email and password
- **WHEN** login is called through the staff console's login path
- **THEN** the API responds with a refusal distinct from the generic incorrect-credentials error, and issues no session

### Requirement: Sessions are signed and independently verifiable
The API SHALL issue a signed session token per successful sign-in and expose a verification endpoint (or equivalent) that each app's own route gate calls to confirm a token is valid, unexpired, and matches the role the app expects, without trusting any value the frontend set itself.

#### Scenario: Valid session verifies
- **GIVEN** a session token issued by the login flow
- **WHEN** it is presented to the verification endpoint
- **THEN** the API confirms it is valid and returns the account's id, role and tenant identifier

#### Scenario: Tampered or expired session is rejected
- **GIVEN** a session token that has been altered or has expired
- **WHEN** it is presented to the verification endpoint
- **THEN** the API rejects it, and the presenting app's route gate treats the request as signed-out

### Requirement: Role boundary is enforced server-side on every request
The API SHALL reject any authenticated request for an action outside the account's role, independent of what the calling frontend's UI does or does not show, and SHALL record the refusal in the audit log rather than failing silently.

#### Scenario: Request outside the account's role
- **GIVEN** a valid session for an account with a given role
- **WHEN** a request is made for an action reserved for a different role
- **THEN** the API rejects the request, regardless of whether the calling app's UI exposed that action

#### Scenario: Refusal is recorded, not silent
- **GIVEN** a valid session for an account with a given role
- **WHEN** a request is made for an action reserved for a different role and is refused
- **THEN** the refusal is written to the audit log with the account, the attempted action, and the time it happened

### Requirement: Accounts are seeded, not self-registered
Staff and admin accounts SHALL be created only via fixtures/migration at this phase, reusing each app's existing mock roster (same emails, same shared demo password, same roles), with passwords stored hashed. No self-registration or invite-and-claim endpoint SHALL exist for staff or admin yet. Borrower accounts are no longer covered by this requirement - see "Self-service borrower registration creates a real account" below.

#### Scenario: Seeded accounts match existing demo documentation
- **GIVEN** the identity service's seed data
- **WHEN** compared against each app's own "Demo accounts" documentation for staff and admin roles
- **THEN** every documented demo email, role and password still signs in successfully

### Requirement: Self-service borrower registration creates a real account
The API SHALL expose a registration endpoint that creates a persisted, tenant-scoped borrower account with a hashed password and a decisioning profile, and issues a session immediately on success. Decisioning-profile fields not supplied by the registrant SHALL come from a simulated eKYC/bureau/AML check, never be left unset, and never be accepted as client input.

#### Scenario: Successful registration issues a session
- **GIVEN** an email not already registered for the tenant
- **WHEN** registration is called with a valid name, email, password and age
- **THEN** a real account and decisioning profile are created, and the response carries a borrower session with no further step required

#### Scenario: Duplicate email is refused without revealing which record collided
- **GIVEN** an email already registered for the tenant
- **WHEN** registration is called with that email
- **THEN** the API responds with a generic refusal and creates no new account

#### Scenario: Invalid input is rejected
- **GIVEN** the registration endpoint
- **WHEN** it is called with an invalid email, too-short a password, or an age outside the allowed range
- **THEN** the request is rejected before any account is created

#### Scenario: Identity service unavailable
- **GIVEN** the registration endpoint
- **WHEN** it is called while the identity store is unreachable
- **THEN** a distinct service-unavailable failure is raised, not a silent or generic one

### Requirement: Identity service outage degrades to a clear, safe failure
When the identity service is unreachable or errors unexpectedly, the API SHALL return a distinct, identifiable failure rather than a generic error, and SHALL NOT issue a session under that condition.

#### Scenario: Login attempted during an outage
- **GIVEN** the identity service's database or process is unavailable
- **WHEN** a login is attempted
- **THEN** the API responds with a distinct "identity service unavailable" failure and issues no session
