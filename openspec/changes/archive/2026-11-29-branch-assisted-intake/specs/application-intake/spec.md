# Spec Delta

## ADDED Requirements

### Requirement: Branch officer captures a walk-in application
The API SHALL expose a branch-assisted submission endpoint, restricted to the branch and officer roles, that provisions a real borrower identity for the named customer (or reuses one, by exact tenant-scoped email match, for a returning customer) and then runs the submission through the same validation and decision pipeline as the digital borrower channel's own submission path. The provisioned or reused borrower id SHALL NOT be accepted as request input - only a customer email, name, and age are.

#### Scenario: New-to-bank customer is provisioned and their application decided
- **GIVEN** a branch officer and a customer email with no existing account in the tenant
- **WHEN** a branch-assisted submission is made for that customer with valid loan-request fields and all three consents
- **THEN** a real borrower account and decisioning profile are created for the customer, and the application is persisted with a decision outcome from the real pipeline

#### Scenario: Returning customer's application is filed against their existing account
- **GIVEN** a branch officer and a customer email that already has an account in the tenant
- **WHEN** a branch-assisted submission is made for that email
- **THEN** no duplicate account is created, and the application is filed against the existing account

#### Scenario: Branch-assisted submission enforces the same validation as the digital channel
- **GIVEN** a branch-assisted submission missing a required consent
- **WHEN** it is submitted
- **THEN** the API rejects it with the same error the digital channel would give, and creates no application

#### Scenario: Wrong-role session is refused
- **GIVEN** a signed-in staff session with a role other than branch or officer
- **WHEN** it calls the branch-assisted submission endpoint
- **THEN** the API refuses the request without provisioning any account or creating any application

### Requirement: Branch-assisted provisioning and submission is audit-logged
Every branch-assisted submission attempt SHALL be recorded in the audit log against the acting officer, naming the customer's email and the resulting outcome, regardless of whether the submission itself succeeded.

#### Scenario: Audit entry records a successful submission
- **GIVEN** a successful branch-assisted submission
- **WHEN** the tenant's audit log is read
- **THEN** it includes an entry for the acting officer naming the customer's email and the created application's id

#### Scenario: Audit entry records a rejected submission
- **GIVEN** a branch-assisted submission rejected for a validation reason (e.g. a missing consent)
- **WHEN** the tenant's audit log is read
- **THEN** it includes an entry for the acting officer naming the customer's email and that the outcome was not successful
