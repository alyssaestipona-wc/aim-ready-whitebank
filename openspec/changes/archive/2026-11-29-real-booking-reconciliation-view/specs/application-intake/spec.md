# Spec Delta

## MODIFIED Requirements

### Requirement: A different loan operations user must check a submitted booking
An `opssup`-role staff user SHALL be able to check a `Pending checker` application. Checking SHALL be refused if the checking user is the same user who submitted it. On success, the system SHALL create the loan account via the core-banking adapter and advance the application to `Disbursed`. On a simulated core-banking failure, the system SHALL record the failure reason, increment an attempt counter, and revert the application to `Booking`.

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
- **THEN** the failure reason is recorded, the attempt counter increases by one, no loan account is created, and the application reverts to `Booking`

#### Scenario: The attempt counter persists across a resubmission that fails again
- **GIVEN** an application that already failed once and was resubmitted for booking
- **WHEN** it fails a second check while core banking is still configured to simulate a failure
- **THEN** the attempt counter reads two, not one — it is never reset by resubmission

#### Scenario: Wrong-role session is refused
- **GIVEN** a signed-in staff session with a role other than `opssup`
- **WHEN** it calls the check-booking endpoint
- **THEN** the request is refused with an authorization error

## ADDED Requirements

### Requirement: Loan operations can view booking exceptions and reconciliation counts
An `ops`- or `opssup`-role staff user SHALL be able to list `Booking`-stage applications currently carrying a recorded core-banking failure (the exceptions queue), with each entry's product, amount, tenor, idempotency key, failure reason, and attempt count, and SHALL be able to read live-computed reconciliation counts: bookings sent, accounts confirmed, open exceptions, and duplicates detected. Duplicates detected SHALL be computed from the core-banking adapter's own account records (see `core-banking`'s own "A tenant's duplicate-account count is queryable" requirement), never a hardcoded value. Retrying an exception SHALL reuse the application's existing idempotency key.

#### Scenario: Exceptions queue lists a failed booking with its failure state
- **GIVEN** a `Booking`-stage application that reverted after a simulated core-banking failure
- **WHEN** an `ops`-role user requests the exceptions queue
- **THEN** the response includes that application with its product, amount, tenor, failure reason, idempotency key, and attempt count

#### Scenario: A resolved application does not appear in the exceptions queue
- **GIVEN** an application that previously failed booking but has since been successfully checked and disbursed
- **WHEN** an `ops`-role user requests the exceptions queue
- **THEN** that application is not included

#### Scenario: Reconciliation counts reflect real booking and core-banking state
- **GIVEN** a tenant with some applications submitted for booking, some disbursed, and one reverted after a failure
- **WHEN** an `opssup`-role user requests reconciliation counts
- **THEN** bookings sent, accounts confirmed, and open exceptions each reflect the real stored counts, and duplicates detected is computed from `LoanAccountEntity`'s own records rather than a literal constant

#### Scenario: Retrying a failed booking reuses its idempotency key
- **GIVEN** a `Booking`-stage application with a recorded failure and idempotency key `K`
- **WHEN** an `ops`-role user retries it from the exceptions queue
- **THEN** the retry is submitted with the same key `K`

#### Scenario: Wrong-role session is refused
- **GIVEN** a signed-in staff session with a role other than `ops` or `opssup`
- **WHEN** it calls the booking-exceptions or booking-reconciliation endpoint
- **THEN** the request is refused with an authorization error
