# Spec Delta

## MODIFIED Requirements

### Requirement: Login verifies credentials against stored accounts
The API SHALL expose a login endpoint that checks an email and password against a persisted, tenant-scoped account record with a hashed password. It SHALL return a generic error for both an unknown email and a wrong password, revealing neither which email exists. An account with no password set yet (a branch-provisioned customer, before any "claim your account" flow exists) SHALL be refused with that same generic error, checked before any password comparison is attempted. Every account scope (borrower, staff, tenant-administrator) SHALL receive a signed session immediately on correct credentials, in one step - there is no separate verification-code step for any scope.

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
- **THEN** the API responds with a success result carrying a signed session for that account, in one step, with no further verification required

#### Scenario: Account with no password set yet
- **GIVEN** an account provisioned with no password (branch-assisted intake)
- **WHEN** login is called with that email and any password, including an empty string
- **THEN** the API responds with the same generic "Email or password is incorrect." error, and never attempts a password-hash comparison

## REMOVED Requirements

### Requirement: Two-step verification for staff and admin accounts

Removed: staff and admin accounts now sign in with email and password only, one step, same as borrower accounts. See the modified "Login verifies credentials against stored accounts" requirement above.
