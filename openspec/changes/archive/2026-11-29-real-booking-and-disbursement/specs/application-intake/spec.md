# Spec Delta

## ADDED Requirements

### Requirement: Loan operations can submit a Documentation-complete application for booking
An `ops`-role staff user SHALL be able to submit a `Booking`-stage application for booking, given its approvals are complete and its closing documents are fully signed (the pre-booking checklist). The submission SHALL carry a client-supplied idempotency key and SHALL advance the application to `Pending checker`.

#### Scenario: Ops submits a ready application for booking
- **GIVEN** a `Booking`-stage application with its closing documents fully signed
- **WHEN** an `ops`-role user submits it for booking with an idempotency key
- **THEN** the application moves to `Pending checker`

#### Scenario: Submitting an application not in Booking stage is refused
- **GIVEN** an application not in `Booking` stage
- **WHEN** an `ops`-role user attempts to submit it for booking
- **THEN** the request is refused and the application's stage does not change

#### Scenario: Resubmission with the same idempotency key is a no-op
- **GIVEN** a `Pending checker` application already submitted with idempotency key `K`
- **WHEN** it is submitted again with the same key `K`
- **THEN** the request succeeds without creating a second submission or changing the application's state further

#### Scenario: Wrong-role session is refused
- **GIVEN** a signed-in staff session with a role other than `ops`
- **WHEN** it calls the submit-booking endpoint
- **THEN** the request is refused with an authorization error

### Requirement: A different loan operations user must check a submitted booking
An `opssup`-role staff user SHALL be able to check a `Pending checker` application. Checking SHALL be refused if the checking user is the same user who submitted it. On success, the system SHALL create the loan account via the core-banking adapter and advance the application to `Disbursed`. On a simulated core-banking failure, the system SHALL record the failure reason and revert the application to `Booking`.

#### Scenario: A different user checks and approves the booking
- **GIVEN** a `Pending checker` application submitted by user A
- **WHEN** user B (opssup) checks it and core banking succeeds
- **THEN** a loan account is created and the application moves to `Disbursed`

#### Scenario: The submitting user cannot check their own booking
- **GIVEN** a `Pending checker` application submitted by user A
- **WHEN** user A attempts to check it
- **THEN** the request is refused and the application stays in `Pending checker`

#### Scenario: A simulated core-banking failure reverts the application for retry
- **GIVEN** a `Pending checker` application, and core banking configured to simulate a failure
- **WHEN** an eligible opssup user checks it
- **THEN** the failure reason is recorded, no loan account is created, and the application reverts to `Booking`

#### Scenario: Wrong-role session is refused
- **GIVEN** a signed-in staff session with a role other than `opssup`
- **WHEN** it calls the check-booking endpoint
- **THEN** the request is refused with an authorization error

### Requirement: Booking submission and checking is audit-logged
Every submit-booking and check-booking call SHALL be recorded in the audit log against the acting staff user's id, naming the application id and the outcome (submitted, checked-approved, checked-failed), regardless of success. The audit entry SHALL NOT include any borrower contact detail.

#### Scenario: Audit entry records a successful check
- **GIVEN** a successful check-booking call that creates a loan account
- **WHEN** the tenant's audit log is read
- **THEN** it includes an entry for the acting opssup user naming the application id and the created loan account's reference, with no borrower contact detail

#### Scenario: Audit entry records a failed check
- **GIVEN** a check-booking call that hits a simulated core-banking failure
- **WHEN** the tenant's audit log is read
- **THEN** it includes an entry for the acting opssup user naming the application id and the failure reason, with no borrower contact detail

## MODIFIED Requirements

### Requirement: A duplicate open application is blocked
A new submission for the same borrower and product SHALL be rejected, naming the existing application, whenever that borrower already has an application for that product in any stage other than Disbursed, Declined, or Withdrawn.

#### Scenario: Second application for the same product while one is open
- **GIVEN** a borrower with an open personal-loan application
- **WHEN** they submit a second personal-loan application
- **THEN** the API rejects it, naming the existing application, and creates no second one

#### Scenario: A new application is allowed once the prior one is closed
- **GIVEN** a borrower whose only prior application for a product is Disbursed, Declined, or Withdrawn
- **WHEN** they submit a new application for that product
- **THEN** the API accepts it

#### Scenario: An application awaiting approval still counts as open
- **GIVEN** a borrower whose application has been recommended and is in the `Approval` stage
- **WHEN** they submit a second application for the same product
- **THEN** the API rejects it, naming the existing application

#### Scenario: An application awaiting or undergoing booking still counts as open
- **GIVEN** a borrower with an application in `Pending checker` stage for a product
- **WHEN** they submit a second application for that product
- **THEN** the API rejects it, naming the existing application, and creates no second one
