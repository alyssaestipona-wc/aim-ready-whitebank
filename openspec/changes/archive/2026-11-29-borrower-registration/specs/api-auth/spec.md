# Spec Delta

## MODIFIED Requirements

### Requirement: Accounts are seeded, not self-registered
Staff and admin accounts SHALL be created only via fixtures/migration at this phase, reusing each app's existing mock roster (same emails, same shared demo password, same roles), with passwords stored hashed. No self-registration or invite-and-claim endpoint SHALL exist for staff or admin yet. Borrower accounts are no longer covered by this requirement - see "Self-service borrower registration creates a real account" below.

#### Scenario: Seeded accounts match existing demo documentation
- **GIVEN** the identity service's seed data
- **WHEN** compared against each app's own "Demo accounts" documentation for staff and admin roles
- **THEN** every documented demo email, role and password still signs in successfully

## ADDED Requirements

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
